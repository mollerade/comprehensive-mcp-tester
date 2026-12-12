/**
 * JSON-RPC, HTTP transport and lifecycle compliance rules (#10).
 * Pure data + check(ctx) functions; never sends requests itself.
 */
import { KNOWN_PROTOCOL_VERSIONS } from './version.js';

const LEGACY_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
const MODERN_VERSIONS = ['2026-07-28'];
const RPC_SPEC = 'https://modelcontextprotocol.io/specification/basic/messages';
const HTTP_SPEC = 'https://modelcontextprotocol.io/specification/basic/transports';

function exchangesOf(ctx) {
  return Array.isArray(ctx && ctx.exchanges) ? ctx.exchanges : [];
}

function messagesOf(ex) {
  return ex && ex.response && Array.isArray(ex.response.messages) ? ex.response.messages : [];
}

function headerOf(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return String(headers[k] || '');
  }
  return '';
}

function checkJsonRpcVersion(ctx) {
  for (const ex of exchangesOf(ctx)) {
    for (const msg of messagesOf(ex)) {
      if (msg && typeof msg === 'object' && 'jsonrpc' in msg && msg.jsonrpc !== '2.0') {
        return { ok: false, message: 'expected "jsonrpc":"2.0", got ' + JSON.stringify({ jsonrpc: msg.jsonrpc }) };
      }
    }
  }
  return { ok: true };
}

function isRpcResponse(msg) {
  return !!msg && typeof msg === 'object' && ('result' in msg || 'error' in msg);
}

function checkResponseId(ctx) {
  for (const ex of exchangesOf(ctx)) {
    const req = ex && ex.request && ex.request.body;
    if (!req || req.id === undefined) continue;
    const bad = messagesOf(ex).find((m) => isRpcResponse(m) && (m.id === null || m.id !== req.id));
    if (bad) return { ok: false, message: 'sent id ' + JSON.stringify(req.id) + ', received id ' + JSON.stringify(bad.id) };
  }
  return { ok: true };
}

function checkUnknownMethod(ctx) {
  const probe = ctx && ctx.probes && ctx.probes.unknownMethod;
  if (!probe) return { skip: 'probes disabled' };
  const msgs = Array.isArray(probe.messages) ? probe.messages : [];
  const err = msgs.find((m) => m && m.error && m.error.code === -32601);
  if (err) return { ok: true };
  return { ok: false, message: 'expected error code -32601 for unknown method, got status ' + probe.status };
}

function checkMalformedJson(ctx) {
  const probe = ctx && ctx.probes && ctx.probes.malformedJson;
  if (!probe) return { skip: 'probes disabled' };
  if (probe.status === 400) return { ok: true };
  const msgs = Array.isArray(probe.messages) ? probe.messages : [];
  if (msgs.some((m) => m && m.error && m.error.code === -32700)) return { ok: true };
  return { ok: false, message: 'expected HTTP 400 or JSON-RPC -32700, got status ' + probe.status };
}

function isAllowedPostCt(ex) {
  const st = ex && ex.response ? ex.response.status : 0;
  if (st === 202 || st === 204 || !st) return true;
  const ct = headerOf(ex.response && ex.response.headers, 'content-type').toLowerCase();
  return ct.includes('application/json') || ct.includes('text/event-stream');
}

function checkPostContentType(ctx) {
  const bad = exchangesOf(ctx).find((ex) => !isAllowedPostCt(ex));
  if (!bad) return { ok: true };
  const ct = headerOf(bad.response && bad.response.headers, 'content-type');
  return { ok: false, message: 'unexpected Content-Type: ' + (ct || '(missing)') };
}

function isNotificationEx(ex) {
  const body = ex && ex.request && ex.request.body;
  return !!body && typeof body.method === 'string' && body.method.startsWith('notifications/');
}

function checkNotifications(ctx) {
  for (const ex of exchangesOf(ctx).filter(isNotificationEx)) {
    const st = ex.response && ex.response.status;
    const raw = ex.response && typeof ex.response.bodyText === 'string' ? ex.response.bodyText : '';
    if (st !== 202 || raw.length > 0) {
      return { ok: false, message: 'notification got HTTP ' + st + ' with body length ' + raw.length };
    }
  }
  return { ok: true };
}

function checkInitializeResult(ctx) {
  const exchanges = exchangesOf(ctx);
  if (!exchanges.length) return { skip: 'no exchanges recorded' };
  const init = exchanges.find((ex) => ex && ex.request && ex.request.body && ex.request.body.method === 'initialize');
  if (!init) return { ok: false, message: 'no initialize exchange recorded' };
  const res = messagesOf(init).find((m) => m && m.result);
  const r = res && res.result;
  if (!r || !r.protocolVersion || !r.capabilities || !r.serverInfo) {
    return { ok: false, message: 'initialize result missing protocolVersion, capabilities or serverInfo' };
  }
  return { ok: true };
}

function checkMissingSession(ctx) {
  const probe = ctx && ctx.probes && ctx.probes.missingSession;
  if (!probe) return { skip: 'probes disabled' };
  if (probe.status === 400 || probe.status === 404) return { ok: true };
  return { ok: false, message: 'expected missing session id to be rejected, got HTTP ' + probe.status };
}

function checkUnknownSession(ctx) {
  const probe = ctx && ctx.probes && ctx.probes.unknownSession;
  if (!probe) return { skip: 'probes disabled' };
  if (probe.status === 404) return { ok: true };
  return { ok: false, message: 'expected HTTP 404 for unknown session id, got HTTP ' + probe.status };
}

function checkStateless(ctx) {
  const exchanges = exchangesOf(ctx);
  if (!exchanges.length) return { skip: 'no exchanges recorded' };
  const ex = exchanges.find((e) => e && e.response && e.response.status === 200 && !headerOf(e.request && e.request.headers, 'mcp-session-id'));
  if (ex) return { ok: true };
  return { ok: false, message: 'no successful stateless request without mcp-session-id recorded' };
}

export const LIFECYCLE_RULES = [
  { id: 'MCP-RPC-001', title: 'JSON-RPC version is 2.0', category: 'rpc', severity: 'fail', appliesTo: KNOWN_PROTOCOL_VERSIONS, specRef: RPC_SPEC, check: checkJsonRpcVersion },
  { id: 'MCP-RPC-002', title: 'Response id matches request id and is not null', category: 'rpc', severity: 'fail', appliesTo: KNOWN_PROTOCOL_VERSIONS, specRef: RPC_SPEC, check: checkResponseId },
  { id: 'MCP-RPC-003', title: 'Unknown method returns -32601', category: 'rpc', severity: 'fail', appliesTo: KNOWN_PROTOCOL_VERSIONS, specRef: RPC_SPEC, needsProbe: true, check: checkUnknownMethod },
  { id: 'MCP-RPC-004', title: 'Malformed JSON returns -32700 or HTTP 400', category: 'rpc', severity: 'fail', appliesTo: KNOWN_PROTOCOL_VERSIONS, specRef: RPC_SPEC, needsProbe: true, check: checkMalformedJson },
  { id: 'MCP-HTTP-001', title: 'POST response Content-Type is JSON or SSE', category: 'http', severity: 'fail', appliesTo: KNOWN_PROTOCOL_VERSIONS, specRef: HTTP_SPEC, check: checkPostContentType },
  { id: 'MCP-HTTP-002', title: 'Notifications return HTTP 202 with no body', category: 'http', severity: 'fail', appliesTo: KNOWN_PROTOCOL_VERSIONS, specRef: HTTP_SPEC, check: checkNotifications },
  { id: 'MCP-LEG-001', title: 'Initialize result includes protocolVersion, capabilities and serverInfo', category: 'lifecycle', severity: 'fail', appliesTo: LEGACY_VERSIONS, specRef: HTTP_SPEC, check: checkInitializeResult },
  { id: 'MCP-LEG-002', title: 'Requests missing an issued session id are rejected', category: 'lifecycle', severity: 'fail', appliesTo: LEGACY_VERSIONS, specRef: HTTP_SPEC, needsProbe: true, check: checkMissingSession },
  { id: 'MCP-LEG-003', title: 'Unknown session id returns HTTP 404', category: 'lifecycle', severity: 'fail', appliesTo: LEGACY_VERSIONS, specRef: HTTP_SPEC, needsProbe: true, check: checkUnknownSession },
  { id: 'MCP-MOD-001', title: 'Stateless requests succeed without a session id', category: 'lifecycle', severity: 'fail', appliesTo: MODERN_VERSIONS, specRef: HTTP_SPEC, check: checkStateless },
];
