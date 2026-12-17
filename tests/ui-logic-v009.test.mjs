/**
 * v0.0.9 unit tests (#14, #15, #16): log-driven hints, connection flow model,
 * inline SVG renderer, and Mermaid export.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');
const plain = (v) => JSON.parse(JSON.stringify(v));

function loadClient() {
  const elements = new Map();
  const makeEl = (id) => ({
    id, value: '', checked: false, textContent: '', innerHTML: '', hidden: false, style: {}, title: '',
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, getAttribute() { return null; }, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, click() {}, select() {}, scrollIntoView() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  const ctx = {
    document: { getElementById: getEl, querySelectorAll: () => [makeEl('q')], createElement: () => makeEl(''), addEventListener() {}, execCommand() { return true; }, body: makeEl('body'), documentElement: makeEl('html') },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {}, crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, setTimeout: (fn) => { fn(); return 0; }, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: () => new Promise(() => {}),
    btoa: globalThis.btoa, URL: Object.assign(function (u) { return new URL(u); }, { createObjectURL: () => 'blob:1', revokeObjectURL() {} }),
  };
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

let c;
beforeEach(() => { c = loadClient(); });

test('AC-DIAG-HINTS-01: Hint table is complete', () => {
  const cases = [
    [{ dir: 'err', httpStatus: 401, headers: {} }, {}, 'HINT-AUTH-001'],
    [{ dir: 'err', httpStatus: 406, headers: {} }, {}, 'HINT-HTTP-001'],
    [{ dir: 'err', httpStatus: 403, diag: { errorType: 'policy', errorDetail: 'Blocked by ALLOWED_ORIGINS' } }, { serverUrl: 'http://127.0.0.1:8788/mcp' }, 'HINT-POLICY-001'],
    [{ dir: 'err', diag: { ok: false, errorType: 'timeout', errorDetail: 'Request timed out' } }, {}, 'HINT-NET-001'],
    [{ dir: 'err', httpStatus: 404, headers: {} }, { era: 'legacy', sessionId: 's-1' }, 'HINT-SESSION-001'],
    [{ dir: 'err', diag: { ok: false, errorDetail: 'ENOTFOUND bad.example' } }, {}, 'HINT-NET-002'],
    [{ dir: 'res', httpStatus: 200, headers: { 'content-type': 'text/html' }, body: '<html>login</html>' }, {}, 'HINT-RESP-001'],
  ];
  for (const [entry, ctx, expected] of cases) {
    const hints = c.hintsFor(entry, ctx);
    assert.equal(hints.length, 1, expected);
    assert.equal(hints[0].id, expected);
  }
});

test('AC-DIAG-HINTS-02: No hints on success', () => {
  assert.deepEqual(plain(c.hintsFor({ dir: 'res', httpStatus: 200, headers: { 'content-type': 'application/json' }, body: { result: { tools: [] } } }, {})), []);
  assert.deepEqual(plain(c.hintsFor(null, {})), []);
});

test('AC-DIAG-FLOW-05: Model is deterministic', () => {
  const entries = [
    { seq: 2, dir: 'res', method: 'tools/list', httpStatus: 200 },
    { seq: 1, dir: 'res', method: 'initialize', httpStatus: 200 },
  ];
  const a = plain(c.flowModel(entries));
  const b = plain(c.flowModel(entries));
  assert.deepEqual(a, b);
  assert.equal(a.era, 'legacy');
  assert.equal(a.steps[0].label, 'initialize');
  assert.equal(a.steps[1].label, 'tools/list');
});

test('AC-DIAG-MERMAID-02: Failures annotated', () => {
  const model = c.flowModel([
    { seq: 2, dir: 'res', method: 'tools/list', httpStatus: 200 },
    { seq: 1, dir: 'err', method: 'iss check', httpStatus: 400 },
  ]);
  assert.equal(model.steps[1].status, 'not_reached');
  const mmd = c.flowToMermaid(model);
  assert.match(mmd, /^sequenceDiagram/);
  assert.match(mmd, /Note over .*: failed/);
});

test('AC-DIAG-MERMAID-03: Special characters escaped', () => {
  const model = c.flowModel([{ seq: 1, dir: 'res', method: 'a;b#c "q"', httpStatus: 200 }]);
  const mmd = c.flowToMermaid(model);
  assert.ok(mmd.includes('#59;') && mmd.includes('#35;') && mmd.includes('#quot;'));
});

test('AC-DIAG-MERMAID-04: Secrets redacted', () => {
  c.auth.bearer = 'tok_fixture_123';
  c.auth.apiKeyValue = 'api_secret';
  c.auth.clientSecret = 'cs_secret';
  c.auth.token = { access_token: 'at_secret', refresh_token: 'rt_secret' };
  const model = c.flowModel([{ seq: 1, dir: 'res', method: 'call tok_fixture_123', httpStatus: 200 }]);
  const mmd = c.flowToMermaid(model);
  assert.equal(mmd.includes('tok_fixture_123'), false);
  assert.ok(mmd.includes('[redacted]'));
});

test('hints.js and flow.js UI helpers cover rendering, dismiss, copy, download, jump', () => {
  c.state.serverUrl = 'https://mcp.example/mcp';
  c.state.activeTab = 'log';
  c.state.log = [{ seq: 1, dir: 'err', httpStatus: 404, headers: {}, time: new Date() }];
  c.eraSet('legacy', '2025-11-25');
  assert.match(c.renderHintItems(c.hintsFor(c.state.log[0], c.hintContext())), /Reconnect/);
  c.dismissHint('HINT-SESSION-001');
  assert.equal(c.hintsFor(c.state.log[0], c.hintContext()).length, 0);
  c.state.log = [{ seq: 1, dir: 'res', method: 'server/discover', httpStatus: 200, time: new Date() }];
  assert.equal(c.flowModel(c.state.log).era, 'stateless');
  assert.match(c.renderFlowTab(), /<svg /);
  assert.match(c.flowMarkdownReport(), /```mermaid/);
  c.copyMermaid();
  c.downloadFlowMd();
  c.jumpToLog(1);
  assert.equal(c.state.activeTab, 'log');
  c.state.log = [];
  assert.match(c.renderFlowTab(), /Connect to a server/);
});
