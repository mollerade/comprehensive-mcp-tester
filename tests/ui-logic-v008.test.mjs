/**
 * v0.0.8 unit tests (#106, #107, #108, #109): pure client modules loaded
 * per-file through vm.Script for real coverage reporting.
 */
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');
const plain = (v) => JSON.parse(JSON.stringify(v));

function loadClient() {
  const store = new Map();
  const elements = new Map();
  const makeEl = (id) => ({
    id, value: '', textContent: '', innerHTML: '', hidden: false, style: {}, title: '',
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, appendChild() {}, remove() {}, click() {}, select() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  const ctx = {
    document: { getElementById: getEl, querySelectorAll: () => [], createElement: () => makeEl(''), addEventListener() {}, body: makeEl('body'), documentElement: makeEl('html') },
    localStorage: {
      getItem: (k) => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {},
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: () => new Promise(() => {}),
    btoa: globalThis.btoa, URL,
  };
  ctx.globalThis = ctx;
  ctx._store = store;
  ctx._elements = elements;
  vm.createContext(ctx);
  for (const f of jsOrder()) {
    const filename = join(UI_JS_DIR, f);
    new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(ctx);
  }
  return ctx;
}

let c;
beforeEach(() => { c = loadClient(); });

describe('sse.js', () => {
  test('parseSSE handles comments, blank lines, trailing data, and invalid JSON', () => {
    const raw = ': keepalive\n\nevent: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n\ndata: not-json\n';
    const events = c.parseSSE(raw);
    assert.equal(events.length, 2);
    assert.equal(events[0].id, 1);
    assert.deepEqual(plain(events[1]), { raw: 'not-json' });
  });

  test('parseSSE handles empty input and fields without colon', () => {
    assert.deepEqual(plain(c.parseSSE('')), []);
    assert.deepEqual(plain(c.parseSSE('flag\ndata: {"a":1}')), [{ a: 1 }]);
  });

  test('pickSSEResponse matches request id and separates notifications', () => {
    const msgs = [
      { jsonrpc: '2.0', method: 'notifications/progress', params: {} },
      { jsonrpc: '2.0', id: 2, result: { ok: true } },
      { jsonrpc: '2.0', method: 'notifications/log', params: {} },
    ];
    const picked = c.pickSSEResponse(msgs, 2);
    assert.equal(picked.response.id, 2);
    assert.equal(picked.others.length, 2);
    assert.deepEqual(plain(c.pickSSEResponse([], 1)), { response: {}, others: [] });
    assert.equal(c.pickSSEResponse(msgs, 99).response.method, 'notifications/log');
  });
});

describe('storage.js', () => {
  test('loadServers, persistServers, persistCurrent, restoreCurrent, findSavedIndex, renderSaveBtn', () => {
    c._store.set('mcp_servers_v3', JSON.stringify([{ name: 'A', url: 'https://a.example/mcp' }]));
    c.loadServers();
    assert.equal(c.state.servers.length, 1);
    assert.equal(c.findSavedIndex('https://a.example/mcp'), 0);
    assert.equal(c.findSavedIndex('https://missing.example'), -1);

    c.document.getElementById('urlInput').value = 'https://a.example/mcp';
    c.document.getElementById('timeoutInput').value = '5000';
    c.state.headers = { 'X-Test': '1' };
    c.persistCurrent();
    assert.equal(c.document.getElementById('saveBtn').title, 'Edit saved server');

    c.document.getElementById('urlInput').value = '';
    c.state.headers = {};
    c.restoreCurrent();
    assert.equal(c.document.getElementById('urlInput').value, 'https://a.example/mcp');
    assert.equal(c.document.getElementById('timeoutInput').value, '5000');
    assert.equal(c.state.headers['X-Test'], '1');

    c.state.servers.push({ name: 'B', url: 'https://b.example/mcp' });
    c.persistServers();
    assert.equal(JSON.parse(c._store.get('mcp_servers_v3')).length, 2);
  });

  test('loadServers tolerates corrupt JSON', () => {
    c._store.set('mcp_servers_v3', '{bad');
    c.loadServers();
    assert.deepEqual(plain(c.state.servers), []);
  });
});

describe('util.js', () => {
  test('statusClass, getTimeout, getRetries, safeDecodeParam, proxyRefusalEnvelope', () => {
    assert.equal(c.statusClass(0), 'snet');
    assert.equal(c.statusClass(200), 's2xx');
    assert.equal(c.statusClass(404), 's4xx');
    assert.equal(c.statusClass(503), 's5xx');
    c.document.getElementById('timeoutInput').value = '100';
    assert.equal(c.getTimeout(), 15000);
    c.document.getElementById('timeoutInput').value = '2500';
    assert.equal(c.getTimeout(), 2500);
    c.document.getElementById('retriesSelect').value = '2';
    assert.equal(c.getRetries(), 2);
    assert.equal(c.safeDecodeParam('%E0%A4%A'), '%E0%A4%A');
    const env = c.proxyRefusalEnvelope({ error: 'blocked', hint: 'set policy' });
    assert.equal(env.status, null);
    assert.equal(env.diag.errorType, 'proxy');
  });

  test('oauthBearerHeader warns once on expired token', () => {
    c.auth.token = { access_token: 'tok', expires_at: Date.now() - 1000 };
    assert.equal(c.oauthBearerHeader(), 'Bearer tok');
    assert.equal(c.auth.expiredWarned, true);
  });

  test('sendPopupResult posts to opener when available', () => {
    let sent = null;
    c.window.opener = { closed: false, postMessage: (msg, origin) => { sent = { msg, origin }; } };
    assert.equal(c.sendPopupResult('?code=1'), true);
    assert.equal(sent.msg.search, '?code=1');
  });
});

describe('state.js connection store', () => {
  test('named transitions notify listeners and reset fields on disconnect', () => {
    const events = [];
    c.onConnectionChange((s) => events.push({ connected: s.connected, connecting: s.connecting, era: s.era }));
    const gen = c.connectStart('https://example.com/mcp');
    assert.equal(gen, 1);
    c.eraSet('modern', '2026-07-28');
    c.sessionSet('sid-1');
    c.connected({ serverInfo: { name: 'Demo' } });
    assert.equal(c.state.connected, true);
    assert.equal(c.state.sessionId, 'sid-1');
    c.disconnectState();
    assert.equal(c.state.connected, false);
    assert.equal(c.state.sessionId, null);
    assert.equal(c.state.era, null);
    assert.ok(events.length >= 3);
  });
});

describe('diagnostics-chart.js & schema.js & theme.js & servers.js', () => {
  test('svgAxes and svgPath render grid, slow threshold, dots, segments, and failures', () => {
    const probes = [
      { t: 1000, ok: true, ms: 50 },
      { t: 2000, ok: true, ms: 100 },
      { t: 3000, ok: false, ms: null },
      { t: 4000, ok: true, ms: 2500 },
    ];
    const g = c.chartGeometry(probes, 600, 150, { slowMs: 1000 });
    const axes = c.svgAxes(g, probes);
    const path = c.svgPath(g);
    assert.match(axes, /slow threshold/);
    assert.match(path, /<path /);
    assert.match(path, /<circle /);
    assert.match(path, /<rect /);
  });

  test('suggestValue handles formats, exclusiveMinimum, oneOf, allOf, arrays, objects', () => {
    assert.equal(c.suggestValue({ type: 'string', format: 'email' }), 'user@example.com');
    assert.equal(c.suggestValue({ type: 'string', format: 'uri' }), 'https://example.com');
    assert.equal(c.suggestValue({ type: 'string', pattern: '^[a-z]+$' }), '');
    assert.equal(c.suggestValue({ type: 'boolean' }), false);
    assert.equal(c.suggestValue({ type: 'number', exclusiveMinimum: 2 }), 3);
    assert.equal(c.suggestValue({ oneOf: [{ type: 'null' }, { type: 'string' }] }), 'text');
    assert.deepEqual(plain(c.suggestValue({ allOf: [{ type: 'object', properties: { a: { type: 'string' } } }, { type: 'object', properties: { b: { type: 'integer' } } }] })), { a: 'text', b: 1 });
    assert.deepEqual(plain(c.suggestValue({ type: 'array', items: { type: 'string' } })), ['text']);
    assert.equal(c.resolveSchemaRef('#/missing', {}), null);
  });

  test('theme cycles and renders button icon', () => {
    assert.equal(c.currentTheme(), 'system');
    c.cycleTheme();
    assert.equal(c.currentTheme(), 'light');
    c.cycleTheme();
    assert.equal(c.currentTheme(), 'dark');
    c.cycleTheme();
    assert.equal(c.currentTheme(), 'system');
  });

  test('servers select, delete, and openEditor manage saved server state', () => {
    c.state.servers = [
      { name: 'One', url: 'https://one.example/mcp', headers: { 'X-A': '1' } },
      { name: 'Two', url: 'https://two.example/mcp' },
    ];
    c.renderServers();
    c.selectServer(1);
    assert.equal(c.document.getElementById('urlInput').value, 'https://two.example/mcp');
    c.openEditor(0, c.state.servers[0]);
    assert.equal(c.document.getElementById('serverModal').hidden, false);
    c.deleteServer(0);
    assert.equal(c.state.servers.length, 1);
    assert.equal(c.state.activeServerId, 0);
  });
});
