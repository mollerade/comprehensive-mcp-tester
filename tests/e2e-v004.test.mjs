/**
 * End-to-end test for v0.0.4 (#96): OAuth pop-up opens with window.opener === null
 * and completes sign-in via BroadcastChannel.
 */
import { test, before, after } from 'node:test';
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

after(async () => {
  if (skip) return;
  await browser.close();
  await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  await mock.close();
});

test('AC-SEC-HARDEN-02: Pop-up without opener', { skip }, async () => {
  let openerWasNull = null;
  await context.exposeFunction('__reportOpener', (v) => { openerWasNull = v; });
  await context.addInitScript(() => {
    if (location.pathname === '/oauth/callback') window.__reportOpener(window.opener === null);
  });

  await page.fill('#urlInput', mock.base + '/secure');
  await page.click('#connectBtn');
  await page.waitForFunction(() => document.getElementById('statusText').textContent === 'Sign-in required', null, { timeout: 10000 });
  await page.click('#authSignIn');
  await page.waitForFunction(() => window.state.connected, null, { timeout: 10000 });
  assert.equal(openerWasNull, true, 'window.opener was not null in pop-up: ' + openerWasNull);
});
