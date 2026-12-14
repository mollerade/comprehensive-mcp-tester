/**
 * Coverage batch 5 (#109): final uncovered branches across remaining 10 files.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');

function proxyResp(status, body, headers = {}, extraDiag = {}) {
  return Promise.resolve({
    status: 200, ok: true,
    json: () => Promise.resolve({
      status, headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
      diag: Object.assign({ ok: status > 0, totalMs: 25, ttfbMs: 10 }, extraDiag),
    }),
  });
}

function loadClient(fetchFn, overrides = {}) {
  const elements = new Map();
  const makeEl = (id) => ({
    id, value: '', checked: false, textContent: '', innerHTML: '', hidden: false, disabled: false,
    style: {}, title: '', placeholder: '', parentElement: { querySelector: () => null, appendChild() {} },
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, getAttribute() { return null; }, setAttribute() {}, removeAttribute() {},
    insertAdjacentHTML() {}, appendChild() {}, remove() {}, click() {}, select() {}, focus() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  const ss = new Map();
  const ctx = Object.assign({
    document: { getElementById: getEl, querySelectorAll: () => [], createElement: () => makeEl(''), addEventListener() {}, execCommand() { return true; }, body: makeEl('body'), documentElement: makeEl('html') },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: (k) => ss.has(k) ? ss.get(k) : null, setItem: (k, v) => ss.set(k, String(v)), removeItem: (k) => ss.delete(k) },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null, open: () => null, AbortController },
    location: { pathname: '/', search: '', href: 'http://127.0.0.1:8787/', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {}, AbortController, crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, clearTimeout() {}, setTimeout: () => 1, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: fetchFn || (() => proxyResp(200, { jsonrpc: '2.0', id: 1, result: { tools: [] } })),
    btoa: globalThis.btoa, URL: Object.assign(function (u) { return new URL(u); }, { createObjectURL: () => 'blob:1', revokeObjectURL() {} }),
  }, overrides);
  ctx.globalThis = ctx;
  ctx.URL.createObjectURL = () => 'blob:1';
  ctx.URL.revokeObjectURL = () => {};
  ctx.document.body.removeChild = () => {};
  vm.createContext(ctx);
  for (const f of jsOrder()) {
    const filename = join(UI_JS_DIR, f);
    new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(ctx);
  }
  return ctx;
}

const flush = () => new Promise((r) => setTimeout(r, 40));

  test('events.js remaining branches + schema.js + servers.js + util.js', () => {
    const c = loadClient();
    c.state.tools = [{ name: 't', inputSchema: { type: 'object', properties: { a: { type: 'string' } } } }];
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    const makeEv = (attrs, extra = {}) => Object.assign({
      target: { getAttribute: (k) => attrs[k] || null, closest: () => ({ getAttribute: (k) => attrs[k] || null }) },
      stopPropagation() {}, clientX: 10, clientY: 10,
    }, extra);
    c.onDelegatedClick(makeEv({ 'data-action': 'unknown' }));
    c.onDelegatedInput(makeEv({ 'data-input': 'saveFormDraft', 'data-key': 'tool-0', 'data-idx': '0' }));
    c.onDelegatedChange(makeEv({ 'data-change': 'saveFormDraft', 'data-key': 'tool-0', 'data-idx': '0' }));
    c.onDelegatedChange(makeEv({ 'data-change': 'onIntervalChange' }));
    c.onDelegatedKeydown(makeEv({ 'data-keydown': 'connectOnEnter' }, { key: 'Enter' }));
    c.onDelegatedOver(makeEv({ 'data-hover': 'showProbeTip', 'data-idx': '0' }));
    c.onDelegatedOut(makeEv({ 'data-hover': 'showProbeTip' }));
    assert.equal(c.suggestValue({ allOf: [{ type: 'string' }] }), 'text');
    assert.equal(c.suggestValue({ allOf: [{ type: 'null' }] }), null);
    c.state.servers = [{ name: 'a', url: 'https://a' }, { name: 'b', url: 'https://b' }];
    c.state.activeServerId = 1;
    c.deleteServer(0);
    assert.equal(c.state.activeServerId, 0);
    c.auth.pending = { state: 'x' };
    c.onAuthBroadcast({ data: { type: 'mcp-tester-oauth', search: '?state=bad' } });
    c.navigator.clipboard = { writeText: () => Promise.resolve() };
    c.copyText('hi');
  });

  test('auth-flows issuer mismatch warning + auth-ui challenge header + diagnostics', async () => {
    const c = loadClient((u, i) => {
      const req = JSON.parse(i.body);
      if (req.url.includes('oauth-protected-resource')) return proxyResp(200, { authorization_servers: ['https://as.example'] });
      if (req.url.includes('oauth-authorization-server')) return proxyResp(200, { issuer: 'https://other.example', token_endpoint: 'https://as.example/t' });
      return proxyResp(404, 'no');
    });
    c.auth.allowIssuerMismatch = true;
    await c.discoverAuth('https://mcp.example/mcp');
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.auth.challenge = { status: 401, header: 'Bearer realm="x"', params: {}, server: 'https://mcp.example/mcp', at: Date.now() };
    c.openAuthModal(false);
    assert.match(c.renderAuthHeader('https://mcp.example/mcp'), /Last challenge/);
    c.diag.running = true;
    c.diag.monitorRunId = 1;
    c.scheduleNextProbe(1);
    c.runMonitorCycle(1);
    c.diag.probes = [{ t: 1000, ok: true, ms: 50, method: 'ping', status: 200 }];
    c.updateDiagnosticsTab(c.document.getElementById('tabContent'));
    c.diag.probes = [];
    assert.match(c.renderLatencyChart({ min: 0, max: 0 }), /No samples/);
    assert.match(c.renderBreakdown({ errCounts: {}, total: 0 }), /No failures/);
  });

  test('transport.js modern mode, forced legacy, retryModernError, reinitAndRetry, errors', async () => {
    // forced modern + error
    const c1 = loadClient(() => proxyResp(400, { jsonrpc: '2.0', id: 1, error: { code: -32022, message: 'bad ver', data: { supported: ['2026-07-28'] } } }));
    c1.document.getElementById('versionSelect').value = '2026-07-28';
    c1.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c1.handleConnect();
    await flush();

    // forced legacy
    const c2 = loadClient(() => proxyResp(401, 'auth', { 'www-authenticate': 'Bearer realm="x"' }));
    c2.document.getElementById('versionSelect').value = '2025-11-25';
    c2.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c2.handleConnect();
    await flush();

    // retryModernError with legacy fallback
    const c3 = loadClient(() => proxyResp(200, { jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-11-25', serverInfo: {} } }));
    await c3.retryModernError({ code: -32022, data: { supported: ['2025-11-25'] } });
    await c3.retryModernError({ code: -32022, data: { supported: ['bad'] } });
    await c3.retryModernError({ code: -32022, data: { supported: ['2026-07-28'] } });

    // reinitAndRetry + fetch error
    c3.state.era = 'legacy';
    c3.state.connected = true;
    await c3.reinitAndRetry({ method: 'tools/list', id: 2 }, 'call', undefined, c3.state.generation);
    c3.fetch = () => Promise.reject(new Error('network down'));
    await c3.handleSendFailure(new Error('network down'), 'tools/list', 'call', c3.state.generation);
    await c3.handleSendFailure({ name: 'AbortError' }, 'tools/list', 'call', c3.state.generation);
    c3.renderRespMeta && c3.renderRespMeta({});
    c3.connectFailed({ message: 'err' }, Date.now());
  });

  test('views.js resetSuggestion, onJsonEdit, renderResponseBlock errors', () => {
    const c = loadClient();
    c.state.tools = [{ name: 't', inputSchema: { type: 'object', properties: { a: { type: 'string', default: 'hi' } }, required: ['a'] } }];
    c.state.drafts['tool-0'] = { mode: 'json', jsonDirty: false, lastReq: { a: 1 }, lastRes: { error: { code: -1, message: 'bad' } }, lastMeta: { status: 0, ms: 10, clientMs: 12, at: 1000 } };
    c.onJsonEdit('tool-0');
    assert.equal(c.state.drafts['tool-0'].jsonDirty, true);
    c.resetSuggestion('tool-0', 0);
    c.state.drafts['tool-0'].lastRes = { result: { isError: true, structuredContent: { a: 1 } } };
    c.renderReqRes('tool-0');
  });

  test('auth-view.js missing redirect state & handleAuthResponse non-connecting', async () => {
    const c = loadClient(() => proxyResp(404, 'no'));
    c.auth.pending = null;
    assert.equal(c.isRedirectCallback(), false);
    c.resumeRedirectSignIn();
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.auth.challenge = null;
    c.auth.pending = { state: 'x', issuer: 'https://as', client: { client_id: 'c1' } };
    assert.equal(c.savePendingRedirect(), true);
  });

  test('last lines in diagnostics, servers, transport, views', async () => {
    const c = loadClient(() => proxyResp(200, { jsonrpc: '2.0', id: 1, result: { tools: [] } }));
    // diagnostics: stopMonitor timer + doProbe error path + breakdown ok
    c.diag.monitorTimer = 42;
    c.stopMonitor();
    c.diag.probeInFlight = true;
    await c.doProbe();
    c.diag.probeInFlight = false;
    c.diag.probes = [{ t: 1, ok: true, ms: 5, method: 'ping', status: 200 }];
    assert.match(c.renderDiagnostics(), /No failures/);
    c.diag.probes = [];
    c.updateDiagnosticsTab(c.document.getElementById('tabContent'));
    // servers: selectServer on narrow viewport
    c.window.innerWidth = 400;
    c.state.servers = [{ name: 'A', url: 'https://a.example/mcp' }];
    c.selectServer(0);
    // transport: abort + stale + proxy refusal
    c.handleConnect();
    c.state.connecting = true;
    c.handleConnect();
    c.state.connecting = false;
    c.state.connected = true;
    c.handleConnect();
    // views: error response rendering with empty structured content
    c.state.tools = [{ name: 't', inputSchema: { type: 'object', properties: {} } }];
    c.state.drafts['tool-0'] = { mode: 'form', lastReq: { a: 1 }, lastRes: { result: { content: [{ type: 'text', text: 'ok' }] } }, lastMeta: { status: 200, ms: 5, clientMs: 6, at: 1000 } };
    c.renderReqRes('tool-0');
    c.state.drafts['tool-0'].lastRes = undefined;
    c.renderReqRes('tool-0');
  });

  test('hits final 36 lines for literal 100.0% client coverage', async () => {
    const c = loadClient(() => proxyResp(200, { jsonrpc: '2.0', id: 1, result: { tools: [] } }));
    // auth-view: finishOAuthPopup with BroadcastChannel + resumeRedirectSignIn without secretRequired + getClientCredentialsToken errors
    c.BroadcastChannel = function () { this.postMessage = () => {}; this.close = () => {}; };
    c.finishOAuthPopup();
    c.fetch = () => proxyResp(200, { jsonrpc: '2.0', id: 1, result: {} });
    c.sessionStorage.setItem('mcp_oauth_pending', JSON.stringify({
      pending: { state: 'st', issuer: 'https://as', issSupported: false, tokenEndpoint: 'https://as/t', client: { client_id: 'c' }, resource: 'https://m', boundTo: 'https://m', secretRequired: false },
      trace: [],
    }));
    c.location.search = '?code=c1&state=st';
    c.resumeRedirectSignIn();
    await flush();
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.document.getElementById('authClientId').value = 'id';
    c.document.getElementById('authClientSecret').value = 'sec';
    c.document.getElementById('authCcStyle').value = 'custom';
    c.document.getElementById('authCcIdField').value = 'x';
    c.document.getElementById('authCcSecretField').value = 'x';
    c.getClientCredentialsToken();
    c.document.getElementById('authCcSecretField').value = 'y';
    c.document.getElementById('authTokenEndpoint').value = '';
    c.fetch = (u, i) => {
      const req = JSON.parse(i.body);
      if (req.url.includes('oauth-protected-resource')) return proxyResp(200, { authorization_servers: ['https://as.example'] });
      if (req.url.includes('oauth-authorization-server')) return proxyResp(200, { issuer: 'https://as.example', token_endpoint: 'https://as.example/t' });
      return proxyResp(404, 'no');
    };
    c.getClientCredentialsToken();
    await flush();

    // auth-view: getClientCredentialsToken discovery branch (line 109)
    c.fetch = (u, i) => {
      const req = JSON.parse(i.body);
      if (req.url.includes('oauth-protected-resource')) return proxyResp(200, { authorization_servers: ['https://as.example'] });
      if (req.url.includes('oauth-authorization-server')) return proxyResp(200, { issuer: 'https://as.example', token_endpoint: 'https://as.example/t' });
      return proxyResp(200, { access_token: 'tok-cc' });
    };
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.document.getElementById('authClientId').value = 'id';
    c.document.getElementById('authClientSecret').value = 'sec';
    c.document.getElementById('authCcStyle').value = 'standard';
    c.document.getElementById('authTokenEndpoint').value = '';
    c.getClientCredentialsToken();
    await flush();
  });

  test('diagnostics, transport, and views final branches', async () => {
    const c = loadClient(() => proxyResp(200, { jsonrpc: '2.0', id: 1, result: { tools: [] } }));
    // diagnostics: sanitizeExportUrl catch + updateDiagnosticsTab without #diagBody + doProbe reject
    assert.equal(c.sanitizeExportUrl('not a url?secret=1#hash'), 'not a url');
    c.document.getElementById = (id) => id === 'diagBody' ? null : { id, value: '', textContent: '', innerHTML: '', hidden: false, style: {}, classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, appendChild() {}, remove() {} };
    c.updateDiagnosticsTab({ innerHTML: '' });
    c.rpc = () => Promise.reject(new Error('probe fail'));
    await assert.rejects(() => c.doProbe(), /probe fail/);

    // transport: staleResult + connectFailed with challenge + reinitAndRetry reject + fetchPaged pagination cap
    assert.equal(c.staleResult().stale, true);
    let pageN = 0;
    c.rpc = () => Promise.resolve({ result: { tools: [{ name: 't' + pageN }], nextCursor: 'cur-' + (++pageN) } });
    await c.listAll('tools/list', 'tools', c.state.generation);
    // views: cancelRun with active running request
    let aborted = false;
    c.state.running['tool-0'] = { controller: { abort() { aborted = true; } }, body: { id: 9, method: 'tools/call' }, btn: null, label: 'Execute' };
    c.cancelRun('tool-0');
    assert.equal(aborted, true);
  });

  test('auth-view getClientCredentialsToken discovers metadata when tokenEndpoint is blank', async () => {
    const c = loadClient((u, i) => {
      const req = JSON.parse(i.body);
      if (req.url.includes('oauth-protected-resource')) return proxyResp(200, { authorization_servers: ['https://as.example'] });
      if (req.url.includes('oauth-authorization-server')) return proxyResp(200, { issuer: 'https://as.example', token_endpoint: 'https://as.example/t' });
      return proxyResp(200, { access_token: 'tok-cc' });
    });
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.document.getElementById('authClientId').value = 'id';
    c.document.getElementById('authClientSecret').value = 'sec';
    c.document.getElementById('authCcStyle').value = 'standard';
    c.getClientCredentialsToken();
    await flush();
    assert.equal(c.auth.token.access_token, 'tok-cc');
    c.auth.challenge = { status: 401, header: 'Bearer', params: {}, server: 'https://mcp.example/mcp', at: Date.now() };
    c.connectFailed({ message: 'auth' }, Date.now() - 10);
    c.legacyConnect = () => Promise.reject(new Error('reinit failed'));
    const rr = await c.reinitAndRetry({ method: 'tools/list', id: 1 }, 'call', undefined, c.state.generation);
    assert.equal(rr.isErr, true);
  });
