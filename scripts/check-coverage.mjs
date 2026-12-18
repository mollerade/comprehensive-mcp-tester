#!/usr/bin/env node
/**
 * Client coverage check — no dependencies, plain Node.
 * Verifies every file listed in src/ui/js/ORDER.json appears in the LCOV report
 * and that overall client line coverage meets the floor (default 30%).
 *
 *   node scripts/check-coverage.mjs [--floor=30] [--lcov=path]
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from './is-main.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_FLOOR = 100;

export function parseLcov(text) {
  const files = new Map();
  let cur = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('SF:')) {
      cur = { file: line.slice(3).split(sep).join('/'), lf: 0, lh: 0 };
      files.set(cur.file, cur);
    } else if (cur && line.startsWith('LF:')) {
      cur.lf = Number(line.slice(3)) || 0;
    } else if (cur && line.startsWith('LH:')) {
      cur.lh = Number(line.slice(3)) || 0;
    } else if (line === 'end_of_record') {
      cur = null;
    }
  }
  return files;
}

export function checkClientCoverage(lcovText, order, floor = DEFAULT_FLOOR) {
  const parsed = parseLcov(lcovText);
  const paths = [...parsed.keys()];
  const missing = order.filter((f) => !paths.some((p) => p.endsWith('src/ui/js/' + f)));
  let lf = 0, lh = 0;
  for (const [p, rec] of parsed.entries()) {
    if (p.includes('src/ui/js/')) { lf += rec.lf; lh += rec.lh; }
  }
  const pct = lf ? (lh / lf) * 100 : 0;
  const problems = [];
  if (missing.length) problems.push('missing client files in coverage report: ' + missing.join(', '));
  if (pct < floor) problems.push(`client line coverage ${pct.toFixed(1)}% is below floor ${floor}%`);
  return { ok: problems.length === 0, pct, lf, lh, missing, problems };
}

function collectLcov() {
  const r = spawnSync(process.execPath, [
    '--test',
    '--experimental-test-coverage',
    '--test-reporter=lcov',
    'tests/ui-logic.test.mjs',
    'tests/ui-logic-v003.test.mjs',
    'tests/ui-logic-v004.test.mjs',
    'tests/ui-logic-v006.test.mjs',
    'tests/ui-logic-v007.test.mjs',
    'tests/ui-logic-v008.test.mjs',
    'tests/ui-logic-cov-1.test.mjs',
    'tests/ui-logic-cov-2.test.mjs',
    'tests/ui-logic-cov-3.test.mjs',
    'tests/ui-logic-cov-4.test.mjs',
    'tests/ui-logic-cov-5.test.mjs',
    'tests/ui-logic-v009.test.mjs',
    'tests/ui-logic-v010.test.mjs',
    'tests/ui-logic-v011.test.mjs',
    'tests/ui-logic-v011-workflow.test.mjs',
    'tests/ui-logic-v012.test.mjs',
    'tests/ui-logic-v012-agent.test.mjs',
  ], { cwd: ROOT, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (r.status !== 0) {
    process.stderr.write(r.stderr || r.stdout || 'coverage run failed\n');
    process.exit(1);
  }
  return r.stdout;
}

function main(argv) {
  const opt = (name) => {
    const a = argv.find((x) => x.startsWith(`--${name}=`));
    return a ? a.slice(name.length + 3) : undefined;
  };
  const floor = opt('floor') !== undefined ? Number(opt('floor')) : DEFAULT_FLOOR;
  const lcovPath = opt('lcov');
  const order = JSON.parse(readFileSync(join(ROOT, 'src/ui/js/ORDER.json'), 'utf8'));
  const lcov = lcovPath ? readFileSync(lcovPath, 'utf8') : collectLcov();
  const res = checkClientCoverage(lcov, order, floor);
  if (!res.ok) {
    process.stderr.write(res.problems.join('\n') + '\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`client coverage ok: ${res.pct.toFixed(1)}% (${res.lh}/${res.lf} lines across ${order.length} files; floor ${floor}%)\n`);
}

if (isMain(import.meta.url)) main(process.argv.slice(2));
