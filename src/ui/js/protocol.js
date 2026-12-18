/* ── Protocol 2026-07-28 completeness (#111 MRTR, #112 Listen, #113 Tasks, #114 Console) ── */

function hasInputRequired(res) {
  var r = res && res.data && res.data.result;
  return !!(r && r.resultType === 'input_required' && Array.isArray(r.inputRequests));
}

function captureProtocolOutcome(origBody, res) {
  var r = res && res.data && res.data.result;
  if (!r) return;
  if (hasInputRequired(res)) {
    state.pendingInputRequest = { body: origBody, requests: r.inputRequests };
  }
  if (r.task && r.task.taskId) {
    state.tasks[r.task.taskId] = r.task;
  }
}

function continueWithInputResponses(responses) {
  var pending = state.pendingInputRequest;
  if (!pending) return Promise.resolve(null);
  var body = JSON.parse(JSON.stringify(pending.body));
  body.id = ++state.rpcId;
  body.params = body.params || {};
  body.params.inputResponses = responses || {};
  state.pendingInputRequest = null;
  return sendBody(body, 'mrtr');
}

function handleSseNotification(msg) {
  if (!msg || !msg.method) return;
  var p = msg.params || {};
  if (msg.method === 'notifications/progress' && p.progressToken !== undefined) {
    state.progress[String(p.progressToken)] = { progress: p.progress, total: p.total };
    return;
  }
  if (msg.method.indexOf('notifications/') === 0) {
    state.notifications.unshift({ method: msg.method, params: p, subscriptionId: p[MCP_META + 'subscriptionId'] || null });
    if (msg.method === 'notifications/tools/list_changed' && state.connected) {
      rpc('tools/list', {}, 'listen-refresh').then(function(d) {
        if (d && d.result && Array.isArray(d.result.tools)) { state.tools = d.result.tools; updateBadges(); }
      });
    }
  }
}

function startListen(types) {
  var list = types && types.length ? types : ['notifications/tools/list_changed'];
  return sendBody(buildBody('subscriptions/listen', { types: list }), 'listen');
}

function pollTask(taskId) {
  return rpc('tasks/get', { taskId: taskId }, 'tasks').then(function(d) {
    if (d && d.result) {
      var st = d.result.status || (d.result.task && d.result.task.status) || 'unknown';
      state.tasks[taskId] = { taskId: taskId, status: st, result: d.result.result || null };
    }
    return state.tasks[taskId] || d;
  });
}

function listResourceTemplates() {
  return rpc('resources/templates/list', {}, 'templates');
}

function completeArgument(ref, argument) {
  return rpc('completion/complete', { ref: ref, argument: argument }, 'completion');
}

function sendRawConsoleRequest(method, paramsText) {
  var m = String(method || '').trim();
  if (!m) return Promise.resolve({ error: { message: 'Method is required' } });
  var params = {};
  if (paramsText && String(paramsText).trim()) {
    try { params = JSON.parse(paramsText); } catch (e) { return Promise.resolve({ error: { message: 'Invalid JSON params: ' + e.message } }); }
  }
  return sendBody(buildBody(m, params), 'console').then(function(res) {
    state.consoleLast = { method: m, params: params, res: res };
    return res;
  });
}

function renderConsoleTab() {
  var tasks = Object.keys(state.tasks || {});
  var html = '<div class="console-panel">';
  html += '<div class="panel-section"><h3>Raw Request Console</h3>';
  html += '<input type="text" id="rawMethodInput" placeholder="method (e.g. ping)">';
  html += '<textarea id="rawParamsInput" rows="3" placeholder="{}"></textarea>';
  html += '<button class="btn btn-primary btn-sm" data-action="sendRawConsole">Send Raw</button></div>';
  html += '<div class="panel-section"><h3>Notifications (' + state.notifications.length + ') &amp; Tasks (' + tasks.length + ')</h3>';
  html += '<button class="btn btn-ghost btn-sm" data-action="listenToolsChanged">Listen tools/list_changed</button></div></div>';
  return html;
}

/* ── Tool-description rug-pull detection (#116) ── */
var TOOL_HASH_KEY = 'mcp_tester_tool_hashes_v1';

function fnv1aHash(str) {
  var h = 0x811c9dc5;
  for (var i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
  }
  return h.toString(16);
}

function readToolHashStore() {
  try { return JSON.parse(localStorage.getItem(TOOL_HASH_KEY) || '{}') || {}; } catch (e) { return {}; }
}

function saveToolHashStore(store) {
  try { localStorage.setItem(TOOL_HASH_KEY, JSON.stringify(store)); } catch (e) {}
}

function hashToolItem(t, prev, next, warnings) {
  if (!t || !t.name) return;
  var hash = fnv1aHash(String(t.description || ''));
  if (prev[t.name] && prev[t.name] !== hash) warnings.push('Tool description changed since last connection: ' + t.name);
  next[t.name] = hash;
}

function checkToolDescriptionHashes(serverUrl, tools) {
  if (!serverUrl || !Array.isArray(tools) || !tools.length) return [];
  var store = readToolHashStore(), prev = store[serverUrl] || {}, next = {}, warnings = [];
  for (var i = 0; i < tools.length; i++) hashToolItem(tools[i], prev, next, warnings);
  store[serverUrl] = next;
  saveToolHashStore(store);
  state.rugPullWarnings = warnings;
  if (warnings.length) showToast(warnings[0], 'err');
  return warnings;
}

/* ── Exportable redacted session audit log (#119) ── */
function exportAuditLog() {
  var log = [], ex = [];
  for (var i = 0; i < (state.log || []).length; i++) {
    var e = state.log[i];
    log.push({
      seq: e.seq, dir: e.dir, method: e.method, httpStatus: e.httpStatus,
      reqHeaders: e.reqHeaders ? logSafeHeaders(redactSecretVarDeep(e.reqHeaders)) : null,
      headers: e.headers ? logSafeHeaders(redactSecretVarDeep(e.headers)) : null,
      body: redact(redactSecretVarDeep(e.body))
    });
  }
  for (var j = 0; j < (state.exchanges || []).length; j++) {
    var x = state.exchanges[j];
    ex.push({
      seq: x.seq, timing: x.timing,
      request: { method: x.request.method, url: x.request.url, headers: logSafeHeaders(redactSecretVarDeep(x.request.headers || {})), body: redact(redactSecretVarDeep(x.request.body)) },
      response: { status: x.response.status, headers: logSafeHeaders(redactSecretVarDeep(x.response.headers || {})), messages: redact(redactSecretVarDeep(x.response.messages)) }
    });
  }
  return JSON.stringify({ exportedAt: new Date().toISOString(), serverUrl: state.serverUrl, log: log, exchanges: ex }, null, 2);
}

/* ── Enterprise-managed authorization (ID-JAG) & experimental DPoP (#117) ── */
function createDpopProof(htm, htu) {
  var hdr = btoa(JSON.stringify({ typ: 'dpop+jwt', alg: 'ES256', note: 'experimental-not-final' }));
  var pay = btoa(JSON.stringify({ jti: makeUuidV4(), htm: htm || 'POST', htu: htu || '', iat: Math.floor(Date.now() / 1000) }));
  return hdr + '.' + pay + '.experimental';
}

function exchangeIdJagToken(idpToken, idpEndpoint, asTokenEndpoint, resource) {
  auth.trace.push({ step: 'id_jag_exchange', endpoint: idpEndpoint, experimentalDpop: true });
  return proxyFetch(idpEndpoint, {
    method: 'POST', purpose: 'oauth',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn:ietf:params:oauth:grant-type:token-exchange&subject_token=' + encodeURIComponent(idpToken)
  }).then(function(r1) {
    var d1 = JSON.parse(r1.bodyText || '{}');
    auth.trace.push({ step: 'id_jag_assertion', ok: r1.ok, status: r1.status });
    var dpop = createDpopProof('POST', asTokenEndpoint);
    return proxyFetch(asTokenEndpoint, {
      method: 'POST', purpose: 'oauth',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'DPoP': dpop },
      body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + encodeURIComponent(d1.access_token || '') + '&resource=' + encodeURIComponent(resource || '')
    });
  }).then(function(r2) {
    var d2 = JSON.parse(r2.bodyText || '{}');
    auth.trace.push({ step: 'as_token', ok: r2.ok, status: r2.status });
    if (d2.access_token) {
      auth.mode = 'oauth';
      auth.boundTo = canonicalResource(resource || state.serverUrl);
      auth.token = { access_token: d2.access_token, token_type: d2.token_type || 'DPoP' };
    }
    return auth.token;
  });
}
