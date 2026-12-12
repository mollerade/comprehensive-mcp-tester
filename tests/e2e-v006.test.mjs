/**
 * End-to-end tests for v0.0.6 (#102): request headers recorded on exchanges.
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
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => {
    if (window.state && window.state.connected) window.disconnect();
    if (window.clearLog) window.clearLog();
    if (window.state) window.state.exchanges = [];
    if (window.switchTab) window.switchTab('tools');
  });
});

after(async () => {
  if (skip) return;
  await browser.close();
  await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  await mock.close();
});

test('AC-SPEC-RECORD-01: Request headers visible', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/modern');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length > 0, null, { timeout: 5000 });
  await page.locator('.item-card-header').first().click();
  await page.click('#invoke-0');
  await page.waitForFunction(() => window.state.exchanges.some((e) => e.request.method === 'tools/call'), null, { timeout: 5000 });
  const reqHeaders = await page.evaluate(() => window.state.exchanges.find((e) => e.request.method === 'tools/call').request.headers);
  assert.ok(reqHeaders['MCP-Protocol-Version']);
  assert.equal(reqHeaders['Mcp-Method'], 'tools/call');
  assert.ok(reqHeaders['Mcp-Name']);
});
