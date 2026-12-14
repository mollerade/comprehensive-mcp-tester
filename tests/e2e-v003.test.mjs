/**
 * End-to-end tests for v0.0.3 (#89-#95): SSE matching, pagination, capability
 * gating, legacy sessions, non-overlapping monitor, log expand, version picker.
 */
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/hosts/node-server.js';
import { startMock } from './fixtures/mock-mcp-server.mjs';
import { launchBrowser } from './fixtures/browser.mjs';

const { browser, skip } = await launchBrowser();
let mock, server, page;

before(async () => {
  if (skip) return;
  mock = await startMock({ port: 0 });
  server = createServer({ allowedOrigins: '', allowedHosts: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
});

beforeEach(async () => {
  if (skip) return;
  await page.evaluate(() => {
    if (window.diag && window.diag.running) window.stopMonitor();
    if (window.state && window.state.connected) window.disconnect();
    if (window.diag) window.diag.probes = [];
    if (window.state) window.state.expandedItem = null;
    if (window.clearLog) window.clearLog();
    if (window.switchTab) window.switchTab('tools');
  });
});

after(async () => {
  if (skip) return;
  await browser.close();
  await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  await mock.close();
});

test('AC-CLIENT-SESSION-01: Session loss recovers', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/scenario/session-loss/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length > 0, null, { timeout: 5000 });
  const origSid = await page.evaluate(() => window.state.sessionId);
  await page.locator('.item-card-header').first().click();
  await page.click('#invoke-0');
  await page.waitForFunction((oldSid) => window.state.sessionId && window.state.sessionId !== oldSid, origSid, { timeout: 5000 });
  await page.waitForFunction(() => document.body.textContent.includes('echo:') || window.state.log.some((e) => e.dir === 'res' && e.method === 'tools/call' && e.httpStatus === 200), null, { timeout: 5000 });
  await page.click('#connectBtn');
});

test('AC-CLIENT-SESSION-03: Disconnect closes the session', { skip }, async () => {
  const mark = mock.calls.length;
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && !!window.state.sessionId, null, { timeout: 5000 });
  const sid = await page.evaluate(() => window.state.sessionId);
  await page.click('#connectBtn');
  await page.waitForFunction(() => !window.state.connected, null, { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 150));
  const del = mock.calls.slice(mark).find((c) => c.method === 'DELETE');
  assert.ok(del, 'no DELETE request received by mock');
  assert.equal(del.headers['mcp-session-id'], sid);
});

test('AC-CLIENT-SSE-03: Response matched by id', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/scenario/sse-multi/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length > 0, null, { timeout: 5000 });
  await page.evaluate(() => { window.state.rpcId = 6; });
  await page.locator('.item-card-header').first().click();
  await page.click('#invoke-0');
  await page.waitForFunction(() => window.state.log.some((e) => e.dir === 'sse' && e.method === 'tools/call'), null, { timeout: 5000 });
  const result = await page.evaluate(() => {
    const callEntry = window.state.log.find((e) => e.dir === 'sse' && e.method === 'tools/call');
    const extra = window.state.log.filter((e) => e.dir === 'sse' && (e.method === 'notifications/progress' || e.method === 'notifications/message'));
    return { callId: callEntry && callEntry.body && callEntry.body.id, extraCount: extra.length };
  });
  assert.equal(result.callId, 7);
  assert.equal(result.extraCount, 2);
  await page.click('#connectBtn');
});

test('AC-CLIENT-PAGES-01: All pages shown', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/scenario/paged-tools/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length === 2, null, { timeout: 5000 });
  const names = await page.evaluate(() => window.state.tools.map((t) => t.name));
  assert.deepEqual(names, ['page1_tool', 'page2_tool']);
  await page.click('#connectBtn');
});

test('AC-CLIENT-PAGES-02: No request for an absent capability', { skip }, async () => {
  const mark = mock.calls.length;
  await page.fill('#urlInput', mock.base + '/scenario/no-prompts/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length === 3, null, { timeout: 5000 });
  const sent = mock.calls.slice(mark).filter((c) => c.path.includes('/no-prompts')).map((c) => c.body && c.body.method);
  assert.equal(sent.includes('prompts/list'), false, 'prompts/list was sent: ' + sent.join(', '));
  const stats = await page.evaluate(() => window.computeStats());
  assert.equal(stats.fail, 0, 'Diagnostics counted failures: ' + stats.fail);
  await page.click('#connectBtn');
});

test('AC-DIAG-MONITOR-01: One probe in flight', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/mcp?delay=250');
  await page.click('.tab-btn[data-tab="diag"]');
  await page.evaluate(() => {
    window.__inFlight = 0;
    window.__maxInFlight = 0;
    const origFetch = window.fetch;
    window.fetch = function(url) {
      if (url === '/proxy') {
        window.__inFlight++;
        if (window.__inFlight > window.__maxInFlight) window.__maxInFlight = window.__inFlight;
        return origFetch.apply(this, arguments).finally(() => { window.__inFlight--; });
      }
      return origFetch.apply(this, arguments);
    };
  });
  await page.selectOption('#monInterval', '5000');
  await page.evaluate(() => { window.diag.intervalMs = 50; });
  await page.click('#monToggleBtn');
  await new Promise((r) => setTimeout(r, 700));
  await page.click('#monToggleBtn');
  const max = await page.evaluate(() => window.__maxInFlight);
  assert.equal(max, 1, 'overlapping probes detected: max in-flight = ' + max);
});

test('AC-DIAG-MONITOR-02: Input survives probes', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('.tab-btn[data-tab="diag"]');
  const before = await page.evaluate(() => window.diag.probes.length);
  await page.focus('#slowInput');
  await page.fill('#slowInput', '1500');
  await page.evaluate(() => { window.doProbe(); });
  await page.waitForFunction((n) => window.diag.probes.length >= n + 1, before, { timeout: 5000 });
  await page.evaluate(() => { window.doProbe(); });
  await page.waitForFunction((n) => window.diag.probes.length >= n + 2, before, { timeout: 5000 });
  const state2 = await page.evaluate(() => ({
    val: document.getElementById('slowInput').value,
    focused: document.activeElement && document.activeElement.id === 'slowInput'
  }));
  assert.equal(state2.val, '1500');
  assert.equal(state2.focused, true);
});

test('AC-LOG-PERF-02: Expanded entries stay open', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  await page.click('.tab-btn[data-tab="log"]');
  await page.click('.log-entry-header');
  const firstSeq = await page.getAttribute('.log-entry', 'data-seq');
  await page.evaluate(() => window.rpc('ping'));
  await page.waitForFunction((seq) => {
    const el = document.querySelector('.log-entry[data-seq="' + seq + '"] .log-body');
    return el && !el.hidden;
  }, firstSeq, { timeout: 5000 });
  const isHidden = await page.evaluate((seq) => document.querySelector('.log-entry[data-seq="' + seq + '"] .log-body').hidden, firstSeq);
  assert.equal(isHidden, false);
  await page.click('#connectBtn');
});

test('AC-CLIENT-VERSION-01: Forced modern', { skip }, async () => {
  const mark = mock.calls.length;
  await page.selectOption('#versionSelect', '2026-07-28');
  await page.fill('#urlInput', mock.base + '/dual');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  const methods = mock.calls.slice(mark).filter((c) => c.path === '/dual').map((c) => c.body && c.body.method);
  assert.equal(methods.includes('initialize'), false, 'initialize was sent: ' + methods.join(', '));
  await page.click('#connectBtn');
});

test('AC-CLIENT-VERSION-02: Forced legacy', { skip }, async () => {
  const mark = mock.calls.length;
  await page.selectOption('#versionSelect', '2025-11-25');
  await page.fill('#urlInput', mock.base + '/dual');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  const methods = mock.calls.slice(mark).filter((c) => c.path === '/dual').map((c) => c.body && c.body.method);
  assert.equal(methods.includes('server/discover'), false, 'server/discover was sent: ' + methods.join(', '));
  await page.selectOption('#versionSelect', 'auto');
  await page.click('#connectBtn');
});

test('AC-CLIENT-VERSION-03: Auto explains itself', { skip }, async () => {
  await page.selectOption('#versionSelect', 'auto');
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  const entry = await page.evaluate(() => window.state.log.find((e) => e.method === 'negotiate'));
  assert.ok(entry && entry.body && entry.body.path && entry.body.reason, 'negotiate explanation missing from Log');
  await page.click('#connectBtn');
});
