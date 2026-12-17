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

function flowModel(logEntries) {
  var entries = Array.isArray(logEntries) ? logEntries.slice().reverse() : [];
  var steps = [], hasInit = false, hasDiscover = false, failed = false;
  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    if (!e || e.dir === 'req') continue;
    var step = flowStepFromEntry(e);
    hasInit = hasInit || step.label === 'initialize';
    hasDiscover = hasDiscover || step.label === 'server/discover';
    if (failed) step.status = 'not_reached';
    else failed = step.status === 'fail';
    steps.push(step);
  }
  return { era: flowEra(hasInit, hasDiscover), participants: flowParticipantsFor(steps), steps: steps };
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
    var arrow = st.status === 'fail' ? '--x' : '->>';
    lines.push('  ' + st.from + arrow + st.to + ': ' + clean);
    if (st.status === 'fail') {
      lines.push('  Note over ' + st.from + ',' + st.to + ': failed' + (st.httpStatus ? ' (HTTP ' + st.httpStatus + ')' : ''));
    }
  }
  return lines.join('\n');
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
    var color = st.status === 'fail' ? 'var(--st-fail)' : (st.status === 'not_reached' ? 'var(--ink-muted)' : 'var(--st-ok)');
    var x1 = xs[st.from] || 60, x2 = xs[st.to] || 300;
    svg += '<g class="flow-step" data-action="jumpToLog" data-idx="' + st.seq + '" style="cursor:pointer">';
    svg += '<line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '" stroke="' + color + '" stroke-width="2"/>';
    svg += '<text x="' + ((x1 + x2) / 2) + '" y="' + (y - 6) + '" text-anchor="middle" font-size="10" fill="' + color + '">' + esc(st.label) + (st.status === 'not_reached' ? ' (not reached)' : '') + '</text>';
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
