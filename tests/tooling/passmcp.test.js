/**
 * External passmcp integration checks (#132).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { passmcpArgs } from '../../scripts/check-passmcp.mjs';

test('AC-QA-PASSMCP-01: passmcp helper and documentation are ready without JS runtime deps', () => {
  const doc = readFileSync(new URL('../../docs/PASSMCP.md', import.meta.url), 'utf8');
  const link = doc.match(/\[`passmcp`\]\(([^)]+)\)/);
  assert.ok(link, 'docs/PASSMCP.md must link passmcp');
  assert.equal(link[1], 'https://github.com/sebastienrousseau/passmcp');
  assert.ok(doc.includes('passmcp check'));
  assert.ok(doc.includes('passmcp attest'));
  assert.ok(doc.includes('passmcp verify'));
  const args = passmcpArgs('http://127.0.0.1:8788/mcp', '/tmp/out');
  assert.equal(args[0], 'check');
  assert.equal(args[1], 'http://127.0.0.1:8788/mcp');
  assert.ok(args.includes('--report-dir'));
  assert.ok(args.includes('/tmp/out'));
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.deepEqual(pkg.dependencies || {}, {});
});
