/**
 * Coverage batch 4 (#109): diagnostics.js, views.js, and transport.js.
 */
import { test, describe } from 'node:test';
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

function loadClient(fetchFn) {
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
  const ctx = {
    document: { getElementById: getEl, querySelectorAll: () => [], createElement: () => makeEl(''), addEventListener() {}, execCommand() { return true; }, body: makeEl('body'), documentElement: makeEl('html') },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null, AbortController },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {}, AbortController, crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, clearTimeout() {}, setTimeout: () => 1, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: fetchFn || (() => proxyResp(200, { jsonrpc: '2.0', id: 1, result: { tools: [] } })),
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

const flush = () => new Promise((r) => setTimeout(r, 40));

describe('diagnostics.js', () => {
  test('renderDiagnostics, monitor controls, tooltip, breakdown, exportReport, resetDiag', async () => {
    const c = loadClient();
    assert.match(c.renderDiagnostics(), /No samples yet/);
    c.exportReport(); // empty toast
    c.recordProbe({ t: 1000, ok: true, ms: 40, ttfb: 10, overhead: 5, attempts: 2, colo: 'LHR', status: 200, method: 'tools/list' });
    c.recordProbe({ t: 2000, ok: false, ms: 5000, status: 500, method: 'tools/call', errorType: 'http5xx', errorDetail: 'boom' });
    const html = c.renderDiagnostics();
    assert.match(html, /Success rate/);
    assert.match(html, /HTTP 5xx/);
    c.showProbeTip({ clientX: 1190, clientY: 790 }, 1);
    assert.equal(c.document.getElementById('vizTooltip').hidden, false);
    c.hideTip();
    assert.equal(c.document.getElementById('vizTooltip').hidden, true);
    c.exportReport();
    c.document.getElementById('monInterval').value = '5000';
    c.onIntervalChange();
    c.document.getElementById('slowInput').value = '1000';
    c.onSlowChange();
    c.toggleMonitor(); // no URL toast
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.document.getElementById('monInterval').value = '0';
    c.startMonitor(); // no interval toast
    c.document.getElementById('monInterval').value = '5000';
    c.startMonitor();
    assert.equal(c.diag.running, true);
    c.toggleMonitor();
    assert.equal(c.diag.running, false);
    await c.doProbe();
    c.resetDiag();
    assert.equal(c.diag.probes.length, 0);
  });
});

describe('views.js', () => {
  test('tabs, filtering, tool/resource/prompt rendering, hydration, modes, invoke/read/get/cancel', async () => {
    const c = loadClient();
    c.state.activeTab = 'tools';
    c.renderTab(); // disconnected empty
    c.state.connected = true;
    c.renderTab(); // no tools
    c.state.tools = [{
      name: 'echo', description: 'Echo input',
      inputSchema: { type: 'object', properties: { msg: { type: 'string', description: 'text' }, count: { type: 'integer' }, flag: { type: 'boolean' }, meta: { type: 'object' } }, required: ['msg'] },
    }];
    c.state.resources = [{ uri: 'file:///a.txt', name: 'a', mimeType: 'text/plain' }];
    c.state.prompts = [{ name: 'greet', description: 'Say hi', arguments: [{ name: 'who', required: true, description: 'Person' }] }];
    c.renderTab();
    c.document.getElementById('listFilter').value = 'echo';
    c.onFilterInput();
    c.clearFilter();
    c.toggleItem('tool', 0);
    c.document.getElementById('param-0-msg').value = 'hello';
    c.document.getElementById('param-0-count').value = '3';
    c.document.getElementById('param-0-flag').value = 'true';
    c.document.getElementById('param-0-meta').value = '{"x":1}';
    c.saveFormDraft('tool-0', 0);
    c.setMode('tool-0', 'json');
    c.setMode('tool-0', 'form');
    c.invokeTool(0);
    await flush();
    c.cancelRun('tool-0');
    c.state.drafts['tool-0'].mode = 'json';
    c.document.getElementById('jsonta-tool-0').value = '{bad';
    c.invokeTool(0);
    c.document.getElementById('jsonta-tool-0').value = '{"method":"tools/call","params":{"name":"echo","arguments":{}}}';
    c.invokeTool(0);
    await flush();
    c.switchTab('resources');
    c.toggleItem('resource', 0);
    c.readResource(0);
    await flush();
    c.switchTab('prompts');
    c.toggleItem('prompt', 0);
    c.getPrompt(0);
    await flush();
  });
});

describe('transport.js', () => {
  test('modern connect, legacy fallback, fetchAll, disconnect, and error classification', async () => {
    let calls = 0;
    const c = loadClient((url, init) => {
      calls++;
      const req = JSON.parse(init.body);
      const rpc = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      if (rpc.method === 'server/discover') return proxyResp(404, 'no discover');
      if (rpc.method === 'initialize') return proxyResp(200, { jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2025-11-25', serverInfo: { name: 'Legacy', version: '1.0' }, capabilities: { tools: {}, resources: {}, prompts: {} } } }, { 'mcp-session-id': 's-99' });
      if (rpc.method === 'tools/list') return proxyResp(200, { jsonrpc: '2.0', id: rpc.id, result: { tools: [{ name: 't1' }] } });
      if (rpc.method === 'resources/list') return proxyResp(200, { jsonrpc: '2.0', id: rpc.id, result: { resources: [{ uri: 'u1' }] } });
      if (rpc.method === 'prompts/list') return proxyResp(200, { jsonrpc: '2.0', id: rpc.id, result: { prompts: [{ name: 'p1' }] } });
      return proxyResp(200, { jsonrpc: '2.0', id: rpc.id, result: {} });
    });
    c.document.getElementById('urlInput').value = 'https://mcp.example/mcp';
    c.handleConnect();
    await flush();
    assert.equal(c.state.connected, true);
    assert.equal(c.state.era, 'legacy');
    assert.equal(c.state.sessionId, 's-99');
    assert.equal(c.state.tools.length, 1);
    c.disconnect();
    assert.equal(c.state.connected, false);
    assert.ok(calls >= 4);

    // modern connect
    const c2 = loadClient((url, init) => {
      const req = JSON.parse(init.body);
      const rpc = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      if (rpc.method === 'server/discover') return proxyResp(200, { jsonrpc: '2.0', id: rpc.id, result: { _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'Modern' } }, capabilities: { tools: {} } } });
      return proxyResp(200, { jsonrpc: '2.0', id: rpc.id, result: { tools: [] } });
    });
    c2.document.getElementById('urlInput').value = 'https://modern.example/mcp';
    c2.handleConnect();
    await flush();
    assert.equal(c2.state.connected, true);
    assert.equal(c2.state.era, 'modern');

    // classifyError + error response
    assert.equal(c2.classifyError({ errorType: 'timeout' }, 0, {}), 'timeout');
    assert.equal(c2.classifyError({}, 502, {}), 'http5xx');
    assert.equal(c2.classifyError({}, 400, {}), 'http4xx');
    assert.equal(c2.classifyError({}, 200, { error: { code: -1 } }), 'jsonrpc');
    assert.equal(c2.classifyError({}, 0, {}), 'unknown');
  });
});
