/**
 * v0.0.3 client unit tests (#89, #91, #93, #94): SSE parsing, legacy session
 * protection, client edge cases, and Log performance / byte budget.
 */
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');

function loadClient() {
  const el = () => ({
    value: '', textContent: '', innerHTML: '', hidden: false, style: {}, title: '',
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, click() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const ctx = {
    document: { getElementById: el, querySelectorAll: () => [], createElement: el, addEventListener() {}, body: el(), documentElement: el() },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {} },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {},
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, alert() {}, console,
    Blob: function () {},
    fetch: () => new Promise(() => {}),
    btoa: globalThis.btoa, URL,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of jsOrder()) {
    const filename = join(UI_JS_DIR, f);
    new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(ctx);
  }
  return ctx;
}

let c;
beforeEach(() => { c = loadClient(); });

describe('log performance and byte budget', () => {
  test('AC-LOG-PERF-01: Fast with big bodies', () => {
    const big = 'x'.repeat(100 * 1024);
    for (let i = 0; i < 1000; i++) c.addLog('res', 'tools/list', { body: { i, data: big } }, 200, null, null);
    const t0 = performance.now();
    const html = c.renderLog();
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 20, 'renderLog took ' + elapsed.toFixed(1) + ' ms (expected < 20 ms)');
    assert.ok(html.length < 1024 * 1024, 'renderLog produced ' + html.length + ' bytes (expected < 1 MB)');
  });

  test('AC-LOG-PERF-03: Byte budget', () => {
    const mb = 'y'.repeat(1024 * 1024);
    for (let i = 0; i < 1000; i++) c.addLog('res', 'tools/list', { body: mb }, 200, null, null);
    let total = 0;
    for (let i = 0; i < c.state.log.length; i++) {
      const b = c.state.log[i].body;
      total += typeof b === 'string' ? b.length : JSON.stringify(b).length;
    }
    assert.ok(total < 120 * 1024 * 1024, 'stored bytes exceeded budget: ' + total);
  });
});

describe('SSE parsing', () => {
  test('AC-CLIENT-SSE-01: No space after data:', () => {
    const events = c.parseSSE('data:{"jsonrpc":"2.0","id":1,"result":{}}\n\n');
    assert.equal(events.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(events[0])), { jsonrpc: '2.0', id: 1, result: {} });
  });

  test('AC-CLIENT-SSE-02: CRLF line endings', () => {
    const events = c.parseSSE('data: {"id":1,"result":{"a":1}}\r\n\r\ndata: {"id":2,"result":{"b":2}}\r\n\r\n');
    assert.equal(events.length, 2);
    assert.equal(events[0].id, 1);
    assert.equal(events[1].id, 2);
  });
});

describe('legacy session handling', () => {
  test('AC-CLIENT-SESSION-02: Probes never change the session', () => {
    c.state.connected = true;
    c.state.era = 'legacy';
    c.state.sessionId = 'orig-sid';
    c.noteSessionAndAuth({ status: 200, get: (h) => (h === 'mcp-session-id' ? 'probe-sid' : null) }, 'probe');
    assert.equal(c.state.sessionId, 'orig-sid');
  });
});

describe('client edge cases', () => {
  test('AC-CLIENT-EDGE-01: Tool errors look like errors', () => {
    const el = { innerHTML: '' };
    c.document.getElementById = (id) => (id === 'rr-tool-0' ? el : { value: '', textContent: '', innerHTML: '', className: '', title: '' });
    c.state.tools = [{ name: 't1' }];
    c.state.drafts['tool-0'] = { lastReq: { method: 'tools/call' }, lastRes: { result: { isError: true, content: [{ type: 'text', text: 'boom' }] } }, lastMeta: { status: 200 } };
    c.renderReqRes('tool-0');
    assert.match(el.innerHTML, /rr-err/);
  });

  test('AC-CLIENT-EDGE-02: Output schema checked', () => {
    const el = { innerHTML: '' };
    c.document.getElementById = (id) => (id === 'rr-tool-0' ? el : { value: '', textContent: '', innerHTML: '', className: '', title: '' });
    c.state.tools = [{ name: 't1', outputSchema: { type: 'object', required: ['count'], properties: { count: { type: 'number' } } } }];
    c.state.drafts['tool-0'] = { lastReq: { method: 'tools/call' }, lastRes: { result: { structuredContent: { count: 'not-a-number' } } }, lastMeta: { status: 200 } };
    c.renderReqRes('tool-0');
    assert.match(el.innerHTML, /count/);
  });

  test('AC-CLIENT-EDGE-03: Connect never sticks', async () => {
    const origGet = c.document.getElementById;
    c.document.getElementById = (id) => (id === 'urlInput' ? { value: 'http://127.0.0.1:8788/mcp' } : origGet(id));
    c.negotiate = () => { throw new Error('boom'); };
    c.handleConnect();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(c.state.connecting, false);
  });

  test('AC-CLIENT-EDGE-04: Bad escape tolerated', () => {
    const parsed = c.parseQuery('?unused=%zz&code=abc&state=st1');
    assert.equal(parsed.code, 'abc');
    assert.equal(parsed.state, 'st1');
  });
});
