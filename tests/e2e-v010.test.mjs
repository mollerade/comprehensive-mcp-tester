/**
 * End-to-end tests for v0.0.10 (#17, #18): replay/diff and cURL/PowerShell copy.
 * Each one works the Log the way a person does: open the entry, click its buttons,
 * read what the page shows. The clipboard is captured so the copies can be checked.
 */
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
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
  await context.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve(); } } });
  });
  page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
});

beforeEach(async () => {
  if (skip) return;
  await page.evaluate(() => {
    if (window.state && window.state.connected) window.disconnect();
    if (window.clearLog) window.clearLog();
    if (window.state) window.state.includeSecretsOnce = false;
    if (window.auth) { window.auth.mode = 'none'; window.auth.bearer = ''; window.auth.boundTo = null; }
    window.__copied = [];
  });
});

after(async () => {
  if (skip) return;
  await context.close();
  await browser.close();
  server.close();
  await mock.close();
});

const HAS_CURL = existsSync('/usr/bin/curl') || existsSync('/bin/curl');

async function connect(path = '/mcp') {
  await page.fill('#urlInput', mock.base + path);
  await page.click('#connectBtn');
  await page.waitForFunction(() => window.state.connected && window.state.tools.length > 0, null, { timeout: 10000 });
}

/** Opens the Log and the newest request entry for a method; returns its seq */
async function openRequest(method) {
  await page.click('.tab-btn[data-tab="log"]');
  const seq = await page.evaluate((m) => window.state.log.find((e) => e.dir === 'req' && e.method === m).seq, method);
  await page.click(`.log-entry[data-seq="${seq}"] .log-entry-header`);
  await page.waitForSelector(`#replayPanel-${seq}`);
  return seq;
}

async function clickAndWaitForResult(seq, action) {
  await page.click(`#replayPanel-${seq} [data-action="${action}"]`);
  await page.waitForSelector(`#replayPanel-${seq} .replay-result[data-replay-of="${seq}"]`, { timeout: 10000 });
  return page.textContent(`#replayPanel-${seq} .replay-result`);
}

const lastCall = (method) => [...mock.calls].reverse().find((c) => c.body && c.body.method === method);
const copied = () => page.evaluate(() => window.__copied[window.__copied.length - 1]);
const callTool = (apiId) => page.evaluate((id) => window.rpc('tools/call', { name: 'get_api_details', arguments: { api_id: id } }), apiId);
const signInWith = (token) => page.evaluate((t) => {
  window.auth.mode = 'bearer'; window.auth.bearer = t; window.auth.boundTo = window.canonicalResource(window.state.serverUrl);
}, token);

test('AC-DIAG-REPLAY-01: Replay as-is', { skip }, async () => {
  await connect();
  const seq = await openRequest('tools/list');
  const original = lastCall('tools/list').body;
  assert.match(await clickAndWaitForResult(seq, 'replayLogEntry'), /same HTTP status \(200\).*same response/);
  const replayed = lastCall('tools/list').body;
  assert.equal(replayed.method, original.method);
  assert.deepEqual(replayed.params, original.params);
  assert.notEqual(replayed.id, original.id);
  assert.ok(await page.isVisible(`text=tools/list (replay of #${seq})`), 'the Log names the replay');
});

test('AC-DIAG-REPLAY-02: Current credentials used', { skip }, async () => {
  await connect();
  await signInWith('tok-A');
  await callTool('a1');
  const seq = await openRequest('tools/call');
  await signInWith('tok-B');
  await clickAndWaitForResult(seq, 'replayLogEntry');
  assert.equal(lastCall('tools/call').headers.authorization, 'Bearer tok-B');
});

test('AC-DIAG-REPLAY-03: Edit before replay', { skip }, async () => {
  await connect();
  await callTool('first');
  const seq = await openRequest('tools/call');
  await page.click(`#replayPanel-${seq} [data-action="editReplay"]`);
  const editor = `#replayEditor-${seq}`;
  assert.match(await page.inputValue(editor), /"api_id": "first"/, 'pre-filled with the original body');
  await page.fill(editor, (await page.inputValue(editor)).replace('"first"', '"second"'));
  assert.match(await clickAndWaitForResult(seq, 'sendEditedReplay'), /Edited replay:.*response changed/);
  assert.equal(lastCall('tools/call').body.params.arguments.api_id, 'second');
  assert.ok(await page.isVisible(`#replayPanel-${seq} .replay-ins`), 'the changed line is marked');
});

test('AC-DIAG-REPLAY-04: Diff view', { skip }, async () => {
  await connect('/mcp');
  const seq = await openRequest('tools/list');
  await page.click('#connectBtn');                       // disconnect, then reconnect to the slow alias
  await connect('/slow');
  await page.click('.tab-btn[data-tab="log"]');
  await page.click(`.log-entry[data-seq="${seq}"] .log-entry-header`);
  const text = await clickAndWaitForResult(seq, 'replayLogEntry');
  const slower = /(\d+) ms slower/.exec(text);
  assert.ok(slower && Number(slower[1]) >= 300, 'about 400 ms slower: ' + text);
  assert.match(text, /same HTTP status \(200\)/);
});

test('AC-DIAG-REPLAY-05: Expired session handled', { skip }, async () => {
  await connect();
  const before = await page.evaluate(() => window.state.sessionId);
  const seq = await openRequest('tools/list');
  mock.sessions.clear();
  assert.match(await clickAndWaitForResult(seq, 'replayLogEntry'), /new session/);
  const after = await page.evaluate(() => window.state.sessionId);
  assert.ok(after && after !== before);
});

test('AC-DIAG-REPLAY-06: Auth requests cannot be replayed', { skip }, async () => {
  const html = await page.evaluate(() => window.renderReplayActions({ seq: 1, dir: 'req', method: 'Token request' }));
  assert.match(html, /disabled/);
});

test('AC-DIAG-CURL-01: Direct, runnable command', { skip: skip || !HAS_CURL }, async () => {
  await connect();
  const seq = await openRequest('tools/list');
  await page.click(`#replayPanel-${seq} [data-action="copyLogCurl"]`);
  const cmd = await copied();
  assert.ok(cmd.includes(`${mock.base}/mcp`));
  assert.equal(cmd.includes('/proxy'), false);
  const out = await new Promise((resolve, reject) => execFile('bash', ['-c', cmd], (e, stdout) => (e ? reject(e) : resolve(stdout))));
  assert.match(out, /"tools":\[/, 'the command answers the same request directly');
});

test('AC-DIAG-CURL-03: Opt-in secrets are not remembered', { skip }, async () => {
  await connect();
  await signInWith('tok_once');
  await callTool('x');
  const seq = await openRequest('tools/call');
  await page.click(`#replayPanel-${seq} [data-action="toggleSecretsOnce"]`);
  assert.ok(await page.isVisible('text=Secrets on for the next copy'));
  await page.click(`#replayPanel-${seq} [data-action="copyLogCurl"]`);
  assert.ok((await copied()).includes('Bearer tok_once'));
  assert.ok(await page.isVisible('text=Include secrets in the next copy'), 'the switch turned itself off');
  await page.click(`#replayPanel-${seq} [data-action="copyLogCurl"]`);
  assert.equal((await copied()).includes('tok_once'), false);
});

test('AC-DIAG-CURL-04: Shell quoting is safe', { skip: skip || !HAS_CURL }, async () => {
  const tricky = "it's $HOME `id`";
  await connect();
  await callTool(tricky);
  const seq = await openRequest('tools/call');
  await page.click(`#replayPanel-${seq} [data-action="copyLogCurl"]`);
  const cmd = await copied();
  const callsBefore = mock.calls.length;
  await new Promise((resolve, reject) => execFile('bash', ['-c', cmd], (e) => (e ? reject(e) : resolve())));
  assert.equal(mock.calls.length, callsBefore + 1);
  assert.equal(lastCall('tools/call').body.params.arguments.api_id, tricky, 'byte for byte, nothing expanded');
});

test('AC-SEC-LOG-01: Credentials are hidden in the Log', { skip }, async () => {
  await connect();
  await signInWith('tok_secret_live_42');
  await callTool('y');
  const seq = await openRequest('tools/call');
  const text = await page.textContent(`.log-entry[data-seq="${seq}"]`);
  assert.match(text, /Bearer \[redacted, 18 chars\]/);
  assert.equal(await page.evaluate(() => document.body.innerText.includes('tok_secret_live_42')), false);
  assert.equal(await page.evaluate(() => JSON.stringify(window.state.log).includes('tok_secret_live_42')), false);
  assert.equal(lastCall('tools/call').headers.authorization, 'Bearer tok_secret_live_42', 'the server still gets the real token');
});
