/* ── Flows ── */
function startSignIn() {
  var serverUrl = currentServerUrl();
  if (!serverUrl) { showToast('Enter a server URL first', 'err'); return; }
  readAuthForm();
  auth.mode = 'oauth';
  // Open the window now, while we still have the click: pop-up blockers (and iPad Safari) require it.
  // If pop-ups are blocked anyway, this page redirects instead and resumes on return.
  var popup = window.open('', 'mcp_tester_oauth', 'width=520,height=720');
  if (popup) {
    try { popup.document.title = 'Signing in\u2026'; popup.document.body.textContent = 'Finding the authorization server\u2026'; } catch(e) {}
  }
  auth.trace = []; auth.busy = true; auth.pending = null;
  renderAuthModal();

  discoverAuth(serverUrl).then(function(d) {
    var methods = d.as.code_challenge_methods_supported;
    if (!methods || methods.indexOf('S256') === -1) {
      traceStep('PKCE support', 'fail', methods ? 'code_challenge_methods_supported lacks S256: ' + methods.join(', ')
                                                : 'The server does not advertise code_challenge_methods_supported, so PKCE support cannot be confirmed');
      throw new Error('no PKCE S256');
    }
    if (!d.as.authorization_endpoint) { traceStep('Authorization endpoint', 'fail', 'No authorization_endpoint in the metadata'); throw new Error('no authorization_endpoint'); }
    if (!isNavigableAuthUrl(d.as.authorization_endpoint)) {
      traceStep('Authorization endpoint', 'fail', 'authorization_endpoint must be https (or http on loopback); refusing to open "' + d.as.authorization_endpoint + '"');
      throw new Error('unsafe authorization_endpoint');
    }
    return registerClient(d.as).then(function(client) {
      return makePkce().then(function(pkce) {
        var st = randomString(16);
        auth.pending = {
          state: st, verifier: pkce.verifier, issuer: d.as.issuer,
          issSupported: d.as.authorization_response_iss_parameter_supported === true,
          tokenEndpoint: d.as.token_endpoint, authMethods: d.as.token_endpoint_auth_methods_supported,
          client: client, resource: d.resource, scope: d.scope, popup: popup,
          boundTo: canonicalResource(serverUrl)
        };
        var q = { response_type: 'code', client_id: client.client_id, redirect_uri: redirectUri(),
                  code_challenge: pkce.challenge, code_challenge_method: 'S256', state: st,
                  resource: d.resource, scope: d.scope };
        var ep = d.as.authorization_endpoint, target = ep + (ep.indexOf('?') === -1 ? '?' : '&') + formEncode(q);
        var scopeNote = d.scope ? ' (scope "' + d.scope + '")' : ' (no scope)';
        if (popup) {
          traceStep('Authorization request', 'info', 'Sign in in the pop-up window' + scopeNote, { url: ep });
          popup.opener = null;
          popup.location.href = target;
          return;
        }
        traceStep('Authorization request', 'info', 'Pop-ups are blocked, so this page redirects to sign in and resumes when it returns' + scopeNote, { url: ep });
        if (!savePendingRedirect()) throw new Error('pop-ups are blocked and this browser cannot keep the sign-in state; allow pop-ups');
        location.href = target;
      });
    });
  }).catch(function(e) {
    try { if (popup) popup.close(); } catch(x) {}
    auth.busy = false; auth.pending = null;
    showToast('Sign-in stopped: ' + e.message, 'err');
    renderAuthModal();
  });
}

function onAuthMessage(ev) {
  if (ev.origin !== location.origin || !ev.data || ev.data.type !== 'mcp-tester-oauth') return;
  var p = auth.pending;
  if (!p || ev.source !== p.popup) return;
  handleAuthResponse(parseQuery(ev.data.search));
}

function handleAuthResponse(q) {
  var p = auth.pending;
  auth.pending = null;
  try { if (p.popup) p.popup.close(); } catch(e) {}
  function stop(msg) { auth.busy = false; renderAuthModal(); showToast(msg, 'err'); }
  if (q.state !== p.state) { traceStep('Authorization response', 'fail', 'state does not match the request, so the response is ignored'); return stop('Sign-in failed'); }
  // Before anything else, including showing an error: an unchecked issuer is a mix-up attack
  var issProblem = checkIss(q.iss, p.issuer, p.issSupported);
  if (issProblem) { traceStep('Issuer check (RFC 9207)', 'fail', issProblem + '. The code was not sent anywhere.'); return stop('Sign-in rejected: issuer mismatch'); }
  traceStep('Issuer check (RFC 9207)', q.iss ? 'ok' : 'warn', q.iss ? 'iss matches ' + p.issuer : 'No iss in the response; allowed because the server does not advertise support');
  if (q.error) { traceStep('Authorization response', 'fail', q.error + (q.error_description ? ': ' + q.error_description : '')); return stop('Sign-in failed: ' + q.error); }
  if (!q.code) { traceStep('Authorization response', 'fail', 'No code in the response'); return stop('Sign-in failed'); }
  traceStep('Authorization response', 'ok', 'Received an authorization code');

  tokenRequest('Token request', p.tokenEndpoint, {
    grant_type: 'authorization_code', code: q.code, redirect_uri: redirectUri(),
    code_verifier: p.verifier, resource: p.resource
  }, p.client, p.authMethods).then(function(r) {
    acceptToken('Token request', r, p.tokenEndpoint, { issuer: p.issuer, boundTo: p.boundTo, scope: p.scope,
      renew: { grant: 'refresh_token', endpoint: p.tokenEndpoint, client: p.client, authMethods: p.authMethods, resource: p.resource } });
    auth.busy = false;
    renderAuthModal(); renderAuthBadge();
    showToast('Signed in');
    if (!state.connected && !state.connecting && canonicalResource(currentServerUrl()) === p.boundTo) { hideAuthModal(); handleConnect(); }
  }).catch(function(e) { stop('Sign-in failed: ' + e.message); });
}

function getClientCredentialsToken() {
  var serverUrl = currentServerUrl();
  if (!serverUrl) { showToast('Enter a server URL first', 'err'); return; }
  readAuthForm();
  auth.mode = 'client_credentials';
  if (!auth.clientId || !auth.clientSecret) { showToast('Client credentials need a client ID and secret', 'err'); return; }
  var cc = customCredentialSettings();
  if (!cc) { showToast('Custom credentials need two different field names', 'err'); return; }
  auth.trace = []; auth.busy = true;
  renderAuthModal();
  var where = auth.tokenEndpoint
    ? Promise.resolve({ tokenEndpoint: auth.tokenEndpoint, methods: null, issuer: null, resource: canonicalResource(serverUrl), scope: auth.scope })
    : discoverAuth(serverUrl).then(function(d) {
        return { tokenEndpoint: d.as.token_endpoint, methods: d.as.token_endpoint_auth_methods_supported, issuer: d.as.issuer, resource: d.resource, scope: d.scope };
      });
  where.then(function(w) {
    var renew = { grant: 'client_credentials', endpoint: w.tokenEndpoint, client: { client_id: auth.clientId, client_secret: auth.clientSecret },
                  authMethods: w.methods, resource: w.resource, scope: w.scope, cc: cc };
    return clientCredentialsRequest('Token request (client credentials)', renew).then(function(r) {
      acceptToken('Token request (client credentials)', r, w.tokenEndpoint, { issuer: w.issuer, boundTo: canonicalResource(serverUrl), scope: w.scope, renew: renew });
      auth.busy = false;
      renderAuthModal(); renderAuthBadge();
      showToast('Token received');
      if (!state.connected && !state.connecting) { hideAuthModal(); handleConnect(); }
    });
  }).catch(function(e) {
    auth.busy = false;
    renderAuthModal();
    showToast('No token: ' + e.message, 'err');
  });
}

function discoverOnly() {
  var serverUrl = currentServerUrl();
  if (!serverUrl) { showToast('Enter a server URL first', 'err'); return; }
  readAuthForm();
  auth.trace = []; auth.busy = true;
  renderAuthModal();
  discoverAuth(serverUrl).then(function(d) {
    var m = d.as.code_challenge_methods_supported;
    traceStep('PKCE support', m && m.indexOf('S256') !== -1 ? 'ok' : 'fail', m ? 'Methods: ' + m.join(', ') : 'code_challenge_methods_supported is missing');
    traceStep('Registration options', 'info',
      'Client ID metadata documents: ' + (d.as.client_id_metadata_document_supported === true ? 'yes' : 'no') +
      '; dynamic registration: ' + (d.as.registration_endpoint ? 'yes (deprecated)' : 'no') +
      '; iss in responses: ' + (d.as.authorization_response_iss_parameter_supported === true ? 'yes' : 'not advertised'));
  }).catch(function() {}).then(function() { auth.busy = false; renderAuthModal(); });
}

/* ── Redirect fallback ──
   Only the in-flight request is kept, in this tab's sessionStorage, and it is removed
   the moment the page returns. Tokens never leave memory, and neither does a client
   secret: it is left out, and a sign-in that needs one asks for it again on return. */
function savePendingRedirect() {
  var p = auth.pending, pending = {};
  for (var k in p) { if (Object.prototype.hasOwnProperty.call(p, k) && k !== 'popup') pending[k] = p[k]; }
  if (p.client && p.client.client_secret) {
    var client = {};
    for (var c in p.client) { if (Object.prototype.hasOwnProperty.call(p.client, c) && c !== 'client_secret') client[c] = p.client[c]; }
    pending.client = client;
    pending.secretRequired = true;
  }
  try {
    sessionStorage.setItem('mcp_oauth_pending', JSON.stringify({
      pending: pending, clientId: auth.clientId, scope: auth.scope, preIssuer: auth.preIssuer, trace: auth.trace
    }));
    return true;
  } catch(e) { return false; }
}
function takePendingRedirect() {
  var saved = null;
  try {
    saved = JSON.parse(sessionStorage.getItem('mcp_oauth_pending') || 'null');
    sessionStorage.removeItem('mcp_oauth_pending');
  } catch(e) {}
  return saved;
}
function isRedirectCallback() {
  try {
    var saved = JSON.parse(sessionStorage.getItem('mcp_oauth_pending') || 'null');
    return !!(saved && saved.pending && saved.pending.state === parseQuery(location.search).state);
  } catch(e) { return false; }
}
function resumeRedirectSignIn() {
  var search = location.search;
  try { history.replaceState(null, '', '/'); } catch(e) {}   // keep the code out of history
  var saved = takePendingRedirect();
  if (!saved) return;
  var p = saved.pending;
  auth.mode = 'oauth'; auth.clientId = saved.clientId || ''; auth.scope = saved.scope || '';
  auth.preIssuer = saved.preIssuer || null; auth.trace = saved.trace || [];
  if (p.client && p.client.how === 'dynamic registration') auth.registrations[p.issuer] = p.client;
  auth.pending = p; auth.busy = true;
  openAuthModal();
  if (p.secretRequired) return askForSecretAgain();
  handleAuthResponse(parseQuery(search));
}

/* The secret was not kept across the redirect, so the code cannot be exchanged here */
function askForSecretAgain() {
  auth.pending = null; auth.busy = false; auth.clientSecret = '';
  traceStep('Token request', 'fail', 'The client secret is not kept across the redirect, so the code was not exchanged. ' +
    'Enter the client secret again and sign in, or allow pop-ups so sign-in stays in this page.');
  renderAuthModal();
  showToast('Enter the client secret again to finish signing in', 'err');
}

/* The OAuth redirect lands on this same page in the pop-up: hand the result back and close */
function finishOAuthPopup() {
  var search = location.search, msg;
  try { history.replaceState(null, '', location.pathname); } catch(e) {}   // keep the code out of history
  if (typeof BroadcastChannel === 'function') {
    var bc = new BroadcastChannel('mcp-tester-oauth');
    bc.postMessage({ type: 'mcp-tester-oauth', search: search });
    bc.close();
    msg = 'Sign-in finished. You can close this window.';
    setTimeout(function() { window.close(); }, 100);
  } else if (window.opener && !window.opener.closed) {
    window.opener.postMessage({ type: 'mcp-tester-oauth', search: search }, location.origin);
    msg = 'Sign-in finished. You can close this window.';
    setTimeout(function() { window.close(); }, 100);
  } else {
    msg = 'Sign-in finished, but the MCP Tester window that started it has gone. Start again from there.';
  }
  document.body.innerHTML = '<div class="empty-state" style="padding:40px 20px">' + esc(msg) + '</div>';
}
