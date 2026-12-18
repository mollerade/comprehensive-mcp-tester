#!/usr/bin/env node
/**
 * Grade one MCP server against the compliance catalogue, from the command line.
 *
 *   npm run compliance -- https://developer.hsbc.com/mcp
 *   npm run compliance -- http://127.0.0.1:8788/mcp --json
 *   npm run compliance -- <url> --header "Authorization: Bearer $TOKEN"
 *   npm run compliance -- <url> --junit > compliance.xml   (a test report for CI)
 *
 * The probes go through the same proxy core and checked fetch as the local
 * server; the target's own origin is listed, so a local or internal server can
 * be graded, and public hosts are allowed for the authorization server; any
 * other special-purpose address, and every redirect hop, is still checked. Prints a Markdown
 * report (or the report as JSON, or as JUnit XML with one test case per rule).
 * Exit code: 0 pass or warn, 1 a failing rule or nothing graded at all,
 * 2 usage. A server that asks for a sign-in has its
 * authorization discovery graded; --header with a token grades the rest.
 * Headers are sent to the target only, and never printed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createGuardedFetch } from '../src/hosts/guarded-fetch.js';
import { collectCompliance } from '../src/core/compliance/collect.js';
import { runCompliance } from '../src/core/compliance/engine.js';
import { COMPLIANCE_CATALOGUE } from '../src/core/compliance/catalogue.js';
import { complianceSend } from '../src/core/compliance/run.js';
import { complianceSummary, complianceMarkdown, complianceJunit } from '../src/core/compliance/report.js';
import { isMain } from './is-main.mjs';

const USAGE = 'usage: npm run compliance -- <server url> [--header "Name: value"]... [--json | --junit] [--junit-out file] [--baseline file] [--spec-version ver]';
const SIGN_IN_HINT = 'Grade the rest with --header "Authorization: Bearer <token>".';

/** argv → { url, headers, json, junit, junitOut, baseline, specVersion } or { error } */
const FLAGS = { '--json': 'json', '--junit': 'junit' };
const VALUE_OPTS = { '--junit-out': 'junitOut', '--baseline': 'baseline', '--spec-version': 'specVersion' };

/** Reads one argument at argv[i] into out; returns the next index, or an error */
function readArg(argv, i, out) {
  const a = argv[i];
  if (FLAGS[a]) { out[FLAGS[a]] = true; return { next: i + 1 }; }
  if (VALUE_OPTS[a]) {
    if (!argv[i + 1]) return { error: a + ' requires a value' };
    out[VALUE_OPTS[a]] = argv[i + 1];
    return { next: i + 2 };
  }
  if (a === '--header') {
    const h = argv[i + 1] || '', colon = h.indexOf(':');
    if (colon < 1) return { error: 'a --header needs "Name: value"' };
    out.headers[h.slice(0, colon).trim().toLowerCase()] = h.slice(colon + 1).trim();
    return { next: i + 2 };
  }
  if (!out.url && !a.startsWith('--')) { out.url = a; return { next: i + 1 }; }
  return { error: 'unexpected argument: ' + a };
}

export function parseArgs(argv) {
  const out = { url: null, headers: {}, json: false, junit: false, junitOut: null, baseline: null, specVersion: null };
  for (let i = 0; i < argv.length;) {
    const step = readArg(argv, i, out);
    if (step.error) return { error: step.error };
    i = step.next;
  }
  if (out.json && out.junit) return { error: 'choose one of --json and --junit' };
  if (!out.url) return { error: 'a server url is required' };
  try { new URL(out.url); } catch { return { error: 'not a URL: ' + out.url }; }
  return out;
}

/** The proxy env for one target: its own origin listed, public hosts (the authorization server) allowed */
export function cliEnv(url, doFetch) {
  const allow = [new URL(url).origin];
  return { fetch: doFetch || createGuardedFetch({ allow }), allowTargets: allow, allowAnyPublic: true, colo: 'cli' };
}

/** The report as the caller asked for it: Markdown, JSON or JUnit XML */
export function formatReport(args, summary, report) {
  if (args.junit) return complianceJunit(summary, report);
  if (args.json) return JSON.stringify({ summary, ...report }, null, 2) + '\n';
  return complianceMarkdown(summary, report, { signInHint: SIGN_IN_HINT });
}

export function loadBaselineSet(path) {
  if (!path) return new Set();
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw.fail) ? raw.fail : []);
  return new Set(list);
}

export function hasUnbaselinedFailure(report, baselineSet) {
  if (report.verdict !== 'fail') return false;
  const fails = (report.results || []).filter((r) => r.status === 'fail');
  return fails.some((r) => !baselineSet.has(r.id));
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.error) { console.error(args.error + '\n' + USAGE); process.exitCode = 2; return; }
  const baseline = loadBaselineSet(args.baseline);
  const ctx = await collectCompliance({ url: args.url, headers: args.headers, send: complianceSend(cliEnv(args.url)) });
  const report = runCompliance(COMPLIANCE_CATALOGUE, ctx);
  const summary = complianceSummary(ctx);
  if (args.junitOut) writeFileSync(args.junitOut, complianceJunit(summary, report));
  process.stdout.write(formatReport(args, summary, report));
  process.exitCode = hasUnbaselinedFailure(report, baseline) || !summary.graded ? 1 : 0;
}

if (isMain(import.meta.url)) main(process.argv.slice(2));
