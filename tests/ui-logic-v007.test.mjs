/**
 * v0.0.7 client logic tests (#45): step-up scope union on 403 insufficient_scope.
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

describe('v0.0.7 client logic', () => {
  test('AC-AUTH-STEPUP-01: Step-up uses the union of scopes', () => {
    assert.equal(c.unionScopes('mcp:read', 'mcp:read mcp:write'), 'mcp:read mcp:write');
    c.state.serverUrl = 'https://mcp.example/mcp';
    c.auth.token = { access_token: 'tok-1', scope: 'mcp:read' };
    c.auth.scope = 'mcp:read';
    c.noteAuthChallenge(403, 'Bearer error="insufficient_scope", scope="mcp:write mcp:admin"');
    assert.equal(c.auth.scope, 'mcp:read mcp:write mcp:admin');
    assert.equal(c.auth.stepUpNeeded, true);
  });
});
