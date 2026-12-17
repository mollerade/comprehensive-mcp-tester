/* ── Connection flow diagram (#15) and Mermaid export (#16) ── */

function flowStepStatus(entry) {
  if (entry.dir === 'err') return 'fail';
  if (entry.httpStatus && entry.httpStatus >= 400) return 'fail';
  if (entry.diag && entry.diag.ok === false) return 'fail';
  return 'ok';
}

function flowParticipantsFor(steps) {
  var list = ['Browser', 'TesterProxy', 'MCPServer'];
  for (var i = 0; i < steps.length; i++) {
    if (steps[i].auth) { list.push('AuthServer'); break; }
  }
  return list;
}

function flowStepFromEntry(e) {
  var isAuth = e.dir === 'oauth' || /auth|token|issuer|challenge|register/i.test(String(e.method || ''));
  return {
    seq: e.seq,
    label: String(e.method || e.dir || 'step'),
    status: flowStepStatus(e),
    httpStatus: e.httpStatus || null,
    auth: isAuth,
    from: 'Browser',
    to: isAuth ? 'AuthServer' : 'MCPServer'
  };
}

function flowEra(hasInit, hasDiscover) {
  if (hasInit) return 'legacy';
  return hasDiscover ? 'stateless' : 'unknown';
}

/* Era probes: when the server refuses them, the client falls back to initialize */
var FLOW_PROBES = { 'server/discover': true, negotiate: true };

/* Walks the steps in order. A refused probe stays pending until initialize shows the
   fallback worked (then it is 'fallback', not a failure); any other failure marks the
   rest of that connection attempt not reached. Each server/discover starts a new attempt. */
function flowMarkStatuses(steps) {
  var failed = false, probes = [];
  for (var i = 0; i < steps.length; i++) {
    var st = steps[i];
    if (st.label === 'server/discover') { failed = false; probes = []; }
    if (failed) { st.status = 'not_reached'; continue; }
    if (FLOW_PROBES[st.label] && st.status === 'fail') { probes.push(st); continue; }
    if (st.label === 'initialize' && probes.length) {
      for (var p = 0; p < probes.length; p++) probes[p].status = 'fallback';
      probes = [];
    } else if (probes.length) {
      st.status = 'not_reached'; failed = true; continue;
    }
    failed = st.status === 'fail';
  }
}

function flowModel(logEntries) {
  var entries = Array.isArray(logEntries) ? logEntries.slice().reverse() : [];
  var steps = [], hasInit = false, hasDiscover = false;
  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    if (!e || e.dir === 'req') continue;
    var step = flowStepFromEntry(e);
    hasInit = hasInit || step.label === 'initialize';
    hasDiscover = hasDiscover || step.label === 'server/discover';
    steps.push(step);
  }
  flowMarkStatuses(steps);
  return { era: flowEra(hasInit, hasDiscover), participants: flowParticipantsFor(steps), steps: steps };
}

function flowStepColor(status) {
  if (status === 'fail') return 'var(--st-fail)';
  if (status === 'ok') return 'var(--st-ok)';
  return 'var(--ink-muted)';
}

function flowStepSuffix(status) {
  if (status === 'not_reached') return ' (not reached)';
  if (status === 'fallback') return ' (refused, fell back)';
  return '';
}

function redactFlowText(text, secrets) {
  var out = String(text == null ? '' : text);
  for (var i = 0; i < secrets.length; i++) {
    if (secrets[i]) out = out.split(secrets[i]).join('[redacted]');
  }
  return out;
}

function activeSecrets() {
  var out = [];
  if (typeof auth === 'object' && auth) {
    if (auth.bearer) out.push(auth.bearer);
    if (auth.apiKeyValue) out.push(auth.apiKeyValue);
    if (auth.clientSecret) out.push(auth.clientSecret);
    if (auth.token && auth.token.access_token) out.push(auth.token.access_token);
    if (auth.token && auth.token.refresh_token) out.push(auth.token.refresh_token);
  }
  return out;
}

var MERMAID_ESCAPES = { '#': '#35;', ';': '#59;', '"': '#quot;' };

function escapeMermaidLabel(text) {
  return String(text == null ? '' : text)
    .replace(/[#;"]/g, function(ch) { return MERMAID_ESCAPES[ch]; })
    .replace(/\r?\n/g, ' ');
}

function flowToMermaid(model, opts) {
  var secrets = (opts && opts.secrets) || activeSecrets();
  var lines = ['sequenceDiagram'];
  for (var p = 0; p < model.participants.length; p++) {
    lines.push('  participant ' + model.participants[p]);
  }
  for (var i = 0; i < model.steps.length; i++) {
    var st = model.steps[i];
    var clean = escapeMermaidLabel(redactFlowText(st.label, secrets));
    lines.push('  ' + st.from + (FLOW_ARROWS[st.status] || '->>') + st.to + ': ' + clean);
    var note = flowMermaidNote(st);
    if (note) lines.push('  Note over ' + st.from + ',' + st.to + ': ' + note);
  }
  return lines.join('\n');
}

var FLOW_ARROWS = { fail: '--x', fallback: '-->>' };

function flowMermaidNote(st) {
  var http = st.httpStatus ? ' (HTTP ' + st.httpStatus + ')' : '';
  if (st.status === 'fail') return 'failed' + http;
  if (st.status === 'fallback') return 'refused' + http + ', fell back to initialize';
  return '';
}

function renderFlowSvg(model) {
  var width = 640, rowH = 44, top = 46;
  var height = Math.max(140, top + model.steps.length * rowH + 20);
  var xs = {};
  var gap = (width - 120) / Math.max(1, model.participants.length - 1);
  var svg = '<svg viewBox="0 0 ' + width + ' ' + height + '" width="100%" style="height:auto;display:block" role="img" aria-label="Connection flow">';
  for (var p = 0; p < model.participants.length; p++) {
    var name = model.participants[p], x = 60 + p * gap;
    xs[name] = x;
    svg += '<line x1="' + x + '" y1="30" x2="' + x + '" y2="' + (height - 12) + '" stroke="var(--viz-grid)" stroke-dasharray="3 3"/>';
    svg += '<text x="' + x + '" y="20" text-anchor="middle" font-size="11" fill="var(--ink)">' + esc(name) + '</text>';
  }
  for (var i = 0; i < model.steps.length; i++) {
    var st = model.steps[i], y = top + i * rowH;
    var color = flowStepColor(st.status);
    var x1 = xs[st.from] || 60, x2 = xs[st.to] || 300;
    svg += '<g class="flow-step" data-action="jumpToLog" data-idx="' + st.seq + '" data-status="' + st.status + '" style="cursor:pointer">';
    svg += '<line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '" stroke="' + color + '" stroke-width="2"' + (st.status === 'fallback' ? ' stroke-dasharray="6 4"' : '') + '/>';
    svg += '<text x="' + ((x1 + x2) / 2) + '" y="' + (y - 6) + '" text-anchor="middle" font-size="10" fill="' + color + '">' + esc(st.label) + flowStepSuffix(st.status) + '</text>';
    svg += '</g>';
  }
  return svg + '</svg>';
}

function renderFlowTab() {
  var model = flowModel(state.log);
  var h = '<div class="flow-head"><span class="flow-era">Mode: <b>' + esc(model.era) + '</b></span>';
  h += '<button class="btn btn-ghost btn-sm" id="copyMermaidBtn" data-action="copyMermaid">Copy Mermaid</button>';
  h += '<button class="btn btn-ghost btn-sm" id="downloadFlowMdBtn" data-action="downloadFlowMd">Download .md</button></div>';
  if (!model.steps.length) return h + '<div class="empty-state">Connect to a server to see the connection flow.</div>';
  return h + '<div class="chart-card">' + renderFlowSvg(model) + '</div>';
}

function flowMarkdownReport() {
  var model = flowModel(state.log);
  var host = hintHostOf(state.serverUrl) || 'none';
  return '# MCP Connection Flow\n\n- Version: ' + CLIENT_INFO.version + '\n- Host: ' + host + '\n- Era: ' + model.era + '\n\n```mermaid\n' + flowToMermaid(model) + '\n```\n';
}

function copyMermaid() {
  copyText(flowToMermaid(flowModel(state.log)));
}

function downloadFlowMd() {
  var blob = new Blob([flowMarkdownReport()], { type: 'text/markdown' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'mcp-flow.md';
  document.body.appendChild(a);
  a.click();
  setTimeout(function() { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function jumpToLog(seq) {
  switchTab('log');
  var el = document.querySelectorAll ? document.querySelectorAll('[data-seq="' + seq + '"]')[0] : null;
  if (el && el.scrollIntoView) el.scrollIntoView();
  if (el && el.classList) el.classList.add('highlight');
}
