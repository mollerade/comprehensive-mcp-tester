/* ── Delegated DOM events (#107): no inline on*= handlers, strict CSP ── */

function dispatchClickAction(el, ev) {
  var action = el.getAttribute('data-action');
  var key = el.getAttribute('data-key');
  var idx = el.getAttribute('data-idx');
  var n = idx != null ? parseInt(idx, 10) : NaN;
  var stop = el.getAttribute('data-stop') === '1';
  if (stop) ev.stopPropagation();
  var fn = CLICK_ACTIONS[action];
  if (fn) fn(el, ev, key, n);
}

var CLICK_ACTIONS = {
  toggleSidebar: function() { toggleSidebar(); },
  openEditorForCurrent: function() { openEditorForCurrent(); },
  handleConnect: function() { handleConnect(); },
  cycleTheme: function() { cycleTheme(); },
  showHeadersModal: function() { showHeadersModal(); },
  openAuthModal: function() { openAuthModal(); },
  clearLog: function() { clearLog(); },
  openEditorNew: function() { openEditorNew(); },
  switchTab: function(el) { switchTab(el.getAttribute('data-tab')); },
  hideServerModal: function() { hideServerModal(); },
  saveServerFromModal: function() { saveServerFromModal(); },
  hideHeadersModal: function() { hideHeadersModal(); },
  saveHeaders: function() { saveHeaders(); },
  forgetCredentials: function() { forgetCredentials(); },
  hideAuthModal: function() { hideAuthModal(); },
  applyAuth: function() { applyAuth(); },
  startSignIn: function() { startSignIn(); },
  getClientCredentialsToken: function() { getClientCredentialsToken(); },
  discoverOnly: function() { discoverOnly(); },
  cancelCompliance: function() { cancelCompliance(); },
  startComplianceCheck: function() { startComplianceCheck(); },
  copyComplianceMarkdown: function() { copyComplianceMarkdown(); },
  downloadComplianceJson: function() { downloadComplianceJson(); },
  downloadComplianceJunit: function() { downloadComplianceJunit(); },
  toggleComplianceQuiet: function() { toggleComplianceQuiet(); },
  toggleMonitor: function() { toggleMonitor(); },
  doProbe: function() { doProbe(); },
  exportReport: function() { exportReport(); },
  resetDiag: function() { resetDiag(); },
  showProbeTip: function(el, ev, key, n) { showProbeTip(ev, n); },
  toggleLogEntry: function(el, ev, key, n) { toggleLogEntry(n, el); },
  selectServer: function(el, ev, key, n) { selectServer(n); },
  openEditorFor: function(el, ev, key, n) { openEditorFor(n); },
  deleteServer: function(el, ev, key, n) { deleteServer(n); },
  clearFilter: function() { clearFilter(); },
  toggleItem: function(el, ev, key, n) { toggleItem(el.getAttribute('data-type'), n); },
  stopPropagation: function() {},
  setMode: function(el, ev, key) { setMode(key, el.getAttribute('data-mode')); },
  invokeTool: function(el, ev, key, n) { invokeTool(n); },
  resetSuggestion: function(el, ev, key, n) { resetSuggestion(key, n); },
  readResource: function(el, ev, key, n) { readResource(n); },
  getPrompt: function(el, ev, key, n) { getPrompt(n); },
  copyFromStore: function(el, ev, key) { copyFromStore(key, el.getAttribute('data-part')); },
  cancelRun: function(el, ev, key) { cancelRun(key); },
  dismissHint: function(el) { dismissHint(el.getAttribute('data-hint-id')); },
  reconnectFromHint: function() { disconnect(); handleConnect(); },
  jumpToLog: function(el, ev, key, n) { jumpToLog(n); },
  copyMermaid: function() { copyMermaid(); },
  downloadFlowMd: function() { downloadFlowMd(); },
  replayLogEntry: function(el, ev, key, n) { replayLogEntry(n); },
  copyLogCurl: function(el, ev, key, n) { copyLogCurl(n); },
  copyLogPowerShell: function(el, ev, key, n) { copyLogPowerShell(n); },
  editReplay: function(el, ev, key, n) { editReplay(n); },
  sendEditedReplay: function(el, ev, key, n) { sendEditedReplay(n); },
  cancelEditReplay: function(el, ev, key, n) { cancelEditReplay(n); },
  toggleSecretsOnce: function() { toggleSecretsOnce(); },
  runCollectionIdx: function(el, ev, key, n) { runCollection(n); },
  sendRawConsole: function() { sendRawConsoleRequest(document.getElementById('rawMethodInput').value, document.getElementById('rawParamsInput').value); },
  listenToolsChanged: function() { startListen(['notifications/tools/list_changed']); }
};

var INPUT_ACTIONS = {
  onFilterInput: function() { onFilterInput(); },
  onSlowChange: function() { onSlowChange(); },
  saveFormDraft: function(el) { saveFormDraft(el.getAttribute('data-key'), parseInt(el.getAttribute('data-idx'), 10)); },
  onJsonEdit: function(el) { onJsonEdit(el.getAttribute('data-key')); }
};

var CHANGE_ACTIONS = {
  persistCurrent: function() { persistCurrent(); },
  onIntervalChange: function() { onIntervalChange(); },
  onSlowChange: function() { onSlowChange(); },
  onAuthModeChange: function() { onAuthModeChange(); },
  switchEnvironment: function(el) { switchEnvironment(el.value); },
  saveFormDraft: function(el) { saveFormDraft(el.getAttribute('data-key'), parseInt(el.getAttribute('data-idx'), 10)); }
};

function onDelegatedClick(ev) {
  var el = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
  if (el) dispatchClickAction(el, ev);
}

function onDelegatedInput(ev) {
  var el = ev.target && ev.target.closest ? ev.target.closest('[data-input]') : null;
  if (!el) return;
  var fn = INPUT_ACTIONS[el.getAttribute('data-input')];
  if (fn) fn(el, ev);
}

function onDelegatedChange(ev) {
  var el = ev.target && ev.target.closest ? ev.target.closest('[data-change]') : null;
  if (!el) return;
  var fn = CHANGE_ACTIONS[el.getAttribute('data-change')];
  if (fn) fn(el, ev);
}

function handleCollectionReorderKey(ev) {
  if (!ev.altKey || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
  if (moveCollectionByTarget(ev.target, ev.key === 'ArrowUp' ? -1 : 1) && state.activeTab === 'collections') renderTab();
}

function onDelegatedKeydown(ev) {
  if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-keydown') === 'connectOnEnter' && ev.key === 'Enter') {
    handleConnect();
    return;
  }
  handleCollectionReorderKey(ev);
}

function onDelegatedOver(ev) {
  var el = ev.target && ev.target.closest ? ev.target.closest('[data-hover="showProbeTip"]') : null;
  if (el) showProbeTip(ev, parseInt(el.getAttribute('data-idx'), 10));
}

function onDelegatedOut(ev) {
  var el = ev.target && ev.target.closest ? ev.target.closest('[data-hover="showProbeTip"]') : null;
  if (el) hideTip();
}

function bindDelegatedEvents() {
  document.addEventListener('click', onDelegatedClick);
  document.addEventListener('input', onDelegatedInput);
  document.addEventListener('change', onDelegatedChange);
  document.addEventListener('keydown', onDelegatedKeydown);
  document.addEventListener('mouseover', onDelegatedOver);
  document.addEventListener('mouseout', onDelegatedOut);
}
