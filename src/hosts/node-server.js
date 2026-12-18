#!/usr/bin/env node
/**
 * Local Node host — the same UI and proxy, served from your own machine.
 *
 *   npm start                     → http://127.0.0.1:8787
 *   PORT=9000 npm start
 *   npx mcp-tester                 (once published)
 *
 * Environment: `mcp-tester --help` lists every variable. PORT and HOST choose
 * where it listens, MCP_TESTER_ALLOWED_HOSTS the extra Host header values it
 * answers to; the proxy's settings are shared with the Worker (src/core/config.js).
 * Invalid settings stop it at startup; the effective policy is printed.
 *
 * Unlike the public Worker, this host is NOT an open CORS proxy. A local proxy
 * sits inside your network, so any web page you visit could try to use it to
 * reach internal systems. It therefore:
 *   - binds to loopback by default
 *   - rejects Host headers it doesn't recognise (blocks DNS rebinding)
 *   - rejects /proxy calls carrying a foreign Origin
 *   - requires Content-Type: application/json (forces a CORS preflight, which it never grants)
 */
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { proxyMcp, parseAllowedOrigins } from '../core/proxy.js';
import { logProxyCall } from '../core/proxy-log.js';
import { parseConfig, describeConfig, CONFIG_VARS } from '../core/config.js';
import { clientMetadataDocument } from '../core/oauth-client.js';
import { contentSecurityPolicy, baseHeaders } from '../core/security-headers.js';
import { matchRoute } from '../core/routes.js';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP_VERSION = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf8')).version;
const UI_ASSEMBLE_PATH = join(ROOT_DIR, 'src', 'ui', 'assemble.js');
const uiModule = existsSync(UI_ASSEMBLE_PATH) ? await import('../ui/assemble.js') : null;
const DEV_MODE = process.env.npm_lifecycle_event === 'dev' || process.env.NODE_ENV === 'development';
let cachedHtml = null;
let cachedGzip = null;
let cachedCsp = null;

function fallbackScriptHashes(html) {
  const hashes = [];
  const lower = html.toLowerCase();
  let pos = 0;
  while (pos < lower.length) {
    const start = lower.indexOf('<script>', pos);
    if (start === -1) break;
    const bodyStart = start + 8;
    const end = lower.indexOf('</script>', bodyStart);
    if (end === -1) break;
    hashes.push(createHash('sha256').update(html.slice(bodyStart, end), 'utf8').digest('base64'));
    pos = end + 9;
  }
  return hashes;
}

function pagePayload() {
  if (DEV_MODE || !cachedHtml) {
    const html = uiModule ? uiModule.assembleHtml() : readFileSync(join(ROOT_DIR, 'dist', 'index.html'), 'utf8');
    const hashes = uiModule ? uiModule.scriptHashes(html) : fallbackScriptHashes(html);
    cachedHtml = Buffer.from(html, 'utf8');
    cachedGzip = gzipSync(cachedHtml);
    cachedCsp = contentSecurityPolicy(hashes);
  }
  return { raw: cachedHtml, gzip: cachedGzip, csp: cachedCsp };
}

const MAX_BODY_BYTES = 1024 * 1024;
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

function send(res, status, headers, body) {
  res.writeHead(status, baseHeaders(headers));
  res.end(body);
}
/** The detail stays in the terminal, not in the response */
function sendInternalError(res, err) {
  console.error(err);
  sendJson(res, 500, { error: 'Internal error' });
}
function sendJson(res, status, obj) {
  send(res, status, { 'Content-Type': 'application/json' }, JSON.stringify(obj));
}

function hostnameOf(hostHeader) {
  if (!hostHeader) return '';
  if (hostHeader.startsWith('[')) return hostHeader.slice(0, hostHeader.indexOf(']') + 1);
  return hostHeader.split(':')[0];
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let overflow = false;
    const chunks = [];
    req.on('data', (c) => {
      if (overflow) return;                       // keep draining, stop buffering
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        overflow = true;
        chunks.length = 0;
        // Reject now so the caller can answer 413; the socket is closed only
        // after that response is sent, so the client sees the status code.
        reject(Object.assign(new Error('too large'), { code: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => { if (!overflow) resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', reject);
  });
}


function readJsonPayload(raw) {
  try { return { ok: true, payload: JSON.parse(raw) }; }
  catch { return { ok: false }; }
}

function finishPost(res, ctx, payload, result) {
  if (ctx.run === proxyMcp) logProxyCall(payload, result, randomUUID(), ctx.log);
  if (res.destroyed) return undefined;
  return sendJson(res, result.status, result.json);
}

/** POST /proxy and /compliance: same-origin JSON only; aborted if the browser goes away */
async function serveProxy(req, res, hostHeader, ctx) {
  const origin = req.headers.origin;
  if (origin && origin !== 'http://' + hostHeader && origin !== 'https://' + hostHeader) {
    return sendJson(res, 403, { error: 'Cross-origin requests to the local proxy are not allowed' });
  }
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    return sendJson(res, 415, { error: 'Content-Type must be application/json' });
  }
  let raw;
  try { raw = await readBody(req); }
  catch (e) {
    if (e.code === 413) {
      res.on('finish', () => req.destroy());
      return send(res, 413, { 'Content-Type': 'application/json', Connection: 'close' },
        JSON.stringify({ error: 'Request body too large (limit 1 MB)' }));
    }
    return sendJson(res, 400, { error: 'Could not read request body' });
  }
  const parsed = readJsonPayload(raw);
  if (!parsed.ok) return sendJson(res, 400, { error: 'Invalid JSON in proxy request body' });
  // The browser went away (Cancel, reload, closed tab): stop the upstream fetch too
  const gone = new AbortController();
  res.on('close', () => { if (!res.writableFinished) gone.abort(); });
  const result = await ctx.run(parsed.payload, Object.assign({ fetch: ctx.fetch, colo: 'local', signal: gone.signal }, ctx.limits));
  return finishPost(res, ctx, parsed.payload, result);
}

function servePage(req, res) {
  const page = pagePayload();
  const useGzip = String(req.headers['accept-encoding'] || '').includes('gzip');
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': page.csp, 'Vary': 'Accept-Encoding' };
  if (useGzip) headers['Content-Encoding'] = 'gzip';
  return send(res, 200, headers, useGzip ? page.gzip : page.raw);
}

function serveHealthz(res, config, limits) {
  const effective = Object.assign({}, config, { allowedTargets: limits.allowedOrigins });
  return sendJson(res, 200, { ok: true, version: APP_VERSION, policy: describeConfig(effective) });
}

function dispatchRequest(req, res, url, hostHeader, ctx) {
  const match = matchRoute(req.method, url.pathname);
  if (match.kind === 'ui') return servePage(req, res);
  if (match.kind === 'healthz') return serveHealthz(res, ctx.config, ctx.limits);
  if (match.kind === 'cimd') return sendJson(res, 200, clientMetadataDocument('http://' + hostHeader));
  if (match.kind === 'post') return serveProxy(req, res, hostHeader, { fetch: ctx.fetch, limits: ctx.limits, log: ctx.log, run: match.run });
  // No CORS grants: preflights from other origins get no Access-Control headers and fail
  if (match.kind === 'options') return send(res, 204, {}, '');
  return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
}

/**
 * @param {object} [opts]
 * @param {object} [opts.config]          parseConfig().config (defaults to one read from process.env)
 * @param {string} [opts.allowedOrigins]  comma list of allowed targets, overriding the config's (tests)
 * @param {string} [opts.allowedHosts]    comma list of extra Host header values
 * @param {Function} [opts.fetch]         fetch implementation (tests)
 * @param {Function} [opts.log]           structured proxy log sink (tests)
 */
export function createServer(opts = {}) {
  const config = opts.config || parseConfig(process.env).config;
  const limits = {
    allowedOrigins: (opts.allowedTargets ?? opts.allowedOrigins) !== undefined ? parseAllowedOrigins(opts.allowedTargets ?? opts.allowedOrigins) : config.allowedTargets,
    maxTimeoutMs: config.maxTimeoutMs, maxRetries: config.maxRetries, maxResponseBytes: config.maxResponseBytes,
  };
  const extraHosts = parseAllowedOrigins(opts.allowedHosts ?? process.env.MCP_TESTER_ALLOWED_HOSTS);
  const doFetch = opts.fetch || fetch;
  const log = opts.log || console.log;

  const hostAllowed = (hostHeader) => {
    if (!hostHeader) return false;
    if (extraHosts.includes(hostHeader) || extraHosts.includes(hostnameOf(hostHeader))) return true;
    return LOOPBACK_HOSTS.includes(hostnameOf(hostHeader));
  };

  return http.createServer(async (req, res) => {
    try {
      const hostHeader = req.headers.host || '';
      if (!hostAllowed(hostHeader)) {
        return send(res, 421, { 'Content-Type': 'text/plain' },
          'Unrecognised Host header. Set MCP_TESTER_ALLOWED_HOSTS to serve this hostname.');
      }
      const url = new URL(req.url, 'http://' + hostHeader);
      return await dispatchRequest(req, res, url, hostHeader, { config, limits, fetch: doFetch, log });
    } catch (err) {
      return sendInternalError(res, err);
    }
  });
}

/* Run directly: node src/hosts/node-server.js. Node resolves import.meta.url
   through symlinks but leaves argv[1] as typed, so compare real paths, or a
   checkout or install under a symlinked directory would silently not start. */
function isMain() {
  if (!process.argv[1]) return false;
  try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; }
  catch { return false; }
}

const LOCAL_VARS = [
  { name: 'PORT', help: 'Port to listen on (default 8787; 0 picks a free one).' },
  { name: 'HOST', help: 'Address to listen on (default 127.0.0.1, this machine only; 0.0.0.0 exposes it to your network).' },
  { name: 'MCP_TESTER_ALLOWED_HOSTS', help: 'Extra Host header values to answer to, e.g. "mcp-tester.internal:8787".' },
];

function usage() {
  const rows = LOCAL_VARS.concat(CONFIG_VARS).map((v) => '  ' + v.name + '\n      ' + v.help);
  return 'Usage: mcp-tester [--help]\n\nServes MCP Tester and its proxy on http://127.0.0.1:8787.\n\nEnvironment:\n' + rows.join('\n') + '\n';
}

function bindMode(host) {
  return LOOPBACK_HOSTS.includes(host) ? 'loopback only' : 'all interfaces: reachable from your network';
}

/** Validated settings, or exit 1 naming each bad variable */
function startupConfig() {
  const { config, errors, warnings } = parseConfig(process.env);
  for (const w of warnings) console.error('Warning: ' + w);
  if (errors.length) {
    for (const e of errors) console.error('Error: ' + e);
    console.error('Not started. Run with --help for the settings.');
    process.exit(1);
  }
  return config;
}

if (isMain() && process.argv.includes('--help')) {
  process.stdout.write(usage());
} else if (isMain()) {
  const config = startupConfig();
  const port = parseInt(process.env.PORT || '8787', 10);
  const host = process.env.HOST || '127.0.0.1';
  const server = createServer({ config });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`Port ${port} is already in use. Try PORT=${port + 1} npm start`);
    else console.error(err);
    process.exit(1);
  });
  const shutdown = () => {
    const timer = setTimeout(() => process.exit(0), 5000);
    if (timer.unref) timer.unref();
    server.close(() => { clearTimeout(timer); process.exit(0); });
  };
  process.on('SIGTERM', shutdown);
  server.listen(port, host, () => {
    const shown = host === '0.0.0.0' ? 'localhost' : host;
    console.log([
      `MCP Tester running at http://${shown}:${server.address().port}`,
      `  Bind:            ${host}:${server.address().port} (${bindMode(host)})`,
      describeConfig(config),
    ].join('\n'));
  });
}
