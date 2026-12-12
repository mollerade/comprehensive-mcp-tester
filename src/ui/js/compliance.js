/* ── Compliance check tab & exports (#13) ── */
var complianceState = {
  report: null,
  running: false,
  probesEnabled: false,
  controller: null,
};

function complianceStatusOrder(s) {
  var order = { fail: 0, error: 1, warn: 2, skipped: 3, pass: 4, 'not-applicable': 5 };
  return order[s] !== undefined ? order[s] : 9;
}

function sortComplianceResults(results) {
  return (results || []).slice().sort(function(a, b) {
    return complianceStatusOrder(a.status) - complianceStatusOrder(b.status);
  });
}

function renderComplianceBadge(status) {
  var text = String(status || 'unknown');
  var cls = text === 'pass' ? 'st-ok' : text === 'fail' ? 'st-fail' : text === 'warn' || text === 'error' ? 'st-slow' : '';
  return '<span class="http-status ' + cls + '" aria-label="Status: ' + esc(text) + '">' + esc(text) + '</span>';
}

function renderComplianceControls() {
  var h = '<div class="monitor-bar" style="flex-wrap:wrap">';
  h += '<label class="control-group"><input type="checkbox" id="compProbes" ' + (complianceState.probesEnabled ? 'checked' : '') + ' onchange="onCompProbesChange()"> Negative probes</label>';
  h += '<button id="compRunBtn" class="btn btn-primary btn-sm" onclick="runComplianceCheck()" ' + (complianceState.running ? 'disabled' : '') + '>Check compliance</button>';
  if (complianceState.running) h += '<button id="compCancelBtn" class="btn btn-stop btn-sm" onclick="cancelComplianceCheck()">Cancel</button>';
  if (complianceState.report) {
    h += '<button id="compJsonBtn" class="btn btn-ghost btn-sm" onclick="exportComplianceJson()">Export JSON</button>';
    h += '<button id="compMdBtn" class="btn btn-ghost btn-sm" onclick="exportComplianceMarkdown()">Export Markdown</button>';
  }
  return h + '</div>';
}

function complianceCountTile(label, value, activeCls) {
  var n = value || 0;
  return kpi(label, String(n), '', '', n ? activeCls : '');
}

function renderComplianceSummary(r) {
  var c = r.counts || {};
  var note = r.incomplete ? 'incomplete' : (r.probesEnabled ? 'probes enabled' : 'probes disabled');
  var h = '<div class="diag-section"><div class="kpi-row">';
  h += '<div class="kpi-tile"><div class="kpi-label">Verdict</div><div class="kpi-value">' + renderComplianceBadge(r.verdict) + '</div>' +
       '<div class="kpi-note">' + note + '</div></div>';
  h += kpi('Pass', String(c.pass || 0), '', '', 'st-ok');
  h += complianceCountTile('Warn', c.warn, 'st-slow');
  h += complianceCountTile('Fail', c.fail, 'st-fail');
  h += complianceCountTile('Error', c.error, 'st-fail');
  h += kpi('Not applicable', String(c['not-applicable'] || 0), '', '', '');
  return h + '</div></div>';
}

function renderComplianceRule(rule) {
  var h = '<details class="log-entry comp-rule" data-status="' + esc(rule.status) + '">';
  h += '<summary class="log-entry-header">' + renderComplianceBadge(rule.status);
  h += '<span class="log-method">' + esc(rule.id) + '</span>';
  h += '<span style="font-size:12px;color:var(--ink-secondary);min-width:0;overflow:hidden;text-overflow:ellipsis">' + esc(rule.title) + '</span></summary>';
  h += '<div class="log-body"><div class="log-body-content">';
  if (rule.message) h += esc(rule.message) + '\n';
  h += 'Spec: <a href="' + esc(rule.specRef) + '" target="_blank" rel="noopener">' + esc(rule.specRef) + '</a>';
  return h + '</div></div></details>';
}

function renderCompliance() {
  var h = renderComplianceControls();
  if (complianceState.running) h += '<div id="compProgress" class="empty-state">Running compliance check...</div>';
  var r = complianceState.report;
  if (!r) return h + (complianceState.running ? '' : '<div class="empty-state">Connect to a server and click Check compliance</div>');
  h += renderComplianceSummary(r);
  var sorted = sortComplianceResults(r.results);
  h += '<div id="compResults">';
  for (var i = 0; i < sorted.length; i++) h += renderComplianceRule(sorted[i]);
  return h + '</div>';
}

function onCompProbesChange() {
  var el = document.getElementById('compProbes');
  complianceState.probesEnabled = !!(el && el.checked);
}

function cancelComplianceCheck() {
  if (complianceState.controller) complianceState.controller.abort();
  complianceState.running = false;
  if (!complianceState.report) {
    complianceState.report = { schemaVersion: 1, claimedVersion: state.protocolVersion || null, verdict: 'warn', counts: { pass: 0, warn: 0, fail: 0, error: 0, skipped: 0, 'not-applicable': 0 }, results: [], incomplete: true, probesEnabled: complianceState.probesEnabled };
  } else {
    complianceState.report.incomplete = true;
  }
  renderTab();
}

function runComplianceCheck() {
  var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  complianceState.controller = ctrl;
  complianceState.running = true;
  complianceState.report = null;
  renderTab();
  var payload = {
    claimedVersion: state.protocolVersion || null,
    probed: complianceState.probesEnabled,
    exchanges: state.exchanges || [],
    probes: {},
  };
  return fetch('/compliance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: ctrl ? ctrl.signal : undefined,
  }).then(function(res) { return res.json(); }).then(function(report) {
    report.schemaVersion = 1;
    report.probesEnabled = complianceState.probesEnabled;
    report.incomplete = false;
    complianceState.report = report;
    complianceState.running = false;
    renderTab();
    return report;
  }).catch(function(e) {
    if (e && e.name === 'AbortError') return;
    complianceState.running = false;
    complianceState.report = { schemaVersion: 1, claimedVersion: state.protocolVersion || null, verdict: 'warn', counts: { pass: 0, warn: 0, fail: 0, error: 1, skipped: 0, 'not-applicable': 0 }, results: [], incomplete: true, probesEnabled: complianceState.probesEnabled };
    renderTab();
  });
}

function complianceMarkdown(report) {
  var lines = ['# MCP compliance report', '', '- Verdict: ' + report.verdict, '- Claimed version: ' + (report.claimedVersion || 'unknown'), '- Probes: ' + (report.probesEnabled ? 'enabled' : 'disabled'), '', '| Rule | Status | Title |', '| :--- | :--- | :--- |'];
  var sorted = sortComplianceResults(report.results);
  for (var i = 0; i < sorted.length; i++) {
    var r = sorted[i];
    lines.push('| ' + mdCell(r.id) + ' | ' + mdCell(r.status) + ' | ' + mdCell(r.title) + ' |');
  }
  return lines.join('\n') + '\n';
}

function complianceFilename(ext) {
  var host = 'unknown';
  try { host = new URL(state.serverUrl).hostname || 'unknown'; } catch(e) {}
  var ts = new Date().toISOString().replace(/[:.]/g, '-');
  return 'compliance-' + host + '-' + ts + '.' + ext;
}

function downloadText(name, content, type) {
  var blob = new Blob([content], { type: type });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(function() { URL.revokeObjectURL(a.href); }, 1000);
}

function exportComplianceJson() {
  if (!complianceState.report) return;
  downloadText(complianceFilename('json'), JSON.stringify(complianceState.report, null, 2) + '\n', 'application/json');
}

function exportComplianceMarkdown() {
  if (!complianceState.report) return;
  downloadText(complianceFilename('md'), complianceMarkdown(complianceState.report), 'text/markdown');
}
