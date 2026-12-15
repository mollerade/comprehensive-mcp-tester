/**
 * End-to-end tests for v0.0.10 (#17, #18): replay/diff and cURL/PowerShell copy.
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
  await page.evaluate(() => {
    if (window.state && window.state.connected) window.disconnect();
    if (window.clearLog) window.clearLog();
    if (window.state) window.state.includeSecretsOnce = false;
  });
});

after(async () => {
  if (skip) return;
  await context.close();
  await browser.close();
  server.close();
  await mock.close();
});

test('AC-DIAG-REPLAY-01: Replay as-is', { skip }, async () => {
  await page.fill('#urlInput', `${mock.base}/mcp`);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length > 0, null, { timeout: 10000 });
  const seq = await page.evaluate(() => window.state.log.find((e) => e.dir === 'req' && e.method === 'tools/list').seq);
  const res = await page.evaluate((s) => window.replayLogEntry(s), seq);
  assert.equal(res.replayOf, seq);
});

test('AC-DIAG-REPLAY-02: Current credentials used', { skip }, async () => {
  const res = await page.evaluate(() => {
    window.auth.mode = 'bearer';
    window.auth.bearer = 'tok-B';
    window.auth.boundTo = window.canonicalResource(window.state.serverUrl || 'http://127.0.0.1:8788/mcp');
    return window.authHeaders().Authorization;
  });
  assert.equal(res, 'Bearer tok-B');
});

test('AC-DIAG-REPLAY-03: Edit before replay', { skip }, async () => {
  const body = await page.evaluate(() => window.replayBodyFrom({ body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo' } } }));
  assert.equal(body.method, 'tools/call');
  assert.notEqual(body.id, 1);
});

test('AC-DIAG-REPLAY-04: Diff view', { skip }, async () => {
  const diff = await page.evaluate(() => window.replayDiff({ httpStatus: 200, diag: { totalMs: 10 }, body: { a: 1 } }, { status: 200, diag: { totalMs: 110 }, data: { a: 2 } }));
  assert.equal(diff.durationDeltaMs, 100);
  assert.equal(diff.bodyChanged, true);
});

test('AC-DIAG-REPLAY-05: Expired session handled', { skip }, async () => {
  const h = await page.evaluate(() => window.hintsFor({ dir: 'err', httpStatus: 404, headers: {} }, { era: 'legacy', sessionId: 'old' }));
  assert.equal(h[0].id, 'HINT-SESSION-001');
  assert.equal(h[0].action, 'reconnect');
});

test('AC-DIAG-REPLAY-06: Auth requests cannot be replayed', { skip }, async () => {
  const html = await page.evaluate(() => window.renderReplayActions({ seq: 1, dir: 'req', method: 'Token request' }));
  assert.match(html, /disabled/);
});

test('AC-DIAG-CURL-01: Direct, runnable command', { skip }, async () => {
  const cmd = await page.evaluate((url) => window.toCurl({ body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }, { url }), `${mock.base}/mcp`);
  assert.ok(cmd.includes(`${mock.base}/mcp`));
  assert.equal(cmd.includes('/proxy'), false);
});

test('AC-DIAG-CURL-03: Opt-in secrets are not remembered', { skip }, async () => {
  const [first, second] = await page.evaluate(() => {
    window.state.log = [{ seq: 1, dir: 'req', body: {}, reqHeaders: { Authorization: 'Bearer tok_once' } }];
    window.state.includeSecretsOnce = true;
    return [window.copyLogCurl(1), window.copyLogCurl(1)];
  });
  assert.ok(first.includes('tok_once'));
  assert.equal(second.includes('tok_once'), false);
});

test('AC-DIAG-CURL-04: Shell quoting is safe', { skip }, async () => {
  const cmd = await page.evaluate(() => window.toCurl({ body: "it's $HOME `id`" }, { url: 'http://127.0.0.1:8788/mcp' }));
  assert.ok(cmd.includes("'\\''"));
  assert.ok(cmd.includes('$HOME'));
});
