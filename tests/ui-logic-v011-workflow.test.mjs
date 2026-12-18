/**
 * v0.0.11 workflow unit tests (#20, #21, #22): variables, collections, and runner.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');

function loadClient(opts = {}) {
  const storage = opts.storage || new Map();
  const elements = new Map();
  const makeEl = (id) => ({
    id, value: '', checked: false, textContent: '', innerHTML: '', hidden: false, style: {}, title: '',
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, getAttribute() { return null; }, setAttribute() {}, removeAttribute() {},
    appendChild() {}, remove() {}, click() {}, select() {}, scrollIntoView() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  const ctx = {
    document: { getElementById: getEl, querySelectorAll: () => [], createElement: () => makeEl(''), addEventListener() {}, execCommand() { return true; }, body: makeEl('body'), documentElement: makeEl('html') },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {}, crypto: globalThis.crypto, TextEncoder, AbortController,
    setInterval: () => 0, clearInterval() {}, setTimeout: (fn) => { fn(); return 0; }, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: opts.fetch || (() => Promise.resolve({
      status: 200, ok: true,
      json: () => Promise.resolve({ status: 200, headers: {}, body: '{"jsonrpc":"2.0","id":1,"result":{"tools":[{"name":"echo"}]}}', diag: { ok: true, totalMs: 25 } }),
    })),
    btoa: globalThis.btoa, URL,
  };
  ctx.globalThis = ctx;
  ctx.document.body.removeChild = () => {};
  vm.createContext(ctx);
  for (const f of jsOrder()) {
    const filename = join(UI_JS_DIR, f);
    new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(ctx);
  }
  return { ctx, storage };
}

let c, storage;
beforeEach(() => {
  ({ ctx: c, storage } = loadClient());
  c.loadVarsStore();
  c.loadCollections();
});

test('AC-VARS-03: JSON stays valid', () => {
  c.setVariable('default', 'q', 'a"b\\c', false);
  const resolved = c.resolveJsonVars({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'echo', arguments: { q: '{{q}}', arr: ['{{q}}'] } } });
  const reparsed = JSON.parse(JSON.stringify(resolved));
  assert.equal(reparsed.params.arguments.q, 'a"b\\c');
  assert.equal(reparsed.params.arguments.arr[0], 'a"b\\c');
});

test('AC-VARS-07: Escaping and built-ins', () => {
  const out = c.resolveVarString('lit=\\{{literal}} id={{$uuid}} ts={{$timestamp}}');
  assert.equal(out.missing.length, 0);
  assert.ok(out.value.includes('lit={{literal}}'));
  assert.match(out.value, /id=[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
  assert.ok(out.value.includes('ts=20'));
});

test('vars: environments, secrets in memory, redaction, and undefined blocking', async () => {
  c.setVariable('prod', 'baseUrl', 'http://127.0.0.1:8788/mcp', false);
  c.setVariable('prod', 'apiKey', 'sk_fixture', true);
  c.switchEnvironment('prod');
  assert.equal(c.document.getElementById('envPill').textContent, 'prod');
  assert.equal(c.getVarValue('apiKey'), 'sk_fixture');
  assert.equal(c.getVarValue('none'), undefined);
  assert.equal(storage.get('mcp_tester_vars_v1').includes('sk_fixture'), false);

  // Reload simulation: secret variable exists with empty value
  const reloaded = loadClient({ storage });
  reloaded.ctx.loadVarsStore();
  reloaded.ctx.switchEnvironment('prod');
  assert.equal(reloaded.ctx.getVarValue('apiKey'), '');

  // Redaction and deep helpers
  assert.equal(c.redactSecretVarString('Bearer sk_fixture'), 'Bearer {{apiKey}}');
  assert.equal(c.redactSecretVarDeep(['sk_fixture'])[0], '{{apiKey}}');
  assert.equal(c.redactSecretVarDeep({ a: 'sk_fixture' }).a, '{{apiKey}}');
  assert.equal(c.redactSecretVarDeep(42), 42);
  assert.equal(c.redactSecretVarString(null), '');

  // Undefined variable blocks sendBody
  const blocked = await c.sendBody({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: '{{missing}}' } }, 'ui');
  assert.equal(blocked.blocked, true);
  assert.match(blocked.data.error.message, /missing/);

  // collectMissingInValue on array and primitive
  const miss = [];
  c.collectMissingInValue(['{{m1}}', 123, { x: '{{m2}}' }], miss);
  assert.deepEqual([...miss], ['m1', 'm2']);

  // resolveHeadersVars & renderCollectionsTab
  assert.equal(c.resolveHeadersVars({ 'X-Env': '{{apiKey}}' })['X-Env'], 'sk_fixture');
  c.state.activeTab = 'collections';
  c.renderTab();
  assert.match(c.document.getElementById('tabContent').innerHTML, /Environment &amp; Variables/);
});

test('AC-COLL-03: Export excludes secrets', () => {
  const schema = JSON.parse(readFileSync(new URL('../docs/collection.schema.json', import.meta.url), 'utf8'));
  assert.equal(schema.properties.schemaVersion.minimum, 1);
  c.setVariable('default', 'token', 'tok_secret_99', true);
  c.saveToCollection('Smoke', { name: 'List', method: 'tools/list', params: { tok: '{{token}}' }, headers: { 'X-Tok': 'tok_secret_99' } });
  const exp = c.exportCollection(0);
  const raw = JSON.stringify(exp);
  assert.equal(raw.includes('tok_secret_99'), false);
  assert.ok(raw.includes('{{token}}'));
  assert.equal(c.validateCollectionSchema(exp).ok, true);
  assert.equal(c.exportCollection(99), null);
});

test('AC-COLL-04: Round trip', () => {
  c.saveToCollection('Smoke', { name: 'Echo', method: 'tools/call', params: { name: 'echo' }, headers: { 'X-Env': 'dev' }, assertions: [{ type: 'status', value: 200 }] });
  const exp = c.exportCollection(0);
  const fresh = loadClient();
  fresh.ctx.loadCollections();
  const imp = fresh.ctx.importCollection(JSON.stringify(exp));
  assert.equal(imp.ok, true);
  assert.equal(imp.collection.name, 'Smoke');
  assert.equal(imp.collection.requests[0].method, 'tools/call');
  assert.notEqual(imp.collection.requests[0].id, c.state.collections[0].requests[0].id);
});

test('AC-COLL-05: Invalid import rejected', () => {
  const bad = c.importCollection(JSON.stringify({ name: 'Broken', requests: [] }));
  assert.equal(bad.ok, false);
  assert.match(bad.error, /schemaVersion/);
  assert.equal(c.importCollection('{bad').ok, false);
  assert.equal(c.validateCollectionSchema(null).ok, false);
  assert.equal(c.validateCollectionSchema({ schemaVersion: 1 }).ok, false);
  assert.equal(c.validateCollectionSchema({ schemaVersion: 1, name: 'x', requests: 'no' }).ok, false);
  assert.equal(c.validateCollectionSchema({ schemaVersion: 1, name: 'x', requests: [null] }).ok, false);
  assert.equal(c.validateCollectionSchema({ schemaVersion: 1, name: 'x', requests: [{}] }).ok, false);
  assert.equal(c.validateCollectionSchema({ schemaVersion: 1, name: 'x', requests: [{ name: 'a' }] }).ok, false);
});

test('AC-COLL-06: Newer schema warns', () => {
  const doc = JSON.stringify({ schemaVersion: 2, name: 'Future', requests: [{ name: 'Ping', method: 'ping' }] });
  const res = c.importCollection(doc, false);
  assert.equal(res.ok, false);
  assert.equal(res.needsConfirm, true);
  assert.match(res.warning, /newer schemaVersion 2/);
  assert.equal(c.importCollection(doc, true).ok, true);
});

test('collections move & keyboard handler coverage', () => {
  c.saveToCollection('Pack', { name: 'A', method: 'ping' });
  c.saveToCollection('Pack', { name: 'B', method: 'ping' });
  assert.equal(c.moveCollectionItem(0, 1, -1), true);
  assert.equal(c.state.collections[0].requests[0].name, 'B');
  assert.equal(c.moveCollectionItem(0, 0, -1), false);
  assert.equal(c.moveCollectionItem(9, 0, 1), false);
  c.state.activeTab = 'collections';
  c.onDelegatedKeydown({ altKey: true, key: 'ArrowDown', target: { getAttribute: (k) => (k === 'data-col' ? '0' : '0') } });
  assert.equal(c.state.collections[0].requests[0].name, 'A');
});

test('AC-COLL-RUN-02: Assertion failure reported', () => {
  const failures = c.evaluateAssertions(
    [
      { type: 'path_equals', path: 'result.tools.length', value: 99 },
      { type: 'status', value: 200 },
      { type: 'kind', value: 'result' },
      { type: 'duration_lt', value: 10 },
      { type: 'path_contains', path: 'result.msg', value: 'ok' },
      { type: 'unknown_type' },
    ],
    { status: 500, durationMs: 25, data: { result: { tools: [{ name: 'echo' }], msg: 'nope' } } }
  );
  assert.equal(failures[0], 'expected 99, got 1');
  assert.equal(c.readDotPath(null, 'a.b'), undefined);
  assert.equal(c.evaluateAssertions([{ type: 'kind', value: 'error' }], { data: { error: { code: -1 } } }).length, 0);
  assert.equal(c.evaluateAssertions([{ type: 'duration_lt', value: 50 }], { durationMs: 10 }).length, 0);
});

test('AC-COLL-RUN-05: JUnit export', () => {
  const xml = c.exportRunnerJunit({
    collectionName: 'Smoke',
    results: [
      { name: 'R1', status: 'passed', durationMs: 12 },
      { name: 'R2', status: 'passed', durationMs: 8 },
      { name: 'R3', status: 'failed', durationMs: 20, failures: ['expected 99, got 1'] },
    ],
  });
  assert.ok(xml.includes('tests="3" failures="1"'));
  assert.ok(xml.includes('expected 99, got 1'));
});

test('runner sequential, stop-on-failure, and cancel branches', async () => {
  c.state.serverUrl = 'http://127.0.0.1:8788/mcp';
  c.saveToCollection('RunPack', { name: 'R1', method: 'tools/list', assertions: [{ type: 'status', value: 200 }] });
  c.saveToCollection('RunPack', { name: 'R2', method: 'tools/list', assertions: [{ type: 'status', value: 500 }] });
  c.saveToCollection('RunPack', { name: 'R3', method: 'tools/list' });
  const run1 = await c.runCollection(0, { stopOnFailure: true });
  assert.equal(run1.summary.passed, 1);
  assert.equal(run1.summary.failed, 1);
  assert.equal(run1.summary.notRun, 1);
  assert.equal(run1.results[2].status, 'not run');
  assert.equal(await c.runCollection(99), null);
  assert.equal(c.stopCollectionRun(), false);

  // Stop mid-run
  const stopRun = c.runCollection(0);
  assert.equal(c.stopCollectionRun(), true);
  const stopped = await stopRun;
  assert.equal(stopped.status, 'stopped');

  // Full clean pass (all 1 request passes) + empty collection
  c.saveToCollection('CleanPack', { name: 'Pass1', method: 'tools/list', assertions: [{ type: 'status', value: 200 }] });
  const cleanRun = await c.runCollection(1);
  assert.equal(cleanRun.status, 'done');
  assert.equal(cleanRun.summary.passed, 1);

  // Stop before first step completes when next step sees run.stopped
  c.saveToCollection('TwoStep', { name: 'S1', method: 'tools/list' });
  c.saveToCollection('TwoStep', { name: 'S2', method: 'tools/list' });
  const p2 = c.runCollection(2);
  c.state.runner.stopped = true;
  const r2 = await p2;
  assert.equal(r2.status, 'stopped');

  // UUID fallback when crypto.randomUUID is absent
  const noCrypto = loadClient();
  delete noCrypto.ctx.crypto;
  assert.equal(noCrypto.ctx.makeUuidV4(), '00000000-0000-4000-8000-000000000000');
});
