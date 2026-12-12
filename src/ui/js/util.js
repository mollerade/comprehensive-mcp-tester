/* ── Toasts & clipboard ── */
function safeDecodeParam(s) {
  try { return decodeURIComponent(s); } catch(e) { return s; }
}
function oauthBearerHeader() {
  if (auth.token.expires_at && Date.now() >= auth.token.expires_at && !auth.expiredWarned) {
    auth.expiredWarned = true;
    showToast('Access token expired — sign in again from Auth', 'err');
  }
  return 'Bearer ' + auth.token.access_token;
}
function onAuthBroadcast(ev) {
  if (!ev.data || ev.data.type !== 'mcp-tester-oauth' || !auth.pending) return;
  handleAuthResponse(parseQuery(ev.data.search));
}
function randomHex(nBytes) {
  var a = new Uint8Array(nBytes);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(a);
  } else {
    for (var j = 0; j < nBytes; j++) a[j] = Math.floor(Math.random() * 256);
  }
  var s = '';
  for (var i = 0; i < nBytes; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16);
  return s;
}
function makeTraceparent() {
  return '00-' + randomHex(16) + '-' + randomHex(8) + '-01';
}

function attachTraceparent(params) {
  var p = params || {};
  if (state.era === 'legacy') return p;
  if (!p._meta || typeof p._meta !== 'object') p._meta = {};
  if (!p._meta.traceparent) p._meta.traceparent = makeTraceparent();
  return p;
}

/* Refusal envelope from /proxy when no origin was reached (no HTTP status) */
function proxyRefusalEnvelope(env) {
  var reason = env.error + (env.hint ? ' ' + env.hint : '');
  var detail = 'Proxy: ' + reason;
  return {
    status: null, headers: {}, error: reason,
    body: JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: detail }, id: null }),
    diag: { ok: false, errorType: 'proxy', errorDetail: detail, redirects: env.redirects || [] }
  };
}

function unionScopes(held, needed) {
  var seen = {}, out = [];
  var parts = String(held || '').split(/\s+/).concat(String(needed || '').split(/\s+/));
  for (var i = 0; i < parts.length; i++) {
    var s = parts[i];
    if (s && !seen[s]) { seen[s] = true; out.push(s); }
  }
  return out.join(' ');
}

function recordStepUpScope(needed) {
  var held = (auth.token && auth.token.scope) || auth.scope || '';
  var combined = unionScopes(held, needed || '');
  if (combined) auth.scope = combined;
  auth.stepUpNeeded = true;
  showToast('The server needs more scope' + (combined ? ': ' + combined : '') + '. Sign in again from Auth to step up.', 'err');
}
function sendPopupResult(search) {
  if (window.opener && !window.opener.closed) {
    window.opener.postMessage({ type: 'mcp-tester-oauth', search: search }, location.origin);
    return true;
  }
  if (typeof BroadcastChannel === 'function') {
    var ch = new BroadcastChannel('mcp-tester-oauth');
    ch.postMessage({ type: 'mcp-tester-oauth', search: search });
    ch.close();
    return true;
  }
  return false;
}
function showToast(msg, kind) {
  var wrap = document.getElementById('toastWrap');
  var el = document.createElement('div');
  el.className = 'toast' + (kind === 'err' ? ' err' : '');
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(function() { el.remove(); }, 2600);
}
function copyText(text) {
  function fallback() {
    var ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); showToast('Copied'); } catch(e) { showToast('Copy failed', 'err'); }
    ta.remove();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function(){ showToast('Copied'); }, fallback);
  } else fallback();
}
function copyFromStore(key, which) {
  var d = state.drafts[key];
  if (!d) return;
  var obj = which === 'req' ? d.lastReq : d.lastRes;
  if (obj !== undefined) copyText(JSON.stringify(obj, null, 2));
}

/* ── HTTP helpers ── */
function statusClass(code) {
  if (!code) return 'snet';
  if (code >= 200 && code < 300) return 's2xx';
  if (code >= 400 && code < 500) return 's4xx';
  return 's5xx';
}
function getTimeout() {
  var v = parseInt(document.getElementById('timeoutInput').value, 10);
  return (isNaN(v) || v < 500) ? 15000 : v;
}
function getRetries() {
  return parseInt(document.getElementById('retriesSelect').value, 10) || 0;
}

