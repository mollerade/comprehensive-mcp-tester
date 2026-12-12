/**
 * v0.0.6 unit tests (#102, #104, #13): traceparent, SSE exchange recording,
 * and Compliance Markdown export.
 */
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { assembleJs } from '../src/ui/assemble.js';

function loadClient() {
  const el = () => ({
    value: '', textContent: '', innerHTML: '', hidden: false, style: {}, title: '',
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, click() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const ctx = {
    document: { getElementById: el, querySelectorAll: () => [], createElement: el, body: el(), documentElement: el() },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {} },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {},
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: () => new Promise(() => {}),
    btoa: globalThis.btoa, URL,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(assembleJs(), ctx, { filename: 'client.js' });
  return ctx;
}

let c;
beforeEach(() => { c = loadClient(); });

describe('v0.0.6 client logic', () => {
  test('AC-OTEL-TRACE-01: Valid traceparent', () => {
    const body = c.buildBody('ping', {});
    assert.match(body.params._meta.traceparent, /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });

  test('AC-SPEC-RECORD-02: All SSE messages recorded', () => {
    const res = {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      bodyText: 'data: {"jsonrpc":"2.0","method":"notifications/progress","params":{"progress":1}}\n\ndata: {"jsonrpc":"2.0","id":7,"result":{"ok":true}}\n\ndata: {"jsonrpc":"2.0","method":"notifications/message","params":{"data":"done"}}\n\n',
      diag: { ok: true, totalMs: 12, ttfbMs: 4 },
      clientMs: 15,
      get: (h) => (h.toLowerCase() === 'content-type' ? 'text/event-stream' : null),
    };
    const reqCtx = { method: 'tools/call', url: 'http://127.0.0.1/mcp', headers: {}, body: { jsonrpc: '2.0', id: 7, method: 'tools/call' } };
    c.handleResponse(res, 'tools/call', 'call', c.state.generation, 7, reqCtx);
    assert.equal(c.state.exchanges.length, 1);
    assert.equal(c.state.exchanges[0].response.messages.length, 3);
  });

  test('AC-SPEC-REPORT-04: Markdown export', () => {
    const md = c.complianceMarkdown({
      verdict: 'fail',
      claimedVersion: '2025-11-25',
      probesEnabled: false,
      results: [
        { id: 'MCP-RPC-001', status: 'pass', title: 'JSON-RPC version is 2.0' },
        { id: 'MCP-HTTP-002', status: 'fail', title: 'Notifications return 202' },
      ],
    });
    assert.ok(md.startsWith('# MCP compliance report'));
    assert.match(md, /\| Rule \| Status \| Title \|/);
    assert.match(md, /MCP-HTTP-002/);
  });
});
