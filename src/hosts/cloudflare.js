/**
 * Cloudflare Worker host.
 *
 * Routes:
 *   GET  /                            → the UI (HTML is injected at build time as the HTML constant)
 *   GET  /oauth/callback              → the UI again; it hands the OAuth result to its opener
 *   GET  /oauth/client-metadata.json  → the tester's Client ID Metadata Document (CIMD)
 *   POST /proxy                       → proxyMcp(), same-origin callers only
 *
 * The Worker is public, and once credentials flow through it an open CORS proxy
 * would let any site drive it with a visitor's session. So /proxy rejects a
 * foreign Origin (403) and no response carries CORS grants, like the local host.
 *
 * The build wraps this file into two entry points:
 *   dist/worker.js   Service Worker format — paste into the dashboard editor
 *   dist/worker.mjs  ES module format      — for `wrangler deploy`
 * Both call handleRequest(request, env), env holding the Worker's variables
 * (see CONFIG_VARS in src/core/config.js). handleRequest never throws:
 * an unexpected error is logged and answered with a JSON 500, not Cloudflare's 1101 page.
 */
import { proxyMcp } from '../core/proxy.js';
import { logProxyCall } from '../core/proxy-log.js';
import { runComplianceCheck } from '../core/compliance/run.js';
import { parseConfig, describeConfig } from '../core/config.js';
import { clientMetadataDocument, CLIENT_METADATA_PATH, CALLBACK_PATH } from '../core/oauth-client.js';
import { CONTENT_SECURITY_POLICY, baseHeaders } from '../core/security-headers.js';

/* global HTML, VERSION */

export async function handleRequest(request, env) {
  try {
    var normalized = typeof env === 'string' ? { MCP_TESTER_ALLOWED_TARGETS: env } : (env || {});
    return await route(request, normalized);
  } catch (err) {
    console.error(err);   // the detail goes to the Worker log, not the response
    return cfJson(500, { error: 'Internal error' });
  }
}

function isUiPage(method, pathname) {
  return method === 'GET' && (pathname === '/' || pathname === '' || pathname === CALLBACK_PATH);
}

function serveHealthz(env) {
  var settings = workerConfig(env);
  var version = typeof VERSION !== 'undefined' ? VERSION : 'unknown';
  return cfJson(200, { ok: true, version: version, policy: describeConfig(settings.config) });
}

var POST_ROUTES = { '/proxy': proxyMcp, '/compliance': runComplianceCheck };

async function route(request, env) {
  var url = new URL(request.url);
  if (isUiPage(request.method, url.pathname)) {
    return new Response(HTML, { headers: baseHeaders({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CONTENT_SECURITY_POLICY }) });
  }
  if (request.method === 'GET' && url.pathname === '/healthz') return serveHealthz(env);
  if (request.method === 'GET' && url.pathname === CLIENT_METADATA_PATH) return cfJson(200, clientMetadataDocument(url.origin));
  var postRun = request.method === 'POST' ? POST_ROUTES[url.pathname] : null;
  if (postRun) return servePost(request, url, env, postRun);
  // No CORS grants: preflights from other origins get no Access-Control headers and fail
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: baseHeaders() });
  return new Response('Not found', { status: 404, headers: baseHeaders({ 'Content-Type': 'text/plain' }) });
}

var warned = false;

/** The Worker's settings, validated; logs any warnings once per isolate */
function workerConfig(env) {
  var parsed = parseConfig(env);
  if (!warned && parsed.warnings.length) {
    warned = true;
    parsed.warnings.forEach(function (w) { console.warn(w); });
  }
  return parsed;
}

async function servePost(request, url, env, run) {
  var settings = workerConfig(env);
  if (settings.errors.length) return cfJson(500, { error: 'Configuration error: ' + settings.errors.join('; ') });
  var origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) {
    return cfJson(403, { error: 'Cross-origin requests to this proxy are not allowed' });
  }
  var payload;
  try {
    payload = await request.json();
  } catch {
    return cfJson(400, { error: 'Invalid JSON in proxy request body' });
  }
  var result = await run(payload, {
    fetch: fetch,
    allowedOrigins: settings.config.allowedTargets,
    maxTimeoutMs: settings.config.maxTimeoutMs,
    maxRetries: settings.config.maxRetries,
    maxResponseBytes: settings.config.maxResponseBytes,
    // Where this Worker instance runs — useful when flapping is PoP-specific
    colo: (request.cf && request.cf.colo) ? request.cf.colo : null,
    // Aborts when the browser goes away; workerd fires it only with the enable_request_signal compatibility flag
    signal: request.signal,
  });
  if (run === proxyMcp) logProxyCall(payload, result, request.headers.get('cf-ray') || null, console.log);
  return cfJson(result.status, result.json);
}

export function cfJson(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: baseHeaders({ 'Content-Type': 'application/json' }),
  });
}
