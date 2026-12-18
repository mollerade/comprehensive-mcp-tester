/**
 * Unit tests for the UI reach fixes: the Flow fallback, replay comparison and editor,
 * credentials hidden in the Log, the one-copy secrets switch, and the JUnit download.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');

function loadClient() {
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
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {}, crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, setTimeout: (fn) => { fn(); return 0; }, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: () => Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ status: 200, headers: {}, body: '{"jsonrpc":"2.0","id":1,"result":{"ok":true}}', diag: { ok: true, totalMs: 40 } }) }),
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
beforeEach(() => { c = loadClient(); });

const plain = (v) => JSON.parse(JSON.stringify(v));
const res = (seq, method, httpStatus, dir = 'res') => ({ seq, dir, method, httpStatus });

test('flow: a refused probe followed by initialize is a fallback, not a failure', () => {
  // The Log is newest first
  const model = c.flowModel([res(5, 'tools/list', 200), res(4, 'initialize', 200), res(3, 'negotiate', 400), res(2, 'server/discover', 400)]);
  assert.deepEqual(plain(model.steps.map((s) => s.status)), ['fallback', 'fallback', 'ok', 'ok']);
  assert.equal(model.era, 'legacy');
  const mmd = c.flowToMermaid(model, { secrets: [] });
  assert.match(mmd, /Browser-->>MCPServer: server\/discover/);
  assert.match(mmd, /Note over Browser,MCPServer: refused \(HTTP 400\), fell back to initialize/);
  assert.doesNotMatch(mmd, /failed/);
  assert.match(c.renderFlowSvg(model), /\(refused, fell back\)/);
});

test('flow: each server/discover starts a new attempt; a probe failure with no fallback stops the attempt', () => {
  const retried = c.flowModel([res(4, 'tools/list', 200), res(3, 'server/discover', 200), res(2, 'tools/list', 200), res(1, 'server/discover', 401)]);
  assert.deepEqual(plain(retried.steps.map((s) => s.status)), ['fail', 'not_reached', 'ok', 'ok']);
  const stuck = c.flowModel([res(2, 'tools/list', 200), res(1, 'server/discover', 400)]);
  assert.deepEqual(plain(stuck.steps.map((s) => s.status)), ['fail', 'not_reached']);
  assert.equal(c.flowStepColor('ok'), 'var(--st-ok)');
  assert.equal(c.flowStepColor('fail'), 'var(--st-fail)');
  assert.equal(c.flowStepColor('fallback'), 'var(--ink-muted)');
  assert.equal(c.flowStepSuffix('ok'), '');
  assert.equal(c.flowMermaidNote({ status: 'fail' }), 'failed');
  assert.equal(c.flowMermaidNote({ status: 'ok' }), '');
});

test('the Log hides credentials in request headers, whatever the header is called', () => {
  c.auth.apiKeyName = 'X-Bank-Key';
  const safe = c.logSafeHeaders({
    Authorization: 'Bearer tok_live_123', 'X-Bank-Key': 'k_live', 'X-Client-Secret': 's', Cookie: 'a=b',
    'Content-Type': 'application/json', 'Mcp-Session-Id': 'sess-1',
  });
  assert.equal(safe.Authorization, 'Bearer [redacted, 12 chars]');
  assert.equal(safe['X-Bank-Key'], '[redacted, 6 chars]');
  assert.equal(safe['X-Client-Secret'], '[redacted, 1 chars]');
  assert.equal(safe.Cookie, '[redacted, 3 chars]');
  assert.equal(safe['Content-Type'], 'application/json');
  assert.equal(safe['Mcp-Session-Id'], 'sess-1');
  assert.equal(JSON.stringify(safe).includes('tok_live_123'), false);
  assert.equal(c.redactHeaderValue(null), '[redacted, 0 chars]');
  assert.equal(c.isRedactedHeaderValue('Bearer [redacted, 3 chars]'), true);
  assert.equal(c.isRedactedHeaderValue(undefined), false);
});

test('copy with secrets takes the live credential, then switches itself off', () => {
  c.state.serverUrl = 'http://127.0.0.1:8788/mcp';
  c.auth.mode = 'bearer'; c.auth.bearer = 'tok_live'; c.auth.boundTo = c.canonicalResource(c.state.serverUrl);
  c.state.headers = { 'X-Tenant': 't1' };
  c.state.log = [{ seq: 1, dir: 'req', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    reqHeaders: { Authorization: 'Bearer [redacted, 8 chars]', 'X-API-Key': '[redacted, 3 chars]', 'X-Tenant': 't1' } }];
  assert.equal(c.liveHeaderValue('authorization'), 'Bearer tok_live');
  assert.equal(c.liveHeaderValue('x-none'), null);
  assert.equal(c.revealedHeaderValue('X-API-Key', '[redacted, 3 chars]'), null);
  assert.equal(c.revealedHeaderValue('X-Other-Token', 'plain'), 'plain');
  const redacted = c.copyLogCurl(1);
  assert.ok(redacted.includes('Authorization: Bearer $MCP_TOKEN') && redacted.includes('X-API-Key: $MCP_API_KEY'));
  c.toggleSecretsOnce();
  assert.equal(c.state.includeSecretsOnce, true);
  assert.match(c.renderReplayPanelInner(1), /Secrets on for the next copy[\s\S]*live credentials/);
  const revealed = c.copyLogPowerShell(1);
  assert.ok(revealed.includes('Bearer tok_live'));
  assert.ok(revealed.includes('$env:MCP_API_KEY'), 'a credential the tester no longer holds stays a placeholder');
  assert.equal(c.state.includeSecretsOnce, false);
  c.toggleSecretsOnce(); c.toggleSecretsOnce();
  assert.equal(c.state.includeSecretsOnce, false);
});

test('replay compares responses with the original response, not its request', async () => {
  const entry = { seq: 1, dir: 'req', method: 'tools/list', body: { jsonrpc: '2.0', id: 7, method: 'tools/list' } };
  c.state.log = [entry];
  c.state.exchanges = [
    { request: { body: { id: 3 } }, response: {}, timing: {} },
    { request: { body: { id: 7 } }, response: { status: 200, messages: [{ jsonrpc: '2.0', id: 99 }, { jsonrpc: '2.0', id: 7, result: { ok: false } }] }, timing: { totalMs: 10 } },
  ];
  const base = c.replayBaseline(entry);
  assert.equal(base.httpStatus, 200);
  assert.deepEqual(plain(base.body), { jsonrpc: '2.0', id: 7, result: { ok: false } });
  assert.equal(c.exchangeForEntry({ body: { id: 404 } }), null);
  assert.equal(c.exchangeForEntry({ body: 'text' }), null);
  assert.equal(c.messageForId([], 1), null);
  assert.equal(c.messageForId([{ id: 2 }], 1).id, 2);
  assert.equal(c.withoutRpcId([1]).length, 1);
  assert.equal(c.withoutRpcId(null), null);
  const panel = c.document.getElementById('replayPanel-1');
  const body = { classList: { on: null, toggle(cls, on) { this.on = on; } } };
  panel.closest = () => body;
  const out = await c.replayLogEntry(1);
  assert.equal(out.diff.statusChanged, false);
  assert.equal(out.diff.durationDeltaMs, 30);
  assert.equal(out.diff.bodyChanged, true, 'ok:false became ok:true');
  assert.match(panel.innerHTML, /same HTTP status \(200\) · 30 ms slower · response changed/);
  assert.match(panel.innerHTML, /replay-del">\s*&quot;ok&quot;: false/);
  assert.equal(body.classList.on, true, 'the Log body grows to fit the comparison');
  const sent = c.state.log.filter((e) => e.dir === 'req');
  assert.deepEqual(plain(sent.map((e) => e.method)), ['tools/list (replay of #1)', 'tools/list'], 'the replay is logged once, named as a replay');
});

test('replay summary covers every outcome', () => {
  const r = (diff, extra) => ({ replayOf: 1, diff: { statusChanged: false, bodyChanged: false, nextStatus: 200, ...diff }, ...extra });
  assert.match(c.renderReplayResult(r({ durationDeltaMs: -5 })), /5 ms faster · same response/);
  assert.match(c.renderReplayResult(r({ durationDeltaMs: 0 })), /same time/);
  assert.match(c.renderReplayResult(r({ statusChanged: true, origStatus: 200, nextStatus: 500 }, { edited: true })), /Edited replay:.*HTTP 200 → 500/);
  assert.match(c.renderReplayResult(r({ statusChanged: true }, { newSession: true })), /HTTP \? → 200.*new session/);
  assert.match(c.renderReplayResult({ pending: true }), /Replaying/);
  assert.equal(c.renderReplayResult(null), '');
  assert.match(c.renderReplayCompare({ before: undefined, after: { a: 1 } }), /Original[\s\S]*null/);
});

test('edit and replay: the editor opens pre-filled, rejects bad JSON, and sends what was typed', async () => {
  c.state.log = [{ seq: 1, dir: 'req', method: 'tools/call', body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo' } } }];
  c.editReplay(99);
  assert.equal(c.state.replayEditing[99], undefined);
  c.editReplay(1);
  assert.match(c.state.replayEditing[1].text, /"name": "echo"/);
  assert.match(c.renderReplayPanelInner(1), /replayEditor-1/);
  const area = c.document.getElementById('replayEditor-1');
  area.value = '{nope';
  assert.equal(await c.sendEditedReplay(1), null);
  assert.match(c.state.replayEditing[1].error, /Not valid JSON/);
  assert.match(c.renderReplayEditor(1), /Not valid JSON/);
  area.value = '[1]';
  await c.sendEditedReplay(1);
  assert.match(c.state.replayEditing[1].error, /JSON-RPC object/);
  area.value = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"shout"}}';
  const out = await c.sendEditedReplay(1);
  assert.equal(out.edited, true);
  assert.equal(c.state.replayEditing[1], undefined);
  const sent = c.state.log.find((e) => e.dir === 'req' && /edited replay of #1/.test(e.method));
  assert.equal(sent.body.params.name, 'shout');
  assert.notEqual(sent.body.id, 1);
  assert.equal(c.parseEditedReplay('{"method":"notifications/x"}').body.id, undefined);
  assert.equal(await c.sendEditedReplay(5), null);
  c.editReplay(1); c.cancelEditReplay(1);
  assert.equal(c.state.replayEditing[1], undefined);
});

test('every open replay panel follows the shared secrets switch, and Clear Log forgets replays', () => {
  const panels = [{ id: 'replayPanel-1' }, { id: 'replayPanel-2' }];
  c.document.querySelectorAll = () => panels;
  c.state.replayResults[1] = { pending: true };
  c.toggleSecretsOnce();
  assert.match(c.document.getElementById('replayPanel-2').innerHTML, /Secrets on/);
  c.clearLog();
  assert.deepEqual(plain(c.state.replayResults), {});
  assert.deepEqual(plain(c.state.replayEditing), {});
});

test('the Compliance tab downloads the JUnit report the host returned', () => {
  const saved = [];
  c.document.createElement = () => ({ click() { saved.push(this.download); } });
  c.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  c.downloadComplianceJunit();
  assert.equal(saved.length, 0, 'nothing to save before a check');
  c.state.compliance.result = { at: Date.UTC(2026, 11, 17, 9, 30), target: 'u', summary: {}, report: { counts: {} }, junit: '<testsuites/>' };
  c.downloadComplianceJunit();
  c.downloadComplianceJson();
  assert.deepEqual(saved, ['mcp-compliance-2026-12-17T09-30-00.xml', 'mcp-compliance-2026-12-17T09-30-00.json']);
  c.state.compliance.result.junit = undefined;
  c.downloadComplianceJunit();
  assert.equal(saved.length, 2);
});
