#!/usr/bin/env node
/**
 * Run passmcp against the local mock server (or a given --url) to vouch for
 * MCP conformance, authentication, and safety without adding JS runtime deps.
 *
 *   node scripts/check-passmcp.mjs [--url URL] [--report-dir DIR] [--optional]
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startMock } from '../tests/fixtures/mock-mcp-server.mjs';
import { isMain } from './is-main.mjs';

export function hasPassmcp() {
  const r = spawnSync('passmcp', ['version'], {
    env: { ...process.env, PASSMCP_SHOW_LOGO: '0' },
    encoding: 'utf8',
  });
  return r.status === 0;
}

export function passmcpArgs(url, reportDir) {
  return [
    'check', url,
    '--auth', 'none',
    '--rps', '50',
    '--samples', '1',
    '--concurrency', '0',
    '--timeout', '5s',
    '--log-level', 'error',
    '--report-dir', reportDir,
    '--output', 'json',
  ];
}

function parseArg(args, flag) {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : null;
}

function runAsync(cmd, cmdArgs, opts) {
  return new Promise((resolve) => {
    const child = spawn(cmd, cmdArgs, opts);
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  });
}

async function main() {
  const args = process.argv.slice(2);
  const optional = args.includes('--optional');
  if (!hasPassmcp()) {
    const msg = 'passmcp is not installed. See docs/PASSMCP.md (https://github.com/sebastienrousseau/passmcp).';
    if (optional) { console.log(msg); return; }
    console.error(msg);
    process.exit(1);
  }
  const targetUrl = parseArg(args, '--url');
  const reportDir = parseArg(args, '--report-dir');
  const tempDir = reportDir ? null : mkdtempSync(join(tmpdir(), 'passmcp-'));
  const outDir = reportDir || tempDir;
  const mock = targetUrl ? null : await startMock({ port: 0 });
  const url = targetUrl || (mock.base + '/modern');
  try {
    process.exitCode = await runAsync('passmcp', passmcpArgs(url, outDir), {
      env: { ...process.env, PASSMCP_SHOW_LOGO: '0' },
      stdio: 'inherit',
    });
  } finally {
    if (mock) await mock.close();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) main();
