var AUTH_HEADER_BUILDERS = {
  bearer: function(h) { if (auth.bearer) h['Authorization'] = 'Bearer ' + auth.bearer; },
  apikey: function(h) { if (auth.apiKeyName && auth.apiKeyValue) h[auth.apiKeyName] = auth.apiKeyValue; },
  oauth: function(h) { if (auth.token) h['Authorization'] = oauthBearerHeader(); },
  client_credentials: function(h) { if (auth.token) h['Authorization'] = oauthBearerHeader(); }
};

/* ── Credentials on requests ── */
function authHeaders() {
  var h = {};
  if (!auth.boundTo || auth.boundTo !== canonicalResource(state.serverUrl)) return h;
  var build = AUTH_HEADER_BUILDERS[auth.mode];
  if (build) build(h);
  return h;
}

function noteAuthChallenge(status, header) {
  var parsed = parseWwwAuthenticate(header) || { scheme: null, params: {} };
  auth.challenge = { status: status, header: header || null, scheme: parsed.scheme, params: parsed.params,
                     server: canonicalResource(state.serverUrl), at: Date.now() };
  if (status === 403 && parsed.params.error === 'insufficient_scope') recordStepUpScope(parsed.params.scope);
  renderAuthBadge();
}

/* ── HTTP via the proxy, logged and redacted ── */
function oauthHttp(step, url, opts) {
  opts = opts || {};
  var method = opts.method || 'GET';
  addLog('req', 'oauth \u00b7 ' + step, { body: redact(opts.logBody || { url: url, method: method }) }, null, null, null);
  return proxyFetch(url, { method: method, headers: opts.headers || { 'Accept': 'application/json' }, body: opts.body || null, purpose: 'oauth' })
    .then(function(res) {
      var json = null;
      try { json = JSON.parse(res.bodyText); } catch(e) {}
      var ok = res.ok && !(res.diag && res.diag.ok === false);
      addLog(ok ? 'res' : 'err', 'oauth \u00b7 ' + step,
             { body: redact(json !== null ? json : (res.proxyError ? { proxyError: res.proxyError } : { raw: res.bodyText })) },
             res.status || null, res.headers, res);
      return { ok: ok, status: res.status, json: json, headers: res.headers, diag: res.diag, proxyError: res.proxyError };
    }, function(e) {
      addLog('err', 'oauth \u00b7 ' + step, { body: { error: e.message } }, null, null, null);
      return { ok: false, status: null, json: null, headers: {}, diag: null, proxyError: e.message };
    });
}

function httpProblem(r) {
  if (r.proxyError) return 'Proxy: ' + r.proxyError;
  if (r.diag && r.diag.ok === false) return r.diag.errorDetail || 'transport failure';
  var j = r.json || {};
  return 'HTTP ' + r.status + (j.error ? ': ' + j.error + (j.error_description ? ' (' + j.error_description + ')' : '') : '');
}

function traceStep(name, outcome, detail, extra) {
  extra = extra || {};
  auth.trace.push({ name: name, outcome: outcome, detail: detail || '', url: extra.url || null, status: extra.status || null });
  renderAuthTrace();
}

/* GET each URL in turn until one returns a JSON document that passes check() */
function firstUsableDoc(step, urls, check) {
  var i = 0;
  function next() {
    if (i >= urls.length) return Promise.reject(new Error(step + ': no usable document found'));
    var url = urls[i++];
    return oauthHttp(step, url).then(function(r) {
      var problem = !r.ok ? httpProblem(r) : (r.json === null || typeof r.json !== 'object') ? 'Response is not a JSON object' : check(r.json, url);
      if (problem) { traceStep(step, 'fail', problem, { url: url, status: r.status }); return next(); }
      traceStep(step, 'ok', 'Found', { url: url, status: r.status });
      return { url: url, doc: r.json };
    });
  }
  return next();
}

/* ── Discovery ── */
/* The last challenge, if it came from this server: another server's hints must not steer discovery */
function challengeFor(serverUrl) {
  var ch = auth.challenge;
  return ch && ch.server === canonicalResource(serverUrl) ? ch : null;
}

function discoverAuth(serverUrl) {
  var ch = challengeFor(serverUrl), urls = [];
  if (ch && ch.params.resource_metadata) {
    traceStep('Challenge', 'ok', 'HTTP ' + ch.status + ' ' + (ch.header || ''));
    urls.push(ch.params.resource_metadata);
  } else if (ch) {
    traceStep('Challenge', 'warn', 'HTTP ' + ch.status + (ch.header ? ' ' + ch.header : ' with no WWW-Authenticate') + '. No resource_metadata, so trying the well-known URLs');
  } else {
    traceStep('Challenge', 'info', 'No 401 seen yet; trying the well-known URLs');
  }
  var wk = wellKnownPrmUrls(serverUrl);
  for (var i = 0; i < wk.length; i++) if (urls.indexOf(wk[i]) === -1) urls.push(wk[i]);

  return firstUsableDoc('Protected resource metadata', urls, function(doc) {
    if (!Array.isArray(doc.authorization_servers) || !doc.authorization_servers.length) return 'No authorization_servers listed';
    return null;
  }).then(function(prm) {
    var resource = canonicalResource(serverUrl), origin = new URL(serverUrl).origin;
    if (prm.doc.resource && prm.doc.resource !== resource && prm.doc.resource !== origin) {
      traceStep('Resource check', 'warn', 'Metadata says resource "' + prm.doc.resource + '" but the server URL is "' + resource +
                '". RFC 9728 says clients must not use metadata for a different resource; continuing so you can test further.');
    }
    var issuer = prm.doc.authorization_servers[0];
    if (prm.doc.authorization_servers.length > 1) traceStep('Authorization server', 'info', 'Several listed; using the first: ' + issuer);
    return firstUsableDoc('Authorization server metadata', asMetadataUrls(issuer), function(doc) {
      return issuerProblem(doc, issuer) || (doc.token_endpoint ? null : 'No token_endpoint');
    }).then(function(as) {
      if (as.doc.issuer !== issuer) {
        traceStep('Issuer check (RFC 8414)', 'warn', 'issuer "' + as.doc.issuer + '" is not "' + issuer + '". Continuing only because ' +
                  '\u201cContinue past an issuer mismatch\u201d is on: a compliant client must stop here, so fix the server.');
      }
      var scope = auth.scope || (ch && ch.params.scope) || (prm.doc.scopes_supported || []).join(' ');
      return { prm: prm.doc, as: as.doc, resource: prm.doc.resource || resource, scope: scope };
    });
  });
}

/* RFC 8414 \u00a73.3: metadata whose issuer differs must not be used, unless the testing switch is on */
function issuerProblem(doc, issuer) {
  if (doc.issuer === issuer || (auth.allowIssuerMismatch && typeof doc.issuer === 'string' && doc.issuer)) return null;
  return 'issuer "' + doc.issuer + '" is not "' + issuer + '", so this document must not be used (RFC 8414 \u00a73.3)' +
         (auth.allowIssuerMismatch ? '' : '. To test further anyway, turn on \u201cContinue past an issuer mismatch\u201d.');
}

/* Priority per spec: pre-registered → CIMD → DCR (deprecated) → ask the user */
function usePreRegisteredClient(issuer) {
  if (auth.preIssuer && auth.preIssuer !== issuer) {
    traceStep('Client registration', 'fail', 'The client ID was set up with ' + auth.preIssuer + ', but this server now uses ' + issuer + '. Enter the client ID for the new authorization server.');
    return Promise.reject(new Error('client ID belongs to a different authorization server'));
  }
  auth.preIssuer = issuer;
  traceStep('Client registration', 'ok', 'Using the pre-registered client ID ' + auth.clientId);
  return Promise.resolve({ client_id: auth.clientId, client_secret: auth.clientSecret || null, how: 'pre-registered' });
}

function registerDynamicClient(as, why) {
  traceStep('Client registration', 'info', 'Falling back to dynamic client registration (deprecated in 2026-07-28), because ' + why);
  var body = {
    client_name: 'MCP Tester', redirect_uris: [redirectUri()],
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: isLoopbackHost(location.hostname) ? 'native' : 'web'
  };
  return oauthHttp('Dynamic client registration', as.registration_endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(body), logBody: body
  }).then(function(r) {
    if (!r.ok || !r.json || !r.json.client_id) {
      traceStep('Dynamic client registration', 'fail', r.ok ? 'No client_id in the response' : httpProblem(r), { url: as.registration_endpoint, status: r.status });
      throw new Error('registration failed');
    }
    var reg = { client_id: r.json.client_id, client_secret: r.json.client_secret || null, how: 'dynamic registration' };
    auth.registrations[as.issuer] = reg;
    traceStep('Dynamic client registration', 'ok', 'client_id ' + reg.client_id + ' (' + body.application_type + ')', { url: as.registration_endpoint, status: r.status });
    return reg;
  });
}

function registerClient(as) {
  var issuer = as.issuer;
  if (auth.clientId) return usePreRegisteredClient(issuer);
  var cimdUsable = location.protocol === 'https:' && !isLoopbackHost(location.hostname);
  if (as.client_id_metadata_document_supported === true && cimdUsable) {
    var reg = { client_id: location.origin + '/oauth/client-metadata.json', client_secret: null, how: 'client ID metadata document' };
    traceStep('Client registration', 'ok', 'Client ID metadata document: ' + reg.client_id);
    return Promise.resolve(reg);
  }
  if (auth.registrations[issuer]) {
    traceStep('Client registration', 'ok', 'Reusing ' + auth.registrations[issuer].client_id + ' registered earlier with ' + issuer);
    return Promise.resolve(auth.registrations[issuer]);
  }
  var why = as.client_id_metadata_document_supported !== true ? 'the server does not advertise client ID metadata documents'
          : 'metadata documents need a public HTTPS origin, and this tester runs on ' + location.origin;
  if (!as.registration_endpoint) {
    traceStep('Client registration', 'fail', 'No way to register: ' + why + ', and there is no registration_endpoint. Enter a pre-registered client ID.');
    return Promise.reject(new Error('enter a pre-registered client ID'));
  }
  return registerDynamicClient(as, why);
}

function tokenRequest(step, endpoint, params, client, authMethods) {
  var headers = { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' };
  var methods = authMethods || ['client_secret_basic'];
  if (client.client_secret && methods.indexOf('client_secret_basic') !== -1) {
    headers['Authorization'] = 'Basic ' + btoa(encodeURIComponent(client.client_id) + ':' + encodeURIComponent(client.client_secret));
  } else {
    params.client_id = client.client_id;
    if (client.client_secret) params.client_secret = client.client_secret;
  }
  return oauthHttp(step, endpoint, { method: 'POST', headers: headers, body: formEncode(params), logBody: params });
}

function tokenRecord(t, extra) {
  return {
    access_token: t.access_token,
    token_type: t.token_type || 'Bearer',
    expires_at: t.expires_in ? Date.now() + t.expires_in * 1000 : null,
    refresh_token: t.refresh_token || null,
    scope: t.scope || extra.scope || null,
    issuer: extra.issuer || null,
    renew: extra.renew
  };
}

function acceptToken(step, r, endpoint, extra) {
  if (!r.ok || !r.json || !r.json.access_token) {
    traceStep(step, 'fail', r.ok ? 'No access_token in the response' : httpProblem(r), { url: endpoint, status: r.status });
    throw new Error('token request failed');
  }
  var t = r.json;
  if (t.token_type && String(t.token_type).toLowerCase() !== 'bearer') {
    traceStep(step, 'warn', 'token_type is "' + t.token_type + '", not Bearer');
  }
  auth.token = tokenRecord(t, extra);
  auth.boundTo = extra.boundTo;
  traceStep(step, 'ok', 'Access token received' + (t.expires_in ? ', expires in ' + t.expires_in + 's' : '') +
            (t.refresh_token ? ', with a refresh token' : ''), { url: endpoint, status: r.status });
}

