/**
 * Coverage batch 1 (#109): auth-core, events, log, main, schema, servers, state, util.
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
  const store = new Map();
  const elements = new Map();
  const listeners = new Map();
  const makeEl = (id) => ({
    id, value: '', textContent: '', innerHTML: '', hidden: false, style: {}, title: '',
    parentElement: { querySelector: () => null, appendChild() {} },
    children: [], lastElementChild: null, nextElementSibling: null,
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener(type, fn) { listeners.set(type, fn); },
    getAttribute() { return null; }, setAttribute() {}, removeAttribute() {},
    insertAdjacentHTML() {}, appendChild() {}, remove() {}, click() {}, select() {},
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
  });
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };
  const ctx = Object.assign({
    document: {
      getElementById: getEl, querySelectorAll: () => [], createElement: () => makeEl(''),
      addEventListener(type, fn) { listeners.set(type, fn); },
      execCommand() { return true; },
      body: makeEl('body'), documentElement: makeEl('html'),
    },
    localStorage: {
      getItem: (k) => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: null, close() {} },
    location: { pathname: '/', search: '', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
    navigator: {},
    crypto: globalThis.crypto, TextEncoder,
    setInterval: () => 0, clearInterval() {}, setTimeout: (fn) => { fn(); return 0; }, alert() {}, console,
    Blob: function (parts) { this.parts = parts; },
    fetch: () => new Promise(() => {}),
    btoa: globalThis.btoa, URL,
  }, overrides);
  ctx.globalThis = ctx;
  ctx._listeners = listeners;
  ctx._elements = elements;
  vm.createContext(ctx);
  for (const f of jsOrder()) {
    const filename = join(UI_JS_DIR, f);
    new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(ctx);
  }
  return ctx;
}

describe('auth-core.js & main.js & state.js & schema.js', () => {
  test('makePkce, randomString, b64url, redirectUri', async () => {
    const c = loadClient();
    assert.equal(c.redirectUri(), 'http://127.0.0.1:8787/oauth/callback');
    c.window.crypto = undefined;
    await assert.rejects(() => c.makePkce(), /secure context/);
    const c2 = loadClient();
    c2.window.crypto = globalThis.crypto;
    const pkce = await c2.makePkce();
    assert.ok(pkce.verifier.length >= 32 && pkce.challenge.length >= 32);
  });

  test('main.js finishes popup when on /oauth/callback without redirect flag', () => {
    let closed = false;
    const c = loadClient({
      location: { pathname: '/oauth/callback', search: '?code=1', origin: 'http://127.0.0.1:8787', protocol: 'http:', hostname: '127.0.0.1' },
      window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, opener: { closed: false, postMessage() {} }, close() { closed = true; } },
    });
    assert.equal(closed, true);
    assert.equal(c.state.connected, false);
  });

  test('state.js connectFail and schema.js fallback branches', () => {
    const c = loadClient();
    c.connectStart('https://example.com');
    c.connectFail();
    assert.equal(c.state.connecting, false);
    assert.equal(c.checkOutputSchema({ a: 1 }, { type: 'object', properties: { a: { type: 'number' } } }).length, 0);
    assert.equal(c.checkOutputSchema({ a: 'x' }, { type: 'object', properties: { a: { type: 'number' } } }).length, 1);
    assert.equal(c.checkOutputSchema('hi', null).length, 0);
    assert.equal(c.checkOutputSchema('hi', { type: 'string' }).length, 0);
    assert.equal(c.suggestValue({ anyOf: [{ type: 'null' }] }), null);
    assert.equal(c.suggestValue({ type: 'unknown' }), null);
  });
});

describe('events.js', () => {
  test('delegated click, input, change, keydown, hover, out dispatch safely', () => {
    const c = loadClient();
    let stopped = false;
    const makeTarget = (attrs) => ({
      getAttribute: (k) => attrs[k] || null,
      closest: () => ({ getAttribute: (k) => attrs[k] || null }),
    });
    c.onDelegatedClick({ target: makeTarget({ 'data-action': 'stopPropagation', 'data-stop': '1' }), stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
    c.onDelegatedClick({ target: makeTarget({ 'data-action': 'switchTab', 'data-tab': 'log' }), stopPropagation() {} });
    assert.equal(c.state.activeTab, 'log');
    c.onDelegatedClick({ target: null, stopPropagation() {} });
    c.onDelegatedInput({ target: makeTarget({ 'data-input': 'onFilterInput' }) });
    c.onDelegatedInput({ target: null });
    c.onDelegatedChange({ target: makeTarget({ 'data-change': 'persistCurrent' }) });
    c.onDelegatedChange({ target: null });
    c.onDelegatedKeydown({ target: makeTarget({ 'data-keydown': 'connectOnEnter' }), key: 'Enter' });
    c.onDelegatedKeydown({ target: null, key: 'a' });
    c.onDelegatedOver({ target: makeTarget({ 'data-hover': 'showProbeTip', 'data-idx': '0' }), clientX: 1, clientY: 1 });
    c.onDelegatedOver({ target: null });
    c.onDelegatedOut({ target: makeTarget({ 'data-hover': 'showProbeTip' }) });
    c.onDelegatedOut({ target: null });
  });
});

  test('log insertLogEntry, findLogBySeq, toggleLogEntry, renderLogStatus, renderLogDetails', () => {
    const c = loadClient();
    c.state.log.push({ seq: 1, dir: 'req', method: 'tools/list', time: new Date(), reqHeaders: { a: '1' }, headers: { b: '2' }, body: { ok: true }, sseEvents: 2, diag: { totalMs: 50 } });
    assert.equal(c.findLogBySeq(1).seq, 1);
    assert.equal(c.findLogBySeq(99), null);
    assert.equal(c.renderLogStatus({ dir: 'req' }), '');
    const list = c.document.getElementById('logList');
    let inserted = '';
    list.insertAdjacentHTML = (_, h) => { inserted = h; };
    list.children = [];
    c.insertLogEntry(c.state.log[0]);
    assert.match(inserted, /tools\/list/);
    const bodyEl = { hidden: true, loaded: false, getAttribute() { return this.loaded ? '1' : null; }, setAttribute() { this.loaded = true; }, insertAdjacentHTML(_, h) { this.html = h; } };
    c.toggleLogEntry(1, { nextElementSibling: bodyEl });
    assert.equal(bodyEl.hidden, false);
    assert.match(bodyEl.html, /Request Headers/);
  });

  test('servers openEditorForCurrent, saveServerFromModal, headers modal', () => {
    const c = loadClient();
    c.document.getElementById('urlInput').value = 'https://s.example/mcp';
    c.openEditorForCurrent();
    assert.equal(c.document.getElementById('modalUrl').value, 'https://s.example/mcp');
    c.document.getElementById('modalUrl').value = '';
    c.saveServerFromModal();
    c.document.getElementById('modalUrl').value = 'https://s.example/mcp';
    c.document.getElementById('modalHeaders').value = '{bad';
    c.saveServerFromModal();
    c.document.getElementById('modalHeaders').value = '{"X-A":"1"}';
    c.document.getElementById('modalName').value = 'S';
    c.saveServerFromModal();
    assert.equal(c.state.servers.length, 1);
    c.openEditorForCurrent();
    c.document.getElementById('modalName').value = 'S2';
    c.saveServerFromModal();
    assert.equal(c.state.servers[0].name, 'S2');
    c.openEditorNew();
    c.showHeadersModal();
    c.document.getElementById('headersText').value = '{bad';
    c.saveHeaders();
    c.document.getElementById('headersText').value = '{"X-B":"2"}';
    c.saveHeaders();
    assert.equal(c.state.headers['X-B'], '2');
    c.document.getElementById('headersText').value = '';
    c.saveHeaders();
    assert.deepEqual(Object.keys(c.state.headers), []);
  });

  test('util.js onAuthBroadcast, randomHex fallback, sendPopupResult BroadcastChannel, copyText/copyFromStore', () => {
    const c = loadClient();
    c.auth.pending = null;
    c.onAuthBroadcast({ data: { type: 'other' } });
    c.crypto = undefined;
    assert.equal(c.randomHex(4).length, 8);
    let posted = false;
    c.BroadcastChannel = function () { this.postMessage = () => { posted = true; }; this.close = () => {}; };
    assert.equal(c.sendPopupResult('?code=2'), true);
    assert.equal(posted, true);
    c.BroadcastChannel = undefined;
    assert.equal(c.sendPopupResult('?code=3'), false);
    c.state.drafts['tool-0'] = { lastReq: { a: 1 }, lastRes: { b: 2 } };
    c.copyFromStore('tool-0', 'req');
    c.copyFromStore('tool-0', 'res');
    c.copyFromStore('missing', 'req');
  });
