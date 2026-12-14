/**
 * Coverage batch 2 (#109): compliance, compliance-view, auth-ui, auth-refresh.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');

function loadClient(overrides = {}) {
  const elements = new Map();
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
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null, AbortController },
    AbortController,
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {},
    crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, setTimeout: (fn) => { fn(); return 0; }, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: () => Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ summary: { era: 'modern', graded: true }, report: { verdict: 'pass', claimedVersion: '2026-07-28', version: '2026-07-28', bestEffort: false, counts: { pass: 1, warn: 0, fail: 0, error: 0, skipped: 1, 'not-applicable': 0 }, results: [{ id: 'R1', title: 'OK', status: 'pass', specRef: 'https://example.com', message: 'good', evidence: { ok: true } }, { id: 'R2', title: 'Skip', status: 'skipped', specRef: 'https://example.com' }] }, markdown: '# Report' }) }),
    btoa: globalThis.btoa, URL: Object.assign(function (u) { return new URL(u); }, { createObjectURL: () => 'blob:1', revokeObjectURL() {} }),
  }, overrides);
  ctx.globalThis = ctx;
  ctx.URL.createObjectURL = () => 'blob:1';
  ctx.URL.revokeObjectURL = () => {};
  vm.createContext(ctx);
  for (const f of jsOrder()) {
    const filename = join(UI_JS_DIR, f);
    new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(ctx);
  }
  return ctx;
}

describe('compliance.js & compliance-view.js', () => {
  test('full compliance lifecycle: start, finish, fail, cancel, toggle, copy, download', async () => {
    const c = loadClient();
    c.state.activeTab = 'compliance';
    c.document.body.removeChild = () => {};
    c.startComplianceCheck(); // empty URL toast
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.state.serverUrl = 'https://mcp.example/mcp';
    c.state.headers = { 'X-Key': 'v' };
    assert.equal(c.complianceRequestHeaders('https://mcp.example/mcp')['X-Key'], 'v');
    c.startComplianceCheck();
    c.cancelCompliance();
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(c.state.compliance.result);
    c.toggleComplianceQuiet();
    const html = c.renderCompliance();
    assert.match(html, /Pass/);
    assert.match(html, /Evidence/);
    c.copyComplianceMarkdown();
    c.downloadComplianceJson();
    c.finishCompliance('https://mcp.example/mcp', { status: 403, json: { error: 'denied', hint: 'check' } });
    assert.match(c.state.compliance.error, /denied check/);
    c.failCompliance({ name: 'AbortError' });
    assert.equal(c.state.compliance.error, 'Check cancelled');
    c.failCompliance(new Error('boom'));
    assert.match(c.state.compliance.error, /boom/);
  });

  test('compliance-view caveat and verdict variants', () => {
    const c = loadClient();
    assert.match(c.renderCompliance(), /Probes the server/);
    assert.equal(c.complianceCaveatText({ era: 'modern' }), null);
    assert.match(c.complianceCaveatText({ era: null, authGraded: true }), /Only authorization/);
    assert.match(c.complianceCaveatText({ era: null, authGraded: false, handshakeError: 'timeout' }), /timeout/);
    assert.equal(c.complianceVerdictText({ summary: { graded: false } }), 'Not graded');
    c.state.compliance.running = true;
    c.state.compliance.target = 'https://x.example';
    assert.match(c.renderCompliance(), /Checking/);
  });
});

describe('auth-ui.js', () => {
  test('forgetCredentials, readAuthForm, applyAuth, hideAuthModal, onAuthModeChange, render modes', () => {
    const c = loadClient();
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.document.getElementById('authMode').value = 'bearer';
    c.document.getElementById('authBearer').value = 'tok';
    c.document.getElementById('authIssuerMismatch').checked = true;
    c.applyAuth();
    assert.equal(c.auth.mode, 'bearer');
    assert.equal(c.auth.bearer, 'tok');
    assert.equal(c.auth.boundTo, 'https://mcp.example/mcp');
    c.auth.mode = 'apikey';
    c.openAuthModal(false);
    assert.match(c.renderModeFields(null), /authKeyName/);
    c.auth.mode = 'client_credentials';
    c.auth.ccStyle = 'custom';
    assert.match(c.renderModeFields(null), /authCcIdField/);
    c.auth.mode = 'oauth';
    assert.match(c.renderModeFields({ status: 401, header: 'Bearer', params: {} }), /Sign in/);
    c.auth.boundTo = 'https://other.example/mcp';
    c.renderAuthModal();
    c.onAuthModeChange();
    c.hideAuthModal();
    c.forgetCredentials();
    assert.equal(c.auth.bearer, '');
    c.document.getElementById('urlInput').value = '';
    c.auth.mode = 'bearer';
    c.applyAuth();
  });
});

describe('auth-refresh.js', () => {
  test('token helpers, renewalNote, customCredentialSettings, copyDefined', () => {
    const c = loadClient();
    c.state.serverUrl = 'https://mcp.example/mcp';
    c.auth.mode = 'oauth';
    c.auth.boundTo = 'https://mcp.example/mcp';
    c.auth.token = { access_token: 'a', refresh_token: 'r', expires_at: Date.now() + 1000, renew: { grant: 'refresh_token', endpoint: 'https://as/t', client: { client_id: 'c' } } };
    assert.equal(c.tokenInUse(), true);
    assert.equal(c.tokenRenewable(), true);
    assert.equal(c.tokenExpiring(), true);
    assert.match(c.renewalNote(c.auth.token), /refresh token/);
    assert.match(c.renewalNote({ renew: { grant: 'client_credentials' } }), /client credentials/);
    assert.match(c.renewalNote({ renew: null }), /Not renewed/);
    assert.equal(c.customCredentialSettings().style, 'standard');
    c.auth.ccStyle = 'custom';
    c.auth.ccIdField = 'id';
    c.auth.ccSecretField = 'id';
    assert.equal(c.customCredentialSettings(), null);
    c.auth.ccSecretField = 'sec';
    c.auth.ccBodyFormat = 'json';
    assert.equal(c.customCredentialSettings().bodyFormat, 'json');
    assert.deepEqual(Object.keys(c.copyDefined({ a: 1, b: '', c: null, d: undefined })), ['a']);
  });

  test('ensureFreshToken, renewToken success/failure, retryAfterRenewal, customCredentialsRequest', async () => {
    const c = loadClient({
      fetch: () => Promise.resolve({
        status: 200, ok: true,
        json: () => Promise.resolve({ status: 200, headers: {}, body: JSON.stringify({ access_token: 'new-tok', expires_in: 3600 }), diag: { ok: true } }),
      }),
    });
    c.state.serverUrl = 'https://mcp.example/mcp';
    c.auth.mode = 'client_credentials';
    c.auth.boundTo = 'https://mcp.example/mcp';
    c.auth.token = {
      access_token: 'old', expires_at: Date.now() + 1000, scope: 's1', issuer: 'https://as',
      renew: { grant: 'client_credentials', endpoint: 'https://as/t', client: { client_id: 'id', client_secret: 'sec' }, cc: { style: 'custom', idField: 'profileID', secretField: 'secret', bodyFormat: 'json', standardParams: true } },
    };
    await c.ensureFreshToken();
    assert.equal(c.auth.token.access_token, 'new-tok');
    await c.retryAfterRenewal({ status: 401, headers: {}, body: '{}', get: () => '' }, { method: 'tools/list' }, 'tools/list', c.state.generation);
    assert.equal((await c.retryAfterRenewal({ status: 200 }, {}, 'tools/list', c.state.generation)).status, 200);
    c.auth.token.renew = { grant: 'refresh_token', endpoint: 'https://as/t', client: { client_id: 'id' }, resource: 'https://mcp.example/mcp' };
    c.auth.token.refresh_token = 'rt-1';
    await c.renewToken('expiring');
    assert.equal(c.auth.token.refresh_token, 'rt-1');
    c.fetch = () => Promise.reject(new Error('offline'));
    await assert.rejects(() => c.renewToken('expiring'));
    assert.equal(c.auth.token.renew, null);
  });
});
