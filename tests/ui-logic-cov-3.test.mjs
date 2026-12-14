/**
 * Coverage batch 3 (#109): auth-flows.js and auth-view.js end-to-end with mocked fetch/popup.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');

function proxyResp(status, body, headers = {}) {
  return Promise.resolve({
    status: 200, ok: true,
    json: () => Promise.resolve({
      status, headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
      diag: { ok: status >= 200 && status < 400, errorDetail: status === 0 ? 'net down' : null },
    }),
  });
}

function loadClient(fetchFn, overrides = {}) {
  const elements = new Map();
  const ss = new Map();
  const makeEl = (id) => ({
    id, value: '', checked: false, textContent: '', innerHTML: '', hidden: false, style: {}, title: '',
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, click() {}, select() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  const ctx = Object.assign({
    document: { getElementById: getEl, querySelectorAll: () => [], createElement: () => makeEl(''), addEventListener() {}, execCommand() { return true; }, body: makeEl('body'), documentElement: makeEl('html') },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: (k) => ss.has(k) ? ss.get(k) : null, setItem: (k, v) => ss.set(k, v), removeItem: (k) => ss.delete(k) },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null, open: () => null, close() {}, AbortController, crypto: globalThis.crypto },
    location: { pathname: '/', search: '', href: 'http://127.0.0.1:8787/', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {}, AbortController, crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: fetchFn || (() => proxyResp(404, 'not found')),
    btoa: globalThis.btoa, URL,
  }, overrides);
  ctx.globalThis = ctx;
  ctx._ss = ss;
  vm.createContext(ctx);
  for (const f of jsOrder()) {
    const filename = join(UI_JS_DIR, f);
    new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(ctx);
  }
  return ctx;
}

const flush = () => new Promise((r) => setTimeout(r, 30));

function mockOAuthServer(url, init, extraAs = {}) {
  const req = JSON.parse(init.body);
  if (req.url.includes('oauth-protected-resource')) {
    return proxyResp(200, {
      resource: 'https://other.example/mcp',
      authorization_servers: ['https://as.example', 'https://as2.example'],
      scopes_supported: ['read'],
    });
  }
  if (req.url.includes('oauth-authorization-server') || req.url.includes('openid-configuration')) {
    return proxyResp(200, Object.assign({
      issuer: 'https://as.example',
      authorization_endpoint: 'https://as.example/auth',
      token_endpoint: 'https://as.example/token',
      code_challenge_methods_supported: ['S256'],
      authorization_response_iss_parameter_supported: true,
    }, extraAs));
  }
  if (req.url.endsWith('/register')) return proxyResp(200, { client_id: 'dyn-1', client_secret: 'sec-1' });
  if (req.url.endsWith('/token')) return proxyResp(200, { access_token: 'tok-1', token_type: 'MAC', expires_in: 3600, refresh_token: 'rt-1' });
  return proxyResp(404, 'nope');
}

describe('auth-flows.js', () => {
  test('discoverAuth covers challenge, resource warning, multi-AS, and issuer check', async () => {
    const c = loadClient((u, i) => mockOAuthServer(u, i));
    c.state.serverUrl = 'https://mcp.example/mcp';
    c.auth.challenge = { status: 401, header: 'Bearer resource_metadata="https://mcp.example/.well-known/oauth-protected-resource"', params: { resource_metadata: 'https://mcp.example/.well-known/oauth-protected-resource' }, server: 'https://mcp.example/mcp', at: Date.now() };
    const d = await c.discoverAuth('https://mcp.example/mcp');
    assert.equal(d.as.issuer, 'https://as.example');
    assert.equal(d.scope, 'read');
    c.auth.challenge = { status: 401, header: 'Bearer', params: {}, server: 'https://mcp.example/mcp', at: Date.now() };
    await c.discoverAuth('https://mcp.example/mcp');
    c.auth.challenge = null;
    await c.discoverAuth('https://mcp.example/mcp');
    assert.equal(c.issuerProblem({ issuer: 'https://bad' }, 'https://as.example') !== null, true);
    c.auth.allowIssuerMismatch = true;
    assert.equal(c.issuerProblem({ issuer: 'https://bad' }, 'https://as.example'), null);
  });

  test('registerClient covers pre-registered, mismatch, CIMD, DCR, cached DCR, and missing endpoint', async () => {
    const c = loadClient((u, i) => mockOAuthServer(u, i));
    c.auth.clientId = 'pre-1';
    assert.equal((await c.registerClient({ issuer: 'https://as.example' })).how, 'pre-registered');
    await assert.rejects(() => c.registerClient({ issuer: 'https://other.example' }), /different authorization server/);
    c.auth.clientId = '';
    c.location = { pathname: '/', search: '', origin: 'https://tester.example', protocol: 'https:', hostname: 'tester.example' };
    assert.equal((await c.registerClient({ issuer: 'https://as.example', client_id_metadata_document_supported: true })).how, 'client ID metadata document');
    await assert.rejects(() => c.registerClient({ issuer: 'https://as.example' }), /pre-registered/);
    const dcr = await c.registerClient({ issuer: 'https://as.example', registration_endpoint: 'https://as.example/register' });
    assert.equal(dcr.client_id, 'dyn-1');
    assert.equal((await c.registerClient({ issuer: 'https://as.example', registration_endpoint: 'https://as.example/register' })).client_id, 'dyn-1');
  });

  test('registerDynamicClient fails when response lacks client_id; acceptToken warns on non-Bearer', async () => {
    const c = loadClient(() => proxyResp(200, {}));
    await assert.rejects(() => c.registerDynamicClient({ issuer: 'https://a', registration_endpoint: 'https://a/reg' }, 'why'), /registration failed/);
    c.acceptToken('step', { ok: true, status: 200, json: { access_token: 't', token_type: 'DPoP', expires_in: 60, refresh_token: 'r' } }, 'https://a/t', { issuer: 'https://a', boundTo: 'https://m' });
    assert.equal(c.auth.token.access_token, 't');
    assert.throws(() => c.acceptToken('step', { ok: false, status: 500, body: 'err' }, 'https://a/t', {}), /token request failed/);
  });
});

test('auth-view startSignIn popup flow, redirect fallback, and PKCE/endpoint errors', async () => {
    const popup = { document: { title: '', body: { textContent: '' } }, location: { href: '' }, opener: {}, close() { this.closed = true; } };
    const c = loadClient((u, i) => mockOAuthServer(u, i, { registration_endpoint: 'https://as.example/register' }), {
      window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null, open: () => popup, close() {}, AbortController, crypto: globalThis.crypto },
    });
    c.startSignIn(); // empty URL
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.startSignIn();
    await flush();
    assert.match(popup.location.href, /code_challenge_method=S256/);
    c.onAuthMessage({ origin: 'http://evil', data: { type: 'mcp-tester-oauth' } });
    c.onAuthMessage({ origin: c.location.origin, source: popup, data: { type: 'mcp-tester-oauth', search: '?state=bad' } });
    assert.equal(c.auth.busy, false);

    // redirect fallback
    const c2 = loadClient((u, i) => mockOAuthServer(u, i, { registration_endpoint: 'https://as.example/register' }));
    c2.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c2.startSignIn();
    await flush();
    assert.match(c2.location.href, /code_challenge_method=S256/);

    // missing PKCE / unsafe endpoint
    const c3 = loadClient((u, i) => mockOAuthServer(u, i, { code_challenge_methods_supported: ['plain'] }));
    c3.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c3.startSignIn();
    await flush();
    assert.equal(c3.auth.busy, false);

    const c4 = loadClient((u, i) => mockOAuthServer(u, i, { authorization_endpoint: 'javascript:alert(1)' }));
    c4.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c4.startSignIn();
    await flush();
    assert.equal(c4.auth.busy, false);
  });

  test('handleAuthResponse iss/error/code/success, getClientCredentialsToken, discoverOnly, finishOAuthPopup', async () => {
    const c = loadClient((u, i) => mockOAuthServer(u, i));
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    const basePending = { state: 's1', verifier: 'v1', issuer: 'https://as.example', issSupported: true, tokenEndpoint: 'https://as.example/token', client: { client_id: 'c1', client_secret: 'sec' }, resource: 'https://mcp.example/mcp', boundTo: 'https://mcp.example/mcp' };
    c.auth.pending = { ...basePending };
    c.handleAuthResponse({ state: 's1', iss: 'https://wrong.example', code: 'abc' });
    c.auth.pending = { ...basePending };
    c.handleAuthResponse({ state: 's1', iss: 'https://as.example', error: 'access_denied', error_description: 'no' });
    c.auth.pending = { ...basePending };
    c.handleAuthResponse({ state: 's1', iss: 'https://as.example' });
    c.auth.pending = { ...basePending };
    c.handleAuthResponse({ state: 's1', iss: 'https://as.example', code: 'abc' });
    await flush();
    assert.equal(c.auth.token.access_token, 'tok-1');

    // client credentials
    c.getClientCredentialsToken(); // empty clientId/secret
    c.document.getElementById('authClientId').value = 'id';
    c.document.getElementById('authClientSecret').value = 'sec';
    c.document.getElementById('authTokenEndpoint').value = 'https://as.example/token';
    c.getClientCredentialsToken();
    await flush();
    assert.equal(c.auth.token.access_token, 'tok-1');

    // discoverOnly
    c.discoverOnly();
    await flush();
    assert.equal(c.auth.busy, false);

    // finishOAuthPopup
    c.window.opener = { closed: false, postMessage() {} };
    c.finishOAuthPopup();
    c.window.opener = null;
    c.finishOAuthPopup();
  });
