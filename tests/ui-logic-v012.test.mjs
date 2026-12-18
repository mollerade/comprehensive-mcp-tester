/**
 * v0.0.12 unit tests (#111-#114): MRTR, subscriptions/listen, tasks/progress, raw console.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');

function loadClient(fetchFn) {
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
  const storage = new Map();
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
    navigator: {}, crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, setTimeout: (fn) => { fn(); return 0; }, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: fetchFn || (() => Promise.resolve({
      status: 200, ok: true,
      json: () => Promise.resolve({
        status: 200, headers: {},
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: { status: 'completed', tools: [{ name: 't1' }], result: { ok: true } } }),
        diag: { ok: true, totalMs: 15 },
      }),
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
  return ctx;
}

let c;
beforeEach(() => { c = loadClient(); c.state.serverUrl = 'http://127.0.0.1:8788/mcp'; });

test('protocol.js covers MRTR input_required and inputResponses retry', async () => {
  const orig = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'confirm_tool' } };
  c.captureProtocolOutcome(orig, { data: { result: { resultType: 'input_required', inputRequests: [{ id: 'confirm' }] } } });
  assert.equal(c.state.pendingInputRequest.requests.length, 1);
  const res = await c.continueWithInputResponses({ confirm: true });
  assert.equal(res.isErr, false);
  assert.equal(c.state.pendingInputRequest, null);
  assert.equal(await c.continueWithInputResponses({}), null);
  c.captureProtocolOutcome(orig, { data: null });
  c.captureProtocolOutcome(orig, { data: { result: { task: { taskId: 't-1', status: 'working' } } } });
  assert.equal(c.state.tasks['t-1'].status, 'working');
});

test('protocol.js covers notifications, listen, tasks/get, templates, completion, console', async () => {
  c.state.connected = true;
  c.handleSseNotification(null);
  c.handleSseNotification({ method: 'notifications/progress', params: { progressToken: 'p1', progress: 50, total: 100 } });
  assert.equal(c.state.progress.p1.progress, 50);
  c.handleSseNotification({ method: 'notifications/tools/list_changed', params: { 'io.modelcontextprotocol/subscriptionId': 'sub-1' } });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(c.state.notifications[0].subscriptionId, 'sub-1');
  assert.equal(c.state.tools.length, 1);

  await c.startListen();
  const t = await c.pollTask('t-1');
  assert.equal(t.status, 'completed');
  await c.listResourceTemplates();
  await c.completeArgument({ type: 'ref/prompt', name: 'p' }, { name: 'a', value: 'x' });

  assert.match((await c.sendRawConsoleRequest('', '')).error.message, /required/);
  assert.match((await c.sendRawConsoleRequest('ping', '{bad')).error.message, /Invalid JSON/);
  const ok = await c.sendRawConsoleRequest('ping', '{"x":1}');
  assert.equal(ok.isErr, false);
  assert.equal(c.state.consoleLast.method, 'ping');

  c.state.activeTab = 'console';
  c.renderTab();
  assert.match(c.document.getElementById('tabContent').innerHTML, /Raw Request Console/);
});

test('AC-ENT-AUDIT-01: Export is redacted', () => {
  c.setVariable('default', 'apiKey', 'sk_audit_secret_99', true);
  c.state.log = [
    { seq: 1, dir: 'req', method: 'tools/list', httpStatus: null, reqHeaders: { Authorization: 'Bearer tok_live_audit', 'X-API-Key': 'sk_audit_secret_99' }, headers: null, body: { access_token: 'tok_live_audit' } },
    { seq: 2, dir: 'res', method: 'tools/list', httpStatus: 200, reqHeaders: null, headers: { 'Set-Cookie': 'sid=xyz' }, body: { result: { ok: true } } },
  ];
  c.state.exchanges = [
    { seq: 1, timing: { totalMs: 10 }, request: { method: 'tools/list', url: c.state.serverUrl, headers: { Authorization: 'Bearer tok_live_audit' }, body: { token: 'sk_audit_secret_99' } }, response: { status: 200, headers: {}, messages: [{ refresh_token: 'ref_live_1' }] } },
  ];
  const raw = c.exportAuditLog();
  assert.equal(raw.includes('tok_live_audit'), false);
  assert.equal(raw.includes('sk_audit_secret_99'), false);
  assert.equal(raw.includes('ref_live_1'), false);
});

test('protocol.js covers rug-pull description hashing', () => {
  assert.deepEqual([...c.checkToolDescriptionHashes('', [])], []);
  assert.deepEqual([...c.checkToolDescriptionHashes('http://x', [{ name: 't1', description: 'first' }, {}])], []);
  const w = c.checkToolDescriptionHashes('http://x', [{ name: 't1', description: 'changed!' }]);
  assert.equal(w.length, 1);
  assert.match(w[0], /t1/);
});

test('AC-ENT-AUTH-01: ID-JAG flow traced', async () => {
  const calls = [];
  const custom = loadClient((url, init) => {
    const req = JSON.parse(init.body);
    calls.push(req);
    const body = req.url.includes('/idp')
      ? JSON.stringify({ access_token: 'id_jag_assertion_1' })
      : JSON.stringify({ access_token: 'ent_tok_live', token_type: 'DPoP' });
    return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ status: 200, headers: {}, body, diag: { ok: true, totalMs: 5 } }) });
  });
  const tok = await custom.exchangeIdJagToken('idp_sub_1', 'https://idp.example/token', 'https://as.example/token', 'https://mcp.example/mcp');
  assert.equal(tok.access_token, 'ent_tok_live');
  assert.deepEqual([...custom.auth.trace.map((t) => t.step)], ['id_jag_exchange', 'id_jag_assertion', 'as_token']);
  assert.ok(calls[1].headers.DPoP);
});
