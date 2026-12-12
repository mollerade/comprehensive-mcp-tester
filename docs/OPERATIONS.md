# Operations Guide

How to deploy, configure, monitor, and operate MCP Tester safely in local and Cloudflare Worker environments.

## Deployment modes

1. **Local Node server (`npm start` / `mcp-tester`)**:
   - Binds `127.0.0.1:8787` by default (`HOST` and `PORT` override).
   - Rejects unrecognised `Host` headers with `421` to block DNS rebinding (`MCP_TESTER_ALLOWED_HOSTS` adds extra hostnames).
   - Memoises and gzips the assembled HTML page (disabled under `npm run dev` / `NODE_ENV=development`).
   - Handles `SIGTERM` by draining in-flight requests (`server.close()`) up to a 5-second drain window before exiting.
2. **Cloudflare Worker (`dist/worker.js` or `dist/worker.mjs`)**:
   - Deploy `dist/worker.mjs` with `npm run deploy` (`wrangler deploy`), or paste `dist/worker.js` into the dashboard editor.
   - `wrangler.toml` enables `enable_request_signal` (for upstream abort on client cancel) and `[observability] enabled = true`.
   - Put **Cloudflare Access** in front of the Worker when used with credentials, with a bypass for `/oauth/client-metadata.json`.

## Trust boundaries and what the proxy can reach

- Both hosts reject foreign `Origin` headers on `/proxy` with `403` and send no CORS grants.
- Set `MCP_TESTER_ALLOWED_TARGETS` to a comma-separated list of allowed origin URLs (e.g. `https://developer.hsbc.com, https://auth.example:8443`). Include both MCP server origins and OAuth authorization server origins.
- When `MCP_TESTER_ALLOWED_TARGETS` is unset or empty, the proxy can reach any HTTP(S) target the host can reach.
- Both hosts send shared security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cache-Control: no-store`) and a strict `Content-Security-Policy` with zero external origins.

## Health endpoint (`GET /healthz`)

Both hosts expose `GET /healthz`, returning `200` with JSON:

```json
{
  "ok": true,
  "version": "0.0.5",
  "policy": "Allowed targets: ..."
}
```

## Structured proxy logs

Every `POST /proxy` call emits one JSON line to stdout (`console.log`) with metadata only — request/response headers and bodies are never logged:

| Field | Meaning |
| :--- | :--- |
| `ts` | ISO-8601 timestamp |
| `reqId` | Request correlation id (UUID on Node, `cf-ray` on Cloudflare) |
| `targetOrigin` | Target origin URL (no path, query, or userinfo) |
| `method` | JSON-RPC method (or HTTP method if non-JSON) |
| `status` | Origin HTTP status, `0` on transport failure, or proxy error status |
| `errorType` | `timeout`, `network`, `cancelled`, or `null` |
| `ttfbMs` | Time to first byte in milliseconds |
| `totalMs` | Total upstream duration in milliseconds |
| `attempts` | Number of upstream attempts |
| `colo` | `'local'` on Node, Cloudflare PoP `colo` on Worker |

On Cloudflare, retention follows your Workers Observability plan settings; on Node, stdout is managed by your process supervisor (systemd, Docker, Kubernetes).
