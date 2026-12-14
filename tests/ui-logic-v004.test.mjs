/**
 * v0.0.4 hardening unit tests (#71, #96): quote escaping, export URL sanitization,
 * defensive null property schemas, and no external Google Fonts in UI/CSP.
 */
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsOrder, assembleHtml } from '../src/ui/assemble.js';

const UI_JS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'js');
import { CONTENT_SECURITY_POLICY } from '../src/core/security-headers.js';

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
    Blob: function (parts) { this.parts = parts; },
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

describe('v0.0.4 hardening', () => {
  test('AC-SEC-HARDEN-03: Quotes escaped', () => {
    assert.equal(c.esc("'"), '&#39;');
    assert.equal(c.esc('a\'b"c<d>&'), 'a&#39;b&quot;c&lt;d&gt;&amp;');
  });

  test('AC-SEC-HARDEN-04: Export keeps no query', () => {
    let exported = '';
    c.Blob = function (parts) { exported = parts.join(''); };
    c.URL.createObjectURL = () => 'blob:test';
    c.URL.revokeObjectURL = () => {};
    c.state.serverUrl = 'https://user:secret@mcp.example/mcp?api_key=x#frag';
    c.diag.probes = [{ t: 1000, ok: true, status: 200, ms: 12, method: 'ping', source: 'probe', errorDetail: 'line1\nline2|pipe' }];
    c.exportReport();
    assert.equal(exported.includes('api_key=x'), false, 'query string leaked into export');
    assert.equal(exported.includes('secret'), false, 'userinfo leaked into export');
    assert.match(exported, /https:\/\/mcp\.example\/mcp/);
    assert.match(exported, /line1 line2\\\|pipe/);
  });

  test('null property schema does not crash tool rendering', () => {
    const html = c.renderToolDetail({ name: 't', inputSchema: { type: 'object', properties: { a: null } } }, 0);
    assert.match(html, /param-0-a/);
  });

  test('no Google Fonts in assembled HTML or CSP', () => {
    const html = assembleHtml();
    assert.equal(html.includes('@import url('), false);
    assert.ok(CONTENT_SECURITY_POLICY.includes("font-src 'none'"));
    assert.doesNotMatch(CONTENT_SECURITY_POLICY, /https:/);
  });

  test('AC-OPS-ERRORS-01: HTML from the proxy explained', async () => {
    c.fetch = async () => ({
      headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
      json: async () => { throw new Error('unexpected token <'); },
    });
    await assert.rejects(() => c.proxyFetch('https://mcp.example/mcp', {}), /Access session/i);
  });
});
