/**
 * End-to-end tests for v0.0.9 (#14, #15, #16): hints, flow diagram, and Mermaid export.
 */
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from '../src/hosts/node-server.js';
import { startMock } from './fixtures/mock-mcp-server.mjs';
import { launchBrowser } from './fixtures/browser.mjs';

const PKG_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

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
  await page.evaluate(() => {
    if (window.state && window.state.connected) window.disconnect();
    if (window.clearLog) window.clearLog();
    if (window.state) window.state.dismissedHints = {};
    if (window.switchTab) window.switchTab('tools');
  });
});

after(async () => {
  if (skip) return;
  await context.close();
  await browser.close();
  server.close();
  await mock.close();
});

test('AC-DIAG-HINTS-03: Allowlist hint names the variable', { skip }, async () => {
  const detail = await page.evaluate(() => {
    const h = window.hintsFor({ dir: 'err', diag: { ok: false, errorType: 'policy', errorDetail: 'blocked by ALLOWED_ORIGINS' } }, { serverUrl: 'http://127.0.0.1:8788/mcp' });
    return h[0] ? h[0].detail : '';
  });
  assert.match(detail, /ALLOWED_ORIGINS/);
  assert.match(detail, /127\.0\.0\.1/);
});

test('AC-DIAG-HINTS-04: SSO interstitial detected', { skip }, async () => {
  const h = await page.evaluate(() => window.hintsFor({ dir: 'res', httpStatus: 200, headers: { 'content-type': 'text/html' }, body: '<html>SSO</html>' }, {}));
  assert.equal(h[0].id, 'HINT-RESP-001');
  assert.match(h[0].detail, /HTML/);
});

test('AC-DIAG-HINTS-05: Expired session hint', { skip }, async () => {
  const h = await page.evaluate(() => window.hintsFor({ dir: 'err', httpStatus: 404, headers: {} }, { era: 'legacy', sessionId: 'old' }));
  assert.equal(h[0].id, 'HINT-SESSION-001');
  assert.equal(h[0].action, 'reconnect');
});

test('AC-DIAG-HINTS-06: Hints are dismissible', { skip }, async () => {
  const count = await page.evaluate(() => {
    window.state.serverUrl = 'http://127.0.0.1:8788/mcp';
    window.dismissHint('HINT-SESSION-001');
    return window.hintsFor({ dir: 'err', httpStatus: 404, headers: {} }, window.hintContext()).length;
  });
  assert.equal(count, 0);
});

test('AC-DIAG-FLOW-01: Legacy handshake drawn', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length > 0 && window.state.resources.length > 0 && window.state.prompts.length > 0, null, { timeout: 10000 });
  await page.click('.tab-btn[data-tab="flow"]');
  const steps = await page.$$eval('.flow-step', (els) => els.map((g) => [g.textContent, g.getAttribute('data-status')]));
  const status = Object.fromEntries(steps);
  for (const m of ['initialize', 'notifications/initialized', 'tools/list', 'resources/list', 'prompts/list']) assert.equal(status[m], 'ok', m);
  const order = steps.map(([label]) => label);
  assert.ok(order.indexOf('initialize') < order.indexOf('notifications/initialized') && order.indexOf('notifications/initialized') < order.indexOf('tools/list'));
  assert.match(steps[0][0], /^server\/discover \(refused, fell back\)$/, 'the refused 2026-07-28 probe is a fallback, not a failure');
  assert.equal(steps.some(([, st]) => st === 'fail' || st === 'not_reached'), false);
});

test('AC-DIAG-FLOW-02: Stateless connection drawn', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/modern`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  await page.click('.tab-btn[data-tab="flow"]');
  const text = await page.textContent('#tabContent');
  assert.match(text, /stateless/i);
});

test('AC-DIAG-FLOW-03: Failure point is obvious', { skip }, async () => {
  const status = await page.evaluate(() => {
    const m = window.flowModel([
      { seq: 2, dir: 'res', method: 'tools/list', httpStatus: 200 },
      { seq: 1, dir: 'err', method: 'iss check', httpStatus: 400 },
    ]);
    return m.steps.map((s) => s.status);
  });
  assert.deepEqual(status, ['fail', 'not_reached']);
});

test('AC-DIAG-FLOW-04: Steps link to the Log', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  await page.click('.tab-btn[data-tab="flow"]');
  await page.click('.flow-step >> nth=0');
  assert.equal(await page.evaluate(() => window.state.activeTab), 'log');
});

test('AC-DIAG-FLOW-06: No external resources', { skip }, async () => {
  const external = [];
  const listener = (req) => {
    const u = new URL(req.url());
    if (u.hostname !== '127.0.0.1') external.push(req.url());
  };
  page.on('request', listener);
  await page.click('.tab-btn[data-tab="flow"]');
  page.off('request', listener);
  assert.deepEqual(external, []);
});

test('AC-DIAG-MERMAID-01: Valid sequence diagram', { skip }, async () => {
  const mmd = await page.evaluate(() => window.flowToMermaid(window.flowModel([{ seq: 1, dir: 'res', method: 'server/discover', httpStatus: 200 }])));
  assert.match(mmd, /^sequenceDiagram/);
});

test('AC-DIAG-MERMAID-05: GitHub-ready download', { skip }, async () => {
  const md = await page.evaluate(() => {
    window.state.serverUrl = 'https://mcp.example.com/mcp';
    window.state.log = [{ seq: 1, dir: 'res', method: 'server/discover', httpStatus: 200 }];
    return window.flowMarkdownReport();
  });
  assert.match(md, /```mermaid/);
  assert.ok(md.includes(`- Version: ${PKG_VERSION}\n`));
  assert.ok(md.includes('- Host: mcp.example.com\n'));
});
