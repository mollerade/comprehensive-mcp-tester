/**
 * v0.0.5 operations & housekeeping tests (#98, #99, #101):
 * structured proxy log line, /healthz, SIGTERM drain, policy 403 hint, gzip.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { createServer } from '../src/hosts/node-server.js';
import { startMockServer } from './fixtures/mock-mcp-server.mjs';
import { proxyMcp } from '../src/core/proxy.js';

let mock;
before(async () => { mock = await startMockServer(); });
after(async () => { await mock.close(); });

test('AC-OPS-OBS-01: One log line per call', async () => {
  const lines = [];
  const srv = createServer({ allowedOrigins: '', allowedHosts: '', log: (l) => lines.push(l) });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const res = await fetch(base + '/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: mock.url,
        headers: { Authorization: 'Bearer super-secret-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'ping', id: 1, params: {} }),
        timeoutMs: 3000,
      }),
    });
    assert.equal(res.status, 200);
    assert.equal(lines.length, 1);
    assert.equal(lines[0].includes('super-secret-token'), false);
    const parsed = JSON.parse(lines[0]);
    for (const k of ['ts', 'reqId', 'targetOrigin', 'method', 'status', 'errorType', 'ttfbMs', 'totalMs', 'attempts', 'colo']) {
      assert.ok(k in parsed, 'missing log field: ' + k);
    }
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('AC-OPS-OBS-02: Health endpoint', async () => {
  const srv = createServer({ allowedOrigins: 'https://example.com', allowedHosts: '' });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const res = await fetch(base + '/healthz');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(typeof body.version === 'string' && body.version.length > 0);
    assert.equal(body.policy.split('\n')[0].trim(), 'Allowed targets: https://example.com');
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('AC-OPS-OBS-03: Graceful shutdown', async () => {
  const child = spawn(process.execPath, ['src/hosts/node-server.js'], {
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = await new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error('timeout starting server: ' + out)), 5000);
    child.stdout.on('data', (d) => {
      out += d;
      const m = /(http:\/\/127\.0\.0\.1:\d+)/.exec(out);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error('exited early: ' + code)); });
  });
  const exitP = new Promise((resolve) => child.on('exit', resolve));
  const slowRes = fetch(base + '/proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: mock.base + '/mcp?delay=200', body: JSON.stringify({ jsonrpc: '2.0', method: 'ping', id: 1 }), timeoutMs: 3000 }),
  });
  await new Promise((r) => setTimeout(r, 50));
  child.kill('SIGTERM');
  const res = await slowRes;
  assert.equal(res.status, 200);
  const code = await exitP;
  assert.equal(code, 0);
});

test('AC-OPS-ERRORS-02: 403 names the setting', async () => {
  const r = await proxyMcp(
    { url: 'https://blocked.example/mcp', body: '{}' },
    { fetch: async () => new Response('{}'), allowedOrigins: ['https://allowed.example'] }
  );
  assert.equal(r.status, 403);
  assert.match(r.json.error, /MCP_TESTER_ALLOWED_TARGETS/);
});

test('AC-OPS-HOUSE-01: Gzip when accepted', async () => {
  const srv = createServer({ allowedOrigins: '', allowedHosts: '' });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const res = await fetch(base + '/', { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-encoding'), 'gzip');
    const raw = Buffer.from(await res.arrayBuffer());
    const text = raw.toString('utf8').includes('MCP Tester') ? raw.toString('utf8') : gunzipSync(raw).toString('utf8');
    assert.match(text, /MCP Tester/);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('AC-OTEL-TRACE-02: Trace id in the host log', async () => {
  const lines = [];
  const srv = createServer({ allowedOrigins: '', allowedHosts: '', log: (l) => lines.push(l) });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
  try {
    const res = await fetch(base + '/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: mock.url,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'ping', id: 1, params: { _meta: { traceparent: `00-${traceId}-00f067aa0ba902b7-01` } } }),
        timeoutMs: 3000,
      }),
    });
    assert.equal(res.status, 200);
    const parsed = JSON.parse(lines[0]);
    assert.equal(parsed.traceId, traceId);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});
