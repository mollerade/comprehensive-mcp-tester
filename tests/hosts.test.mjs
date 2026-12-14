/**
 * Host adapters: the built Cloudflare bundles and the local Node server.
 */
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { writeFileSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, cpSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build, platformViolations } from '../scripts/build.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
import { assembleHtml } from '../src/ui/assemble.js';
import { createServer } from '../src/hosts/node-server.js';
import { startMockServer } from './fixtures/mock-mcp-server.mjs';
import { parseConfig } from '../src/core/config.js';
import { proxyMcp } from '../src/core/proxy.js';

let mock;
before(async () => { mock = await startMockServer(); });
after(async () => { await mock.close(); });

const initPayload = (url) => JSON.stringify({
  url, timeoutMs: 3000,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
  body: JSON.stringify({ jsonrpc: '2.0', method: 'initialize', id: 1, params: {} }),
});

describe('Cloudflare Service Worker bundle (dist/worker.js)', () => {
  let handler;
  const load = (globals = {}) => {
    const { sw } = build({ write: false });
    const ctx = vm.createContext({
      addEventListener: (type, fn) => { if (type === 'fetch') handler = fn; },
      Request, Response, Headers, URL, fetch, AbortController, TextDecoder, setTimeout, clearTimeout, Date, JSON, console,
      ...globals,
    });
    vm.runInContext(sw, ctx, { filename: 'worker.js' });
  };
  const dispatch = (request) => new Promise((resolve) => handler({ request, respondWith: (p) => resolve(p) }));

  test('registers a fetch handler and serves the UI at /', async () => {
    load();
    const res = await dispatch(new Request('https://w.dev/'));
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.equal(await res.text(), assembleHtml());
  });

  test('POST /proxy reaches an MCP server', async () => {
    load();
    const res = await dispatch(new Request('https://w.dev/proxy', { method: 'POST', body: initPayload(mock.url) }));
    const env = await res.json();
    assert.equal(env.status, 200);
    assert.ok(env.headers['mcp-session-id']);
    assert.equal(res.headers.get('access-control-allow-origin'), null, 'no CORS grants');
  });

  test('security: foreign Origin on /proxy → 403; same origin accepted', async () => {
    load();
    const foreign = await dispatch(new Request('https://w.dev/proxy', { method: 'POST', body: initPayload(mock.url), headers: { Origin: 'https://evil.example' } }));
    assert.equal(foreign.status, 403);
    const same = await dispatch(new Request('https://w.dev/proxy', { method: 'POST', body: initPayload(mock.url), headers: { Origin: 'https://w.dev' } }));
    assert.equal(same.status, 200);
  });

  test('OAuth: callback serves the UI; client metadata document names this origin', async () => {
    load();
    const cb = await dispatch(new Request('https://w.dev/oauth/callback?code=x&state=y'));
    assert.equal(await cb.text(), assembleHtml());
    const doc = await (await dispatch(new Request('https://w.dev/oauth/client-metadata.json'))).json();
    assert.equal(doc.client_id, 'https://w.dev/oauth/client-metadata.json');
    assert.deepEqual(doc.redirect_uris, ['https://w.dev/oauth/callback']);
    assert.equal(doc.token_endpoint_auth_method, 'none');
  });

  test('invalid JSON → 400, unknown path → 404, OPTIONS → 204', async () => {
    load();
    assert.equal((await dispatch(new Request('https://w.dev/proxy', { method: 'POST', body: '{nope' }))).status, 400);
    assert.equal((await dispatch(new Request('https://w.dev/nope'))).status, 404);
    assert.equal((await dispatch(new Request('https://w.dev/proxy', { method: 'OPTIONS' }))).status, 204);
  });

  test('ALLOWED_ORIGINS global restricts targets', async () => {
    load({ ALLOWED_ORIGINS: 'developer.hsbc.com' });
    const res = await dispatch(new Request('https://w.dev/proxy', { method: 'POST', body: initPayload(mock.url) }));
    assert.equal(res.status, 403);
  });
});

describe('Cloudflare module bundle (dist/worker.mjs)', () => {
  test('default export fetch() serves UI and proxies, honouring env.ALLOWED_ORIGINS', async () => {
    const { mod } = build({ write: false });
    const file = join(mkdtempSync(join(tmpdir(), 'mcpt-')), 'worker.mjs');
    writeFileSync(file, mod);
    const worker = (await import(pathToFileURL(file).href)).default;
    const page = await worker.fetch(new Request('https://w.dev/'), {});
    assert.equal(await page.text(), assembleHtml());
    const ok = await worker.fetch(new Request('https://w.dev/proxy', { method: 'POST', body: initPayload(mock.url) }), {});
    assert.equal((await ok.json()).status, 200);
    const blocked = await worker.fetch(new Request('https://w.dev/proxy', { method: 'POST', body: initPayload(mock.url) }), { ALLOWED_ORIGINS: 'x.com' });
    assert.equal(blocked.status, 403);
  });
});

describe('Local Node server', () => {
  let server, base;
  before(async () => {
    server = createServer({ allowedOrigins: '', allowedHosts: '' });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }));

  const post = (body, headers = {}) => fetch(base + '/proxy', {
    method: 'POST', body, headers: { 'Content-Type': 'application/json', ...headers },
  });

  test('serves the assembled UI with no-store', async () => {
    const res = await fetch(base + '/');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(await res.text(), assembleHtml());
  });

  test('proxies to an MCP server and reports colo "local"', async () => {
    const env = await (await post(initPayload(mock.url))).json();
    assert.equal(env.status, 200);
    assert.equal(env.diag.colo, 'local');
  });

  test('same-origin Origin header is accepted', async () => {
    const res = await post(initPayload(mock.url), { Origin: base });
    assert.equal(res.status, 200);
  });

  test('security: foreign Origin → 403', async () => {
    const res = await post(initPayload(mock.url), { Origin: 'https://evil.example' });
    assert.equal(res.status, 403);
  });

  test('security: non-JSON content type → 415 (blocks simple cross-site form posts)', async () => {
    const res = await fetch(base + '/proxy', { method: 'POST', body: initPayload(mock.url), headers: { 'Content-Type': 'text/plain' } });
    assert.equal(res.status, 415);
  });

  test('security: unrecognised Host header → 421 (DNS rebinding)', async () => {
    const http = await import('node:http');
    const status = await new Promise((resolve, reject) => {
      const req = http.request(base + '/', { headers: { Host: 'attacker.example:8787' } }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject); req.end();
    });
    assert.equal(status, 421);
  });

  test('OAuth: callback serves the UI; client metadata document names this origin', async () => {
    assert.equal(await (await fetch(base + '/oauth/callback?code=x')).text(), assembleHtml());
    const doc = await (await fetch(base + '/oauth/client-metadata.json')).json();
    assert.equal(doc.client_id, base + '/oauth/client-metadata.json');
    assert.deepEqual(doc.redirect_uris, [base + '/oauth/callback']);
  });

  test('security: preflight gets no CORS grant', async () => {
    const res = await fetch(base + '/proxy', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });

  test('oversized body → 413; invalid JSON → 400; unknown path → 404', async () => {
    assert.equal((await post('x'.repeat(1024 * 1024 + 10))).status, 413);
    assert.equal((await post('{nope')).status, 400);
    assert.equal((await fetch(base + '/nope')).status, 404);
  });

  test('extra allowed hosts can be configured', async () => {
    const s2 = createServer({ allowedHosts: 'mcp-tester.internal' });
    await new Promise((r) => s2.listen(0, '127.0.0.1', r));
    const http = await import('node:http');
    const status = await new Promise((resolve, reject) => {
      const req = http.request(`http://127.0.0.1:${s2.address().port}/`, { headers: { Host: 'mcp-tester.internal:8787' } }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject); req.end();
    });
    await new Promise((r) => s2.close(r));
    assert.equal(status, 200);
  });
});

test('AC-SPEC-ENGINE-07: platform-free', () => {
  assert.deepEqual(platformViolations(join(ROOT_DIR, 'src', 'core')), []);
  assert.doesNotThrow(() => build({ write: false }));

  const dir = mkdtempSync(join(tmpdir(), 'core-'));
  try {
    mkdirSync(join(dir, 'compliance'));
    writeFileSync(join(dir, 'compliance', 'bad.js'), "import { readFileSync } from 'node:fs';\n");
    writeFileSync(join(dir, 'worker-only.js'), 'const r = new HTMLRewriter();\n');
    const found = platformViolations(dir).join('\n');
    assert.match(found, /bad\.js: imports a node: module/);
    assert.match(found, /worker-only\.js: uses a Cloudflare-only API/);
    assert.throws(() => build({ write: false, coreDir: dir }), /src\/core must stay platform-free/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the compliance engine runs unchanged inside the Worker bundle', () => {
  const { sw } = build({ write: false });
  const ctx = vm.createContext({ addEventListener: () => {}, Request, Response, Headers, URL, fetch, AbortController, setTimeout, clearTimeout, Date, JSON, console });
  vm.runInContext(sw, ctx, { filename: 'worker.js' });
  const report = vm.runInContext("runCompliance(COMPLIANCE_CATALOGUE, { claimedVersion: '2099-01-01' })", ctx);
  assert.equal(report.bestEffort, true);
  assert.equal(report.verdict, 'warn');
  assert.equal(report.results.find((r) => r.id === 'MCP-VER-001').status, 'warn');
});

/** Run node-server.js from `serverPath` with PORT=0; resolves with its announced URL */
function runServer(serverPath) {
  const child = spawn(process.execPath, [serverPath], { env: { ...process.env, PORT: '0', HOST: '127.0.0.1' } });
  return new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('no startup line: ' + out)); }, 10000);
    child.stdout.on('data', (c) => {
      out += c;
      const m = /running at (http:\/\/\S+)/.exec(out);
      if (m) { clearTimeout(timer); resolve({ child, url: m[1] }); }
    });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error('server exited ' + code + ' without starting: ' + (out || '(no output)'))); });
  });
}

test('the local server starts when run through a symlinked path, and announces its real port', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'symlinked-'));
  try {
    cpSync(join(ROOT_DIR, 'src'), join(dir, 'real', 'src'), { recursive: true });
    cpSync(join(ROOT_DIR, 'package.json'), join(dir, 'real', 'package.json'));
    symlinkSync(join(dir, 'real'), join(dir, 'link'), 'dir');
    const { child, url } = await runServer(join(dir, 'link', 'src', 'hosts', 'node-server.js'));
    try {
      assert.doesNotMatch(url, /:0$/, 'announced port 0 instead of the bound port');
      assert.equal((await fetch(url + '/')).status, 200);
    } finally {
      child.kill();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('AC-SEC-CSP-01: both hosts send the policy', async () => {
  const required = ["connect-src 'self'", "frame-ancestors 'none'", "default-src 'none'", "base-uri 'none'", "form-action 'self'"];
  const check = (where, headers) => {
    const csp = headers.get('content-security-policy');
    assert.ok(csp, where + ' sends no Content-Security-Policy');
    for (const d of required) assert.ok(csp.split(/;\s*/).includes(d), where + ' policy lacks ' + d + ': ' + csp);
  };

  // Cloudflare bundle, executed as built
  let handler;
  const ctx = vm.createContext({ addEventListener: (t, fn) => { if (t === 'fetch') handler = fn; }, Request, Response, Headers, URL, fetch, AbortController, setTimeout, clearTimeout, Date, JSON, console });
  vm.runInContext(build({ write: false }).sw, ctx, { filename: 'worker.js' });
  for (const path of ['/', '/oauth/callback']) {
    const res = await new Promise((resolve) => handler({ request: new Request('https://tester.example' + path), respondWith: resolve }));
    check('worker ' + path, res.headers);
  }

  // Local Node server
  const server = createServer({ allowedOrigins: '', allowedHosts: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    for (const path of ['/', '/oauth/callback']) {
      const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
      check('node ' + path, res.headers);
    }
  } finally {
    await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  }
});

// ── Invalid headers and internal errors (#87) ─────────────────────────────

const withHeaders = (headers) => JSON.stringify({ url: 'https://mcp.example/mcp', headers, body: '{}' });

test('AC-PROXY-HDR-01: bad name gives 400', async () => {
  let handler;
  const { sw } = build({ write: false });
  vm.runInContext(sw, vm.createContext({
    addEventListener: (t, fn) => { handler = fn; }, Request, Response, Headers, URL, fetch, AbortController, TextDecoder, setTimeout, clearTimeout, Date, JSON, console,
  }), { filename: 'worker.js' });
  const worker = (body) => new Promise((resolve) => handler({ request: new Request('https://w.dev/proxy', { method: 'POST', body }), respondWith: resolve }));

  const server = createServer({ allowedOrigins: '', allowedHosts: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const node = (body) => fetch(`http://127.0.0.1:${server.address().port}/proxy`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
  try {
    for (const host of [worker, node]) {
      const res = await host(withHeaders({ 'bad name': 'x' }));
      assert.equal(res.status, 400);
      assert.match((await res.json()).error, /header name "bad name"/);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});

test('AC-PROXY-HDR-02: Worker never throws', async () => {
  let handler;
  const { sw } = build({ write: false });
  const errors = [];
  const Broken = function () { throw new Error('boom'); };
  vm.runInContext(sw, vm.createContext({
    addEventListener: (t, fn) => { handler = fn; }, Request, Response, Headers: Broken, URL, fetch, AbortController, TextDecoder, setTimeout, clearTimeout, Date, JSON,
    console: { error: (...a) => errors.push(a) },
  }), { filename: 'worker.js' });
  const res = await new Promise((resolve, reject) => {
    try { handler({ request: new Request('https://w.dev/proxy', { method: 'POST', body: withHeaders({ a: '1' }) }), respondWith: (p) => Promise.resolve(p).then(resolve, reject) }); }
    catch (e) { reject(e); }
  });
  assert.equal(res.status, 500);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await res.json(), { error: 'Internal error' }, 'no detail leaks to the caller');
  assert.equal(errors.length, 1, 'the detail goes to the Worker log');
});

// ── Cancellation reaches the origin (#86) ─────────────────────────────────

/** An origin that accepts connections and never answers; records when each socket closes. */
async function hangingOrigin() {
  const http = await import('node:http');
  const closed = [];
  const server = http.createServer(() => {});
  server.on('connection', (s) => s.on('close', () => closed.push(Date.now())));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/mcp`, closed, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

async function closedWithin(origin, since, ms) {
  while (Date.now() - since < ms) {
    if (origin.closed.length) return origin.closed[0] - since;
    await new Promise((r) => setTimeout(r, 10));
  }
  return null;
}

test('AC-PROXY-CANCEL-01: hosts stop the upstream fetch', async () => {
  const payload = (url) => JSON.stringify({ url, timeoutMs: 60000, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'x' } }) });

  // Local server: the browser's request goes away
  const origin = await hangingOrigin();
  const server = createServer({ allowedOrigins: '', allowedHosts: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const client = new AbortController();
    const res = fetch(`http://127.0.0.1:${server.address().port}/proxy`, { method: 'POST', body: payload(origin.url), headers: { 'Content-Type': 'application/json' }, signal: client.signal });
    await new Promise((r) => setTimeout(r, 100));
    client.abort();
    const abortedAt = Date.now();
    await res.catch(() => {});
    const took = await closedWithin(origin, abortedAt, 500);
    assert.notEqual(took, null, 'local server: the origin socket is still open 500 ms after the client left');
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    await origin.close();
  }

  // Worker: request.signal aborts
  const origin2 = await hangingOrigin();
  try {
    let handler;
    vm.runInContext(build({ write: false }).sw, vm.createContext({
      addEventListener: (t, fn) => { handler = fn; }, Request, Response, Headers, URL, fetch, AbortController, TextDecoder, setTimeout, clearTimeout, Date, JSON, console,
    }), { filename: 'worker.js' });
    const client = new AbortController();
    const pending = new Promise((resolve) => handler({ request: new Request('https://w.dev/proxy', { method: 'POST', body: payload(origin2.url), signal: client.signal }), respondWith: resolve }));
    await new Promise((r) => setTimeout(r, 100));
    client.abort();
    const abortedAt = Date.now();
    const took = await closedWithin(origin2, abortedAt, 500);
    assert.notEqual(took, null, 'Worker: the origin socket is still open 500 ms after the client left');
    const env = await (await pending).json();
    assert.equal(env.diag.errorType, 'cancelled');
  } finally {
    await origin2.close();
  }
});

// ── Operator configuration (#88) ──────────────────────────────────────────

const SERVER = join(ROOT_DIR, 'src', 'hosts', 'node-server.js');

/** Runs the local server with `env` until it prints its startup line or exits → { code, out, err } */
function startWith(env, args = []) {
  const child = spawn(process.execPath, [SERVER, ...args], { env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1', ...env } });
  let out = '', err = '';
  child.stdout.on('data', (c) => { out += c; });
  child.stderr.on('data', (c) => { err += c; });
  return new Promise((resolve) => {
    const done = (code) => { clearInterval(poll); child.kill(); resolve({ code, out, err }); };
    const poll = setInterval(() => { if (/Limits:.*\n/.test(out)) done(null); }, 20);
    child.on('exit', (code) => done(code));
  });
}

test('AC-OPS-CONFIG-01: invalid settings fail fast', async () => {
  const r = await startWith({ MCP_TESTER_ALLOWED_TARGETS: 'not a url' });
  assert.notEqual(r.code, 0);
  assert.notEqual(r.code, null, 'the server started anyway');
  assert.match(r.err, /MCP_TESTER_ALLOWED_TARGETS/);
  assert.match(r.err, /"not a url"/);
  const limit = await startWith({ MCP_TESTER_MAX_RETRIES: '9' });
  assert.notEqual(limit.code, null);
  assert.match(limit.err, /MCP_TESTER_MAX_RETRIES/);
});

test('AC-OPS-CONFIG-02: the old name still works, with a warning', async () => {
  const r = await startWith({ ALLOWED_ORIGINS: 'example.com' });
  assert.equal(r.code, null, 'the server starts: ' + r.err);
  assert.match(r.err, /ALLOWED_ORIGINS is deprecated.*MCP_TESTER_ALLOWED_TARGETS/);
  const { config } = parseConfig({ ALLOWED_ORIGINS: 'example.com' });
  const fake = async () => new Response('{}');
  const allowed = await proxyMcp({ url: 'https://example.com/mcp', body: '{}' }, { fetch: fake, allowedOrigins: config.allowedTargets });
  assert.equal(allowed.json.status, 200);
  const other = await proxyMcp({ url: 'https://other.example/mcp', body: '{}' }, { fetch: fake, allowedOrigins: config.allowedTargets });
  assert.equal(other.status, 403);
});

test('AC-OPS-CONFIG-03: effective policy printed', async () => {
  const open = await startWith({});
  assert.match(open.out, /Allowed targets: +any/);
  assert.match(open.out, /Limits: +timeout up to 120000 ms, retries up to 3, responses up to 8388608 bytes/);
  assert.match(open.out, /Bind: +127\.0\.0\.1:\d+ \(loopback only\)/);
  const strict = await startWith({ MCP_TESTER_ALLOWED_TARGETS: 'https://developer.hsbc.com, https://auth.example:8443', MCP_TESTER_MAX_TIMEOUT_MS: '30000', HOST: '0.0.0.0' });
  assert.match(strict.out, /Allowed targets: +https:\/\/developer\.hsbc\.com, https:\/\/auth\.example:8443/);
  assert.match(strict.out, /timeout up to 30000 ms/);
  assert.match(strict.out, /Bind: +0\.0\.0\.0:\d+ \(all interfaces/);
  const help = await startWith({}, ['--help']);
  assert.equal(help.code, 0);
  for (const v of ['MCP_TESTER_ALLOWED_TARGETS', 'MCP_TESTER_MAX_TIMEOUT_MS', 'MCP_TESTER_MAX_RETRIES', 'MCP_TESTER_MAX_RESPONSE_BYTES', 'PORT', 'HOST']) assert.match(help.out, new RegExp(v));
});

test('Worker: settings are validated, and a bad one is named in a JSON 500 on /proxy', async () => {
  let handler;
  vm.runInContext(build({ write: false }).sw, vm.createContext({
    addEventListener: (t, fn) => { handler = fn; }, Request, Response, Headers, URL, fetch, AbortController, TextDecoder, setTimeout, clearTimeout, Date, JSON, console,
    MCP_TESTER_ALLOWED_TARGETS: 'ftp://files.example',
  }), { filename: 'worker.js' });
  const res = await new Promise((resolve) => handler({ request: new Request('https://w.dev/proxy', { method: 'POST', body: initPayload(mock.url) }), respondWith: resolve }));
  assert.equal(res.status, 500);
  assert.match((await res.json()).error, /MCP_TESTER_ALLOWED_TARGETS.*ftp:\/\/files\.example/);
  const { mod } = build({ write: false });
  const file = join(mkdtempSync(join(tmpdir(), 'mcpt-')), 'worker.mjs');
  writeFileSync(file, mod);
  const worker = (await import(pathToFileURL(file).href)).default;
  const blocked = await worker.fetch(new Request('https://w.dev/proxy', { method: 'POST', body: initPayload(mock.url) }), { MCP_TESTER_ALLOWED_TARGETS: 'https://x.com' });
  assert.equal(blocked.status, 403);
});

test('AC-SEC-HARDEN-01: Same headers everywhere', async () => {
  const expected = ['x-content-type-options', 'referrer-policy', 'permissions-policy', 'cache-control'];
  const srv = createServer({ allowedOrigins: '', allowedHosts: '' });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const nodeBase = `http://127.0.0.1:${srv.address().port}`;
  try {
    for (const path of ['/', '/oauth/callback', '/oauth/client-metadata.json', '/missing']) {
      const nr = await fetch(nodeBase + path);
      for (const h of expected) assert.ok(nr.headers.get(h), 'Node ' + path + ' missing ' + h);
    }
    const np = await fetch(nodeBase + '/proxy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    for (const h of expected) assert.ok(np.headers.get(h), 'Node /proxy missing ' + h);
  } finally {
    await new Promise((r) => srv.close(r));
  }

  let handler;
  vm.runInContext(build({ write: false }).sw, vm.createContext({
    addEventListener: (t, fn) => { handler = fn; }, Request, Response, Headers, URL, fetch, AbortController, TextDecoder, setTimeout, clearTimeout, Date, JSON, console,
  }), { filename: 'worker.js' });
  for (const path of ['/', '/oauth/callback', '/oauth/client-metadata.json', '/missing']) {
    const wr = await new Promise((resolve) => handler({ request: new Request('https://w.dev' + path), respondWith: resolve }));
    for (const h of expected) assert.ok(wr.headers.get(h), 'Worker ' + path + ' missing ' + h);
  }
  const wp = await new Promise((resolve) => handler({ request: new Request('https://w.dev/proxy', { method: 'POST', body: '{}' }), respondWith: resolve }));
  for (const h of expected) assert.ok(wp.headers.get(h), 'Worker /proxy missing ' + h);
});
