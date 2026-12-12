/**
 * End-to-end tests for v0.0.6 (#102, #10, #13):
 * request headers in Log, opt-in negative probes, Compliance tab report,
 * failures-first ordering, JSON export schema, cancel, 390px width, a11y badges.
 */
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from '../src/hosts/node-server.js';
import { startMock } from './fixtures/mock-mcp-server.mjs';
import { launchBrowser } from './fixtures/browser.mjs';

const { browser, skip } = await launchBrowser();
const schema = JSON.parse(readFileSync(new URL('../docs/compliance-report.schema.json', import.meta.url), 'utf8'));
let mock, server, context, page;

before(async () => {
  if (skip) return;
  mock = await startMock({ port: 0 });
  server = createServer({ allowedOrigins: '', allowedHosts: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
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
    if (window.complianceState) { window.complianceState.report = null; window.complianceState.running = false; window.complianceState.probesEnabled = false; }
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

test('AC-SPEC-LIFECYCLE-08: Negative probes are opt-in', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  await page.click('.tab-btn[data-tab="compliance"]');
  await page.click('#compRunBtn');
  await page.waitForFunction(() => window.complianceState.report && !window.complianceState.running, null, { timeout: 5000 });
  const state = await page.evaluate(() => ({
    probesEnabled: window.complianceState.report.probesEnabled,
    skipped: window.complianceState.report.results.filter((r) => r.status === 'skipped').length,
    text: document.getElementById('tabContent').textContent,
  }));
  assert.equal(state.probesEnabled, false);
  assert.ok(state.skipped > 0);
  assert.match(state.text, /probes disabled/i);
});

test('AC-SPEC-REPORT-01: Summary appears', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  await page.click('.tab-btn[data-tab="compliance"]');
  await page.click('#compRunBtn');
  await page.waitForFunction(() => window.complianceState.report && !window.complianceState.running, null, { timeout: 5000 });
  const text = await page.textContent('#tabContent');
  for (const label of ['Verdict', 'Pass', 'Warn', 'Fail', 'Error', 'Not applicable']) {
    assert.ok(text.includes(label), 'missing summary label: ' + label);
  }
});

test('AC-SPEC-REPORT-02: Failures first with evidence', { skip }, async () => {
  await page.click('.tab-btn[data-tab="compliance"]');
  await page.evaluate(() => {
    window.complianceState.report = {
      schemaVersion: 1, claimedVersion: '2025-11-25', verdict: 'fail', probesEnabled: false,
      counts: { pass: 1, warn: 0, fail: 1, error: 0, skipped: 0, 'not-applicable': 0 },
      results: [
        { id: 'MCP-RPC-001', title: 'ok rule', category: 'rpc', severity: 'fail', specRef: 'https://modelcontextprotocol.io/', status: 'pass' },
        { id: 'MCP-RPC-002', title: 'bad rule', category: 'rpc', severity: 'fail', specRef: 'https://modelcontextprotocol.io/', status: 'fail', message: 'id mismatch' },
      ],
    };
    window.renderTab();
  });
  const firstStatus = await page.getAttribute('.comp-rule', 'data-status');
  assert.equal(firstStatus, 'fail');
  await page.locator('.comp-rule summary').first().click();
  const rel = await page.getAttribute('.comp-rule a', 'rel');
  assert.equal(rel, 'noopener');
});

test('AC-SPEC-REPORT-03: JSON export matches schema', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  await page.click('.tab-btn[data-tab="compliance"]');
  await page.click('#compRunBtn');
  await page.waitForFunction(() => window.complianceState.report && !window.complianceState.running, null, { timeout: 5000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#compJsonBtn')]);
  assert.match(dl.suggestedFilename(), /^compliance-.*\.json$/);
  const json = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  for (const k of schema.required) assert.ok(k in json, 'missing required field: ' + k);
  assert.equal(json.schemaVersion, 1);
});

test('AC-SPEC-REPORT-05: Cancel stops the run', { skip }, async () => {
  await page.click('.tab-btn[data-tab="compliance"]');
  await page.evaluate(() => {
    window.complianceState.running = true;
    window.complianceState.controller = new AbortController();
    window.renderTab();
  });
  await page.click('#compCancelBtn');
  const report = await page.evaluate(() => window.complianceState.report);
  assert.equal(report.incomplete, true);
});

test('AC-SPEC-REPORT-06: Phone width', { skip }, async () => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  await page.click('.tab-btn[data-tab="compliance"]');
  await page.click('#compRunBtn');
  await page.waitForFunction(() => window.complianceState.report && !window.complianceState.running, null, { timeout: 5000 });
  const ok = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  assert.equal(ok, true, 'horizontal overflow at 390px');
});

test('AC-SPEC-REPORT-07: Status is not colour-only', { skip }, async () => {
  await page.fill('#urlInput', mock.base + '/mcp');
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 5000 });
  await page.click('.tab-btn[data-tab="compliance"]');
  await page.click('#compRunBtn');
  await page.waitForFunction(() => window.complianceState.report && !window.complianceState.running, null, { timeout: 5000 });
  const badges = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#compResults .http-status')).map((el) => ({ text: el.textContent.trim(), label: el.getAttribute('aria-label') }))
  );
  assert.ok(badges.length > 0);
  for (const b of badges) {
    assert.ok(b.text.length > 0);
    assert.ok(b.label && b.label.includes(b.text));
  }
});
