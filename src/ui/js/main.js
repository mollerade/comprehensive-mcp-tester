/* ── Init ── */
document.getElementById('appVersion').textContent = 'v' + CLIENT_INFO.version;
bindDelegatedEvents();
if (location.pathname === '/oauth/callback' && !isRedirectCallback()) {
  finishOAuthPopup();
} else {
  loadServers();
  loadVarsStore();
  loadCollections();
  restoreCurrent();
  updateEnvStatusPill();
  renderThemeBtn();
  renderAuthBadge();
  document.getElementById('urlInput').addEventListener('input', renderSaveBtn);
  window.addEventListener('message', onAuthMessage);
  if (typeof BroadcastChannel === 'function') { new BroadcastChannel('mcp-tester-oauth').onmessage = onAuthBroadcast; }
  if (state.servers.length) document.getElementById('sidebar').classList.remove('collapsed');
  if (location.pathname === '/oauth/callback') resumeRedirectSignIn();
}
