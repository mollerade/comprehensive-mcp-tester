/**
 * v0.0.10 unit tests (#17, #18): request replay/diff and cURL/PowerShell generation.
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

test('AC-DIAG-CURL-02: Redacted by default', () => {
  const entry = { seq: 1, dir: 'req', reqHeaders: { Authorization: 'Bearer tok_fixture_123', 'X-API-Key': 'key_123', 'X-Custom': 'v' }, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } };
  const cmd = c.toCurl(entry, { url: 'http://127.0.0.1:8788/mcp' });
  assert.ok(cmd.includes('Authorization: Bearer $MCP_TOKEN'));
  assert.ok(cmd.includes('X-API-Key: $MCP_API_KEY'));
  assert.equal(cmd.includes('tok_fixture_123'), false);
  assert.equal(cmd.includes('key_123'), false);
});

test('AC-DIAG-CURL-05: Protocol headers included', () => {
  c.eraSet('legacy', '2025-11-25');
  c.sessionSet('sess-42');
  const cmd = c.toCurl({ seq: 1, dir: 'req', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }, { url: 'http://127.0.0.1:8788/mcp' });
  assert.ok(cmd.includes('Accept: application/json, text/event-stream'));
  assert.ok(cmd.includes('MCP-Protocol-Version: 2025-11-25'));
  assert.ok(cmd.includes('Mcp-Session-Id: sess-42'));
});

test('AC-DIAG-CURL-06: PowerShell variant', () => {
  const entry = { seq: 1, dir: 'req', reqHeaders: { Authorization: 'Bearer tok_fixture_123' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' };
  const ps = c.toPowerShell(entry, { url: 'http://127.0.0.1:8788/mcp' });
  assert.ok(ps.includes('Invoke-RestMethod -Method Post'));
  assert.ok(ps.includes('$env:MCP_TOKEN'));
  assert.ok(ps.includes("@'\n"));
  assert.equal(ps.includes('tok_fixture_123'), false);
});

test('replay.js and curl.js cover replay, blocking auth, diff, copy reset', async () => {
  const orig = { seq: 1, dir: 'req', method: 'tools/list', httpStatus: 200, diag: { totalMs: 10 }, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, reqHeaders: { Authorization: 'Bearer sec' } };
  const oauthEntry = { seq: 2, dir: 'oauth', method: 'Token request', body: {} };
  c.state.log = [orig, oauthEntry];
  c.state.logSeq = 2;
  assert.equal(c.isAuthLogEntry(oauthEntry), true);
  assert.equal(c.isAuthLogEntry(null), false);
  assert.match(c.renderReplayActions(oauthEntry), /disabled/);
  assert.match(c.renderReplayActions(orig), /replayLogEntry/);
  assert.equal(c.renderReplayActions({ dir: 'res' }), '');
  assert.equal((await c.replayLogEntry(2)).blocked, true);
  const res = await c.replayLogEntry(1);
  assert.equal(res.replayOf, 1);
  assert.equal(res.diff.durationDeltaMs, 30);
  assert.equal(c.replayBodyFrom({ body: '{bad' }), null);
  assert.equal(c.replayBodyFrom({ body: '[]' }), null);
  assert.equal(c.replayBodyFrom({ body: '{"a":1}' }).a, 1);
  c.state.includeSecretsOnce = true;
  assert.ok(c.copyLogCurl(1).includes('Bearer sec'));
  assert.equal(c.copyLogCurl(1).includes('Bearer sec'), false);
  assert.equal(c.copyLogCurl(99), '');
  c.state.includeSecretsOnce = true;
  assert.ok(c.copyLogPowerShell(1).includes('Bearer sec'));
  assert.equal(c.copyLogPowerShell(1).includes('Bearer sec'), false);
  assert.equal(c.copyLogPowerShell(99), '');
  assert.equal(c.snippetBodyText(null), '{}');
});
