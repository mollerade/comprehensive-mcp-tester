/* ── Log-driven hints engine (#14): pure, deterministic, dismissible ── */

function hintHeader(headers, name) {
  if (!headers) return '';
  var lower = name.toLowerCase();
  for (var k in headers) {
    if (Object.prototype.hasOwnProperty.call(headers, k) && k.toLowerCase() === lower) return String(headers[k] || '');
  }
  return '';
}

function hintBodyText(entry) {
  if (!entry || entry.body == null) return '';
  return typeof entry.body === 'string' ? entry.body : JSON.stringify(entry.body);
}

function hintHostOf(url) {
  if (!url) return '';
  try { return new URL(url).hostname; } catch(e) { return String(url); }
}

function isHtmlLike(entry) {
  var ct = hintHeader(entry.headers, 'content-type').toLowerCase();
  var text = hintBodyText(entry).trim().toLowerCase();
  return ct.indexOf('text/html') !== -1 || text.indexOf('<!doctype html') === 0 || text.indexOf('<html') === 0;
}

function hintDetail(entry) {
  return String((entry.diag && entry.diag.errorDetail) || (entry.body && entry.body.message) || hintBodyText(entry) || '');
}

var HINT_RULES = [
  function(e, ctx) {
    if (e.httpStatus !== 401 || hintHeader(e.headers, 'www-authenticate')) return null;
    return { id: 'HINT-AUTH-001', title: 'HTTP 401 without WWW-Authenticate challenge',
             detail: 'The server refused credentials without advertising an OAuth challenge header. Configure a Bearer token or API key in Auth for ' + (hintHostOf(ctx.serverUrl) || 'this server') + '.' };
  },
  function(e) {
    var d = hintDetail(e).toLowerCase();
    if (e.httpStatus !== 406 && d.indexOf('accept') === -1) return null;
    return { id: 'HINT-HTTP-001', title: 'Accept header rejected (HTTP 406)',
             detail: 'MCP Streamable HTTP requires Accept: application/json, text/event-stream. The proxy repairs Accept automatically; check if an upstream gateway stripped it.' };
  },
  function(e, ctx) {
    var d = hintDetail(e);
    if (d.indexOf('ALLOWED_ORIGINS') === -1 && d.indexOf('MCP_TESTER_ALLOWED_TARGETS') === -1 && !(e.diag && e.diag.errorType === 'policy')) return null;
    var host = hintHostOf(ctx.serverUrl || e.url) || 'this host';
    return { id: 'HINT-POLICY-001', title: 'Host blocked by target allowlist',
             detail: 'The proxy blocked ' + host + '. Add it to ALLOWED_ORIGINS (or MCP_TESTER_ALLOWED_TARGETS) and restart the server.' };
  },
  function(e) {
    var errType = e.diag && e.diag.errorType;
    if (errType !== 'timeout' && hintDetail(e).toLowerCase().indexOf('timed out') === -1) return null;
    return { id: 'HINT-NET-001', title: 'Request timed out after retries',
             detail: 'The server did not finish before the deadline. Increase the timeout, check network latency, or inspect the server logs.' };
  },
  function(e, ctx) {
    if (e.httpStatus !== 404 || (ctx.era !== 'legacy' && !ctx.sessionId)) return null;
    return { id: 'HINT-SESSION-001', title: 'Legacy session expired (HTTP 404)',
             detail: 'The server no longer recognises this Mcp-Session-Id. Reconnect to run initialize and start a fresh session.', action: 'reconnect' };
  },
  function(e) {
    var d = hintDetail(e).toLowerCase();
    if (d.indexOf('enotfound') === -1 && d.indexOf('dns') === -1 && d.indexOf('tls') === -1 && d.indexOf('certificate') === -1 && d.indexOf('cert_') === -1) return null;
    return { id: 'HINT-NET-002', title: 'DNS or TLS connection failure',
             detail: 'Could not resolve the hostname or verify its TLS certificate. Check the URL spelling, VPN/corporate DNS, and certificate chain.' };
  },
  function(e) {
    if (!isHtmlLike(e)) return null;
    return { id: 'HINT-RESP-001', title: 'HTML response where JSON was expected',
             detail: 'The server returned HTML instead of JSON-RPC. Verify the MCP endpoint URL or check whether an SSO/VPN login page intercepted the request.' };
  }
];

function isFailureEntry(entry) {
  if (!entry) return false;
  if (entry.dir === 'err') return true;
  if (entry.httpStatus && entry.httpStatus >= 400) return true;
  return !!(entry.diag && entry.diag.ok === false);
}

function hintsFor(entry, context) {
  if (!isFailureEntry(entry) && !(entry && isHtmlLike(entry))) return [];
  var ctx = context || {};
  var dismissed = ctx.dismissed || {};
  var out = [];
  for (var i = 0; i < HINT_RULES.length; i++) {
    var h = HINT_RULES[i](entry, ctx);
    if (h && !dismissed[h.id]) out.push(h);
  }
  return out;
}

function hintContext() {
  var key = canonicalResource(state.serverUrl || '');
  return {
    serverUrl: state.serverUrl,
    era: state.era,
    sessionId: state.sessionId,
    dismissed: (state.dismissedHints && state.dismissedHints[key]) || {}
  };
}

function dismissHint(hintId) {
  if (!state.dismissedHints) state.dismissedHints = {};
  var key = canonicalResource(state.serverUrl || '');
  if (!state.dismissedHints[key]) state.dismissedHints[key] = {};
  state.dismissedHints[key][hintId] = true;
  if (state.activeTab === 'log') renderTab();
}

function renderHintItems(hints) {
  if (!hints.length) return '';
  var h = '<div class="hint-list">';
  for (var i = 0; i < hints.length; i++) {
    var item = hints[i];
    h += '<div class="hint-card" data-hint-id="' + esc(item.id) + '">';
    h += '<div class="hint-head"><b>' + esc(item.id) + '</b> ' + esc(item.title) + '</div>';
    h += '<div class="hint-detail">' + esc(item.detail) + '</div>';
    h += '<div class="hint-actions">';
    if (item.action === 'reconnect') h += '<button class="btn btn-primary btn-sm" data-action="reconnectFromHint">Reconnect</button>';
    h += '<button class="btn btn-ghost btn-sm" data-action="dismissHint" data-hint-id="' + esc(item.id) + '">Dismiss</button>';
    h += '</div></div>';
  }
  return h + '</div>';
}
