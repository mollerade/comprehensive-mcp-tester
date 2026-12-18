/**
 * Desktop shell adapter tests (#27).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDesktopHost } from '../src/hosts/desktop.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('AC-DESKTOP-HOST-01: ADR recorded', () => {
  const adr = readFileSync(join(ROOT, 'docs/adr/0001-desktop-shell.md'), 'utf8');
  assert.match(adr, /Desktop Shell Adapter/);
});

test('AC-DESKTOP-HOST-02: Starts on a free loopback port', async () => {
  const blocker = http.createServer((_req, res) => res.end('busy'));
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const busyPort = blocker.address().port;
  const app = await startDesktopHost({ port: busyPort });
  try {
    assert.notEqual(app.port, busyPort);
    const r = await fetch(app.url + '/healthz');
    assert.equal(r.status, 200);
  } finally {
    await app.quit();
    await new Promise((r) => blocker.close(r));
  }
});

test('AC-DESKTOP-HOST-03: Loopback security preserved', async () => {
  const app = await startDesktopHost({ port: 0 });
  try {
    const status = await new Promise((resolve, reject) => {
      const req = http.get({ hostname: '127.0.0.1', port: app.port, path: '/', headers: { Host: 'evil.example:8787' } }, (res) => resolve(res.statusCode));
      req.on('error', reject);
    });
    assert.equal(status, 421);
    const badOrigin = await fetch(app.url + '/proxy', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}',
    });
    assert.equal(badOrigin.status, 403);
  } finally {
    await app.quit();
  }
});

test('AC-DESKTOP-HOST-04: Single instance', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-'));
  const lockPath = join(dir, 'app.lock');
  const app = await startDesktopHost({ port: 0, lockPath });
  try {
    await assert.rejects(() => startDesktopHost({ port: 0, lockPath }), /already running/);
  } finally {
    await app.quit();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('AC-DESKTOP-HOST-05: Quit stops the server', async () => {
  const app = await startDesktopHost({ port: 0 });
  await app.quit();
  await assert.rejects(() => fetch(app.url + '/healthz'));
});

test('AC-DESKTOP-HOST-06: OAuth fallback matches local', async () => {
  const app = await startDesktopHost({ port: 0 });
  try {
    const r = await fetch(app.url + '/oauth/callback');
    assert.equal(r.status, 200);
  } finally {
    await app.quit();
  }
});
