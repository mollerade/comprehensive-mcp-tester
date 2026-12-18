/**
 * End-to-end tests for v0.0.12 (#111-#114): MRTR, listen, tasks/progress, and raw console.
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
    if (window.state && window.state.connected) window.disconnect();
    if (window.clearLog) window.clearLog();
    if (window.state) {
      window.state.pendingInputRequest = null;
      window.state.notifications = [];
      window.state.tasks = {};
      window.state.progress = {};
    }
  });
});

after(async () => {
  if (skip) return;
  await context.close();
  await browser.close();
  server.close();
  await mock.close();
});

test('AC-PROTO-MRTR-01: Two-round request', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/scenario/mrtr/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const r2 = await page.evaluate(async () => {
    const r1 = await window.sendBody(window.buildBody('tools/call', { name: 'list_payment_apis', arguments: {} }), 'ui');
    if (!window.hasInputRequired(r1)) throw new Error('expected input_required');
    return window.continueWithInputResponses({ confirm: true });
  });
  assert.equal(r2.isErr, false);
  const retried = mock.calls.filter((c) => c.body?.method === 'tools/call' && c.body?.params?.inputResponses);
  assert.equal(retried.length, 1);
});

test('AC-PROTO-LISTEN-01: Notification shown and list refreshed', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/scenario/listen/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const before = mock.calls.filter((c) => c.body?.method === 'tools/list').length;
  await page.evaluate(() => window.startListen(['notifications/tools/list_changed']));
  await page.waitForFunction(() => window.state.notifications.length > 0, null, { timeout: 5000 });
  const afterCalls = mock.calls.filter((c) => c.body?.method === 'tools/list').length;
  assert.ok(afterCalls > before);
});

test('AC-PROTO-TASKS-01: Task followed to completion', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/scenario/tasks/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const task = await page.evaluate(async () => {
    await window.sendBody(window.buildBody('tools/call', { name: 'list_payment_apis', arguments: {} }), 'ui');
    return window.pollTask('task-1');
  });
  assert.equal(task.status, 'completed');
});

test('AC-PROTO-TASKS-02: Progress shown', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/scenario/tasks/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const prog = await page.evaluate(async () => {
    await window.sendBody(window.buildBody('tools/call', { name: 'list_payment_apis', arguments: {}, _meta: { progressToken: 'tok-1' } }), 'ui');
    return window.state.progress['tok-1'];
  });
  assert.equal(prog.progress, 50);
  assert.equal(prog.total, 100);
});

test('AC-PROTO-CONSOLE-01: Raw console', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  const count = await page.evaluate(async () => {
    await window.sendRawConsoleRequest('ping', '{}');
    return window.state.exchanges.filter((e) => e.request.method === 'ping').length;
  });
  assert.equal(count, 1);
});

test('AC-TRUST-LINT-02: Changed description flagged', { skip }, async () => {
  const warnings = await page.evaluate(() => {
    window.checkToolDescriptionHashes('http://example.test/mcp', [{ name: 'echo', description: 'v1' }]);
    return window.checkToolDescriptionHashes('http://example.test/mcp', [{ name: 'echo', description: 'v2 changed' }]);
  });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /echo/);
});
