/* ── Authorization (spec 2026-07-28, basic/authorization) ──
   Manual modes (bearer, API-key header, client credentials) and the full OAuth flow:
   401 challenge → protected resource metadata (RFC 9728) → authorization server
   metadata (RFC 8414 / OIDC discovery) → client registration (pre-registered, then
   CIMD, then deprecated DCR) → auth code + PKCE in a popup → iss check (RFC 9207)
   → token request with a resource indicator (RFC 8707).
   Each step lands in auth.trace and the Log, because discovery is where servers break.
   Credentials stay in memory; tokens and secrets are redacted from the Log. */

/* ── Pure helpers ── */

/* RFC 8707 resource identifier: no fragment, and no trailing slash on a bare origin */
function canonicalResource(url) {
  var u;
  try { u = new URL(url); } catch(e) { return url; }
  return u.protocol + '//' + u.host + (u.pathname === '/' ? '' : u.pathname) + u.search;
}

function isLoopbackHost(h) {
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
}

/* The authorization endpoint drives a top-level browser navigation, so it must be
   https (or http on loopback for local testing). Anything else, such as a javascript:
   URL handed back by a hostile or misconfigured authorization server, is refused
   before we navigate the pop-up or the page. */
function isNavigableAuthUrl(url) {
  var u;
  try { u = new URL(url); } catch (e) { return false; }
  if (u.protocol === 'https:') return true;
  return u.protocol === 'http:' && isLoopbackHost(u.hostname);
}

/* The Bearer challenge's parameters, e.g. resource_metadata, scope, error */
function parseWwwAuthenticate(header) {
  if (!header) return null;
  var m = /(?:^|,)\s*Bearer\b/i.exec(header);
  var scheme = m ? 'Bearer' : String(header).split(/[\s,]/)[0];
  var rest = m ? header.slice(m.index + m[0].length) : '';
  var params = {}, re = /([A-Za-z_][\w-]*)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,]+))/g, p;
  while ((p = re.exec(rest))) {
    var key = p[1].toLowerCase();
    if (!(key in params)) params[key] = p[2] !== undefined ? p[2].replace(/\\(.)/g, '$1') : p[3];
  }
  return { scheme: scheme, params: params };
}

/* RFC 9728 \u00a73.1: path-inserted well-known URL first, then the root */
function wellKnownPrmUrls(serverUrl) {
  var u = new URL(serverUrl), path = u.pathname.replace(/\/$/, ''), list = [];
  if (path) list.push(u.origin + '/.well-known/oauth-protected-resource' + path);
  list.push(u.origin + '/.well-known/oauth-protected-resource');
  return list;
}

/* Spec priority order for RFC 8414 and OpenID Connect discovery */
function asMetadataUrls(issuer) {
  var u = new URL(issuer), o = u.origin, path = u.pathname.replace(/\/$/, '');
  if (path) return [o + '/.well-known/oauth-authorization-server' + path,
                    o + '/.well-known/openid-configuration' + path,
                    o + path + '/.well-known/openid-configuration'];
  return [o + '/.well-known/oauth-authorization-server', o + '/.well-known/openid-configuration'];
}

/* RFC 9207 \u00a72.4 as tabled in the spec; returns a problem string, or null to proceed.
   Plain string comparison: no case folding, port or trailing-slash normalisation. */
function checkIss(iss, expectedIssuer, issSupported) {
  if (iss === undefined || iss === null) {
    return issSupported ? 'The response has no iss, but the server advertises authorization_response_iss_parameter_supported' : null;
  }
  return iss === expectedIssuer ? null : 'iss "' + iss + '" does not match the expected issuer "' + expectedIssuer + '"';
}

function redact(o) {
  if (!o || typeof o !== 'object') return o;
  var out = Array.isArray(o) ? [] : {};
  for (var k in o) {
    if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
    var v = o[k];
    if (REDACT_KEYS.indexOf(k) !== -1 && typeof v === 'string') out[k] = '[redacted, ' + v.length + ' chars]';
    else out[k] = redact(v);
  }
  return out;
}

/* ── Request headers in the Log: credentials are shown as their length, never their value ── */
var SECRET_HEADER_NAMES = ['authorization', 'proxy-authorization', 'cookie', 'x-api-key', 'api-key'];

function isSecretHeader(name) {
  var n = String(name || '').toLowerCase();
  if (SECRET_HEADER_NAMES.indexOf(n) !== -1) return true;
  if (auth.apiKeyName && n === String(auth.apiKeyName).toLowerCase()) return true;
  return /token|secret|password|api[-_]?key/.test(n);
}

function redactHeaderValue(value) {
  var s = String(value == null ? '' : value);
  var scheme = /^(Bearer|Basic|DPoP)\s+/i.exec(s);
  var prefix = scheme ? scheme[0] : '';
  return prefix + '[redacted, ' + (s.length - prefix.length) + ' chars]';
}

function isRedactedHeaderValue(value) {
  return /\[redacted, \d+ chars\]$/.test(String(value == null ? '' : value));
}

function logSafeHeaders(headers) {
  var out = {};
  for (var k in headers) {
    if (Object.prototype.hasOwnProperty.call(headers, k)) out[k] = isSecretHeader(k) ? redactHeaderValue(headers[k]) : headers[k];
  }
  return out;
}

function formEncode(obj) {
  var parts = [];
  for (var k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]));
    }
  }
  return parts.join('&');
}

function parseQuery(search) {   // keeps only the authorization response's parameters (RFC 6749 4.1.2, RFC 9207)
  var out = {}, keep = ['code', 'state', 'iss', 'error', 'error_description', 'error_uri'];
  var pairs = String(search || '').replace(/^\?/, '').split('&');
  for (var i = 0; i < pairs.length; i++) {
    var eq = pairs[i].indexOf('=');
    var k = safeDecodeParam((eq === -1 ? pairs[i] : pairs[i].slice(0, eq)).replace(/\+/g, ' '));
    if (keep.indexOf(k) !== -1) out[k] = safeDecodeParam((eq === -1 ? '' : pairs[i].slice(eq + 1)).replace(/\+/g, ' '));
  }
  return out;
}

function b64url(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randomString(nBytes) {
  var a = new Uint8Array(nBytes);
  crypto.getRandomValues(a);
  return b64url(a);
}
function makePkce() {
  if (!window.crypto || !crypto.subtle) {
    return Promise.reject(new Error('PKCE needs a secure context: open the tester over HTTPS or on localhost'));
  }
  var verifier = randomString(32);
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function(h) {
    return { verifier: verifier, challenge: b64url(new Uint8Array(h)) };
  });
}

function redirectUri() { return location.origin + '/oauth/callback'; }
function currentServerUrl() { return document.getElementById('urlInput').value.trim(); }

