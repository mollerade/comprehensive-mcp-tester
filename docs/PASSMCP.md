# Running `passmcp` with MCP Tester

[`passmcp`](https://github.com/sebastienrousseau/passmcp) is a standalone diagnostic CLI and security scanner for Model Context Protocol (MCP) servers. It complements MCP Tester's browser UI and host-side `POST /compliance` endpoint by running offline or live conformance, authentication, and safety scans with signed in-toto attestations—with **zero** JavaScript runtime dependencies added to this repository.

## Why run both

| Tool | Strength |
| :--- | :--- |
| **MCP Tester** (`npm start`, Cloudflare Worker) | Interactive browser debugging, dual-era Streamable HTTP inspection, live latency/error diagnostics, host-side `POST /compliance` with Markdown/JSON/JUnit export |
| **`passmcp`** (standalone CLI) | Nine-phase automated security and conformance scanner, `report.{txt,md,json}` + `telemetry.ndjson`/`telemetry.har`, signed in-toto attestations (`passmcp attest`), offline verification (`passmcp verify`) |

## Quick start

```sh
# Run passmcp against the local mock server (starts and stops it automatically)
make passmcp

# Or run directly against any MCP server endpoint
PASSMCP_SHOW_LOGO=0 passmcp check https://mcp.example.com/mcp --report-dir ./out --output json

# Run against a specific mock violation scenario
npm run mock
PASSMCP_SHOW_LOGO=0 passmcp check http://127.0.0.1:8788/scenario/id-mismatch/mcp --auth none --report-dir ./out
```

## Signed attestations and offline verification

```sh
# Turn the saved JSON report into an in-toto attestation
passmcp attest ./out/report.json --output ./out/attestation.json

# Verify an attestation offline and gate CI on its verdict
passmcp verify ./out/attestation.json
```

## Helper script

`scripts/check-passmcp.mjs` wraps `passmcp check` against this repository's built-in mock server (`tests/fixtures/mock-mcp-server.mjs`):

```sh
node scripts/check-passmcp.mjs --url http://127.0.0.1:8788/mcp --report-dir ./out
node scripts/check-passmcp.mjs --optional   # exits 0 with instructions if passmcp is not installed
```

## Keeping the zero-dependency rule

`passmcp` is invoked strictly as an external CLI binary (never imported into `src/core/`, `src/hosts/`, or `src/ui/`), so `package.json` keeps zero runtime dependencies and the Cloudflare Worker build remains unchanged.
