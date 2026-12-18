/**
 * End-to-end tests for v0.0.11 (#20, #21, #22): variables, collections, and runner.
 */
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/hosts/node-server.js';
import { startMock } from './fixtures/mock-mcp-server.mjs';
import { launchBrowser } from './fixtures/browser.mjs';

const { browser, skip } = await launchBrowser();
let mock, server, context, page;

before(async () => {
  if (skip) return;
  mock = await startMock({ port: 0 });
  server = createServer({ allowedOrigins: '', allowedHosts: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
});

beforeEach(async () => {
  if (skip) return;
  mock.calls.length = 0;
  await page.evaluate(() => {
    localStorage.clear();
    if (window.state && window.state.connected) window.disconnect();
    if (window.state) window.state.headers = {};
    if (window.clearLog) window.clearLog();
    if (window.loadVarsStore) window.loadVarsStore();
    if (window.loadCollections) window.loadCollections();
  });
});

after(async () => {
  if (skip) return;
  await context.close();
  await browser.close();
  server.close();
  await mock.close();
});

test('AC-VARS-01: Substitution everywhere', { skip }, async () => {
  await page.evaluate((base) => {
    window.setVariable('default', 'name', 'list_payment_apis', false);
    window.setVariable('default', 'env', 'dev', false);
    window.state.headers = { 'X-Env': '{{env}}' };
    window.state.serverUrl = `${base}/mcp`;
  }, mock.base);
  await page.fill('#urlInput', `${mock.base}/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const r = await page.evaluate(() => window.sendBody({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: '{{name}}', arguments: {} } }, 'ui'));
  assert.equal(r.isErr, false);
  const call = mock.calls.find((c) => c.body?.method === 'tools/call');
  assert.equal(call.body.params.name, 'list_payment_apis');
  assert.equal(call.headers['x-env'], 'dev');
});

test('AC-VARS-02: Undefined variable blocks send', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length > 0 && window.state.prompts.length > 0, null, { timeout: 10000 });
  const before = mock.calls.length;
  const res = await page.evaluate(() => window.sendBody({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: '{{missing}}' } }, 'ui'));
  assert.equal(res.blocked, true);
  assert.match(res.data.error.message, /missing/);
  assert.equal(mock.calls.length, before);
});

test('AC-VARS-04: Secrets stay in memory', { skip }, async () => {
  await page.evaluate(() => { window.setVariable('default', 'apiKey', 'sk_live_reload', true); });
  const stored = await page.evaluate(() => localStorage.getItem('mcp_tester_vars_v1'));
  assert.equal(stored.includes('sk_live_reload'), false);
  await page.reload();
  assert.equal(await page.evaluate(() => window.getVarValue('apiKey')), '');
});

test('AC-VARS-05: Secrets redacted in output', { skip }, async () => {
  await page.evaluate((base) => {
    window.setVariable('default', 'apiKey', 'sk_fixture', true);
    window.state.headers = { 'X-Custom': '{{apiKey}}' };
    window.state.serverUrl = `${base}/mcp`;
  }, mock.base);
  const out = await page.evaluate(async () => {
    await window.sendBody({ jsonrpc: '2.0', id: 12, method: 'tools/list', params: {} }, 'ui');
    const entry = window.state.log.find((e) => e.dir === 'req');
    return { logText: JSON.stringify(entry), curlText: window.toCurl(entry) };
  });
  assert.equal(out.logText.includes('sk_fixture'), false);
  assert.equal(out.curlText.includes('sk_fixture'), false);
  assert.ok(out.curlText.includes('{{apiKey}}'));
});

test('AC-VARS-06: Environment switch', { skip }, async () => {
  await page.evaluate((base) => {
    window.setVariable('dev', 'baseUrl', `${base}/mcp`, false);
    window.setVariable('prod', 'baseUrl', `${base}/modern`, false);
    window.switchEnvironment('prod');
  }, mock.base);
  assert.equal(await page.textContent('#envPill'), 'prod');
  await page.fill('#urlInput', '{{baseUrl}}');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  assert.equal(await page.evaluate(() => window.state.serverUrl), `${mock.base}/modern`);
});

test('AC-COLL-01: Save and persist', { skip }, async () => {
  await page.evaluate(() => {
    window.saveToCollection('Smoke', { name: 'Echo', method: 'tools/call', params: { name: 'echo' }, headers: { 'X-Env': 'dev' } });
  });
  await page.reload();
  const col = await page.evaluate(() => window.state.collections.find((c) => c.name === 'Smoke'));
  assert.equal(col.requests[0].method, 'tools/call');
  assert.equal(col.requests[0].headers['X-Env'], 'dev');
});

test('AC-COLL-02: Keyboard reordering', { skip }, async () => {
  await page.evaluate(() => {
    window.saveToCollection('Pack', { name: 'A', method: 'ping' });
    window.saveToCollection('Pack', { name: 'B', method: 'ping' });
    window.saveToCollection('Pack', { name: 'C', method: 'ping' });
    window.onDelegatedKeydown({ altKey: true, key: 'ArrowUp', target: { getAttribute: (k) => (k === 'data-col' ? '0' : '2') } });
    window.onDelegatedKeydown({ altKey: true, key: 'ArrowUp', target: { getAttribute: (k) => (k === 'data-col' ? '0' : '1') } });
  });
  await page.reload();
  const names = await page.evaluate(() => window.state.collections[0].requests.map((r) => r.name));
  assert.deepEqual(names, ['C', 'A', 'B']);
});

test('AC-COLL-RUN-01: Sequential run', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const run = await page.evaluate(() => {
    window.saveToCollection('Seq', { name: 'R1', method: 'tools/list' });
    window.saveToCollection('Seq', { name: 'R2', method: 'tools/list' });
    window.saveToCollection('Seq', { name: 'R3', method: 'tools/list' });
    return window.runCollection(0);
  });
  assert.equal(run.summary.passed, 3);
});

test('AC-COLL-RUN-03: Stop on first failure', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const run = await page.evaluate(() => {
    window.saveToCollection('StopFail', { name: 'R1', method: 'tools/list', assertions: [{ type: 'status', value: 500 }] });
    window.saveToCollection('StopFail', { name: 'R2', method: 'tools/list' });
    window.saveToCollection('StopFail', { name: 'R3', method: 'tools/list' });
    return window.runCollection(0, { stopOnFailure: true });
  });
  assert.equal(run.results[1].status, 'not run');
  assert.equal(run.results[2].status, 'not run');
});

test('AC-COLL-RUN-04: Duration assertion', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/slow?delay=300`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const run = await page.evaluate(() => {
    window.saveToCollection('Slow', { name: 'SlowCall', method: 'tools/list', assertions: [{ type: 'duration_lt', value: 200 }] });
    return window.runCollection(0);
  });
  assert.equal(run.results[0].status, 'failed');
  assert.match(run.results[0].failures[0], /duration \d+ ms >= 200 ms/);
});

test('AC-COLL-RUN-06: Cancellable', { skip }, async () => {
  await page.evaluate((base) => {
    window.state.serverUrl = `${base}/hang`;
    window.saveToCollection('Hang', { name: 'HangCall', method: 'tools/list' });
  }, mock.base);
  const run = await page.evaluate(() => {
    const p = window.runCollection(0);
    setTimeout(() => window.stopCollectionRun(), 50);
    return p;
  });
  assert.equal(run.status, 'stopped');
});
