/**
 * The compliance report as people read it — platform-free.
 *
 *   const summary = complianceSummary(ctx);           // what was graded, without the raw exchanges
 *   const md = complianceMarkdown(summary, report);    // for an issue, a PR or a chat
 *
 * The summary leaves the recorded exchanges out on purpose: they hold the
 * server's raw answers, and the findings already carry their evidence.
 */

const COMPLIANCE_MARK = { pass: 'pass', warn: 'WARN', fail: 'FAIL', error: 'ERROR', skipped: 'skipped', 'not-applicable': 'n/a' };
const DEFAULT_SIGN_IN_HINT = 'Sign in and run the check again to grade the rest.';

/** What a report needs to say about the run: the target, the era, and why it was only partly graded */
export function complianceSummary(ctx) {
  return {
    url: ctx.url,
    era: ctx.era || null,
    graded: !!(ctx.era || ctx.auth),
    authGraded: !!ctx.auth,
    handshakeError: ctx.handshakeError || null,
  };
}

const complianceCell = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/** The partial-grading line, or null when the protocol was graded */
export function complianceCaveat(summary, signInHint) {
  if (summary.era) return null;
  const why = summary.handshakeError || 'no response';
  if (summary.authGraded) return 'Only authorization was graded: the server asks for a sign-in (' + why + '). ' + (signInHint || DEFAULT_SIGN_IN_HINT);
  return 'No handshake succeeded, so the server was not graded: ' + why + '.';
}

function complianceCounts(counts) {
  return Object.keys(counts).filter((k) => counts[k]).map((k) => counts[k] + ' ' + k).join(', ');
}

/**
 * @param {object} summary  complianceSummary(ctx)
 * @param {object} report   runCompliance(...)
 * @param {object} [opts]   { signInHint } how to grade the rest, in the words of the caller (CLI, UI)
 */
export function complianceMarkdown(summary, report, opts) {
  const caveat = complianceCaveat(summary, opts && opts.signInHint);
  const lines = [
    '# MCP compliance: ' + summary.url, '',
    '- Era: ' + (summary.era || 'unknown') + ', claimed version: ' + (report.claimedVersion || 'none') +
      ', graded against ' + report.version + (report.bestEffort ? ' (best effort)' : ''),
  ];
  if (caveat) lines.push('- **' + caveat.replace(/:/, '**:'));
  lines.push('- Verdict: **' + (summary.graded ? report.verdict : 'not graded') + '** (' + complianceCounts(report.counts) + ')',
    '', '| Result | Rule | Check | Detail |', '| :--- | :--- | :--- | :--- |');
  for (const r of report.results) {
    if (r.status === 'not-applicable') continue;
    lines.push('| ' + COMPLIANCE_MARK[r.status] + ' | [' + r.id + '](' + r.specRef + ') | ' + complianceCell(r.title) + ' | ' + complianceCell(r.message) + ' |');
  }
  return lines.join('\n') + '\n';
}

/** Map of MCP Tester rule IDs to official @modelcontextprotocol/conformance scenario IDs where one exists */
export const CONFORMANCE_SCENARIO_MAP = {
  'MCP-LIFE-001': 'server-initialize',
  'MCP-RPC-001': 'jsonrpc-version',
  'MCP-RPC-002': 'jsonrpc-id',
  'MCP-RPC-004': 'unknown-method',
  'MCP-HTTP-001': 'streamable-http-content-type',
  'MCP-HTTP-002': 'streamable-http-notification-202',
  'MCP-SESS-001': 'streamable-http-session-required',
  'MCP-SESS-002': 'streamable-http-session-unknown',
  'MCP-TOOL-001': 'tools-list',
  'MCP-TOOL-003': 'tools-schema',
  'MCP-RES-001': 'resources-list',
  'MCP-PROMPT-001': 'prompts-list',
  'MCP-PAGE-001': 'pagination',
  'MCP-AUTH-001': 'auth/basic-cimd',
  'MCP-AUTH-002': 'auth/resource-metadata',
  'MCP-AUTH-003': 'auth/resource-metadata',
  'MCP-AUTH-005': 'auth/metadata-issuer',
  'MCP-AUTH-006': 'auth/pkce-s256',
};

function xmlEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function junitDetail(r) {
  const scenario = CONFORMANCE_SCENARIO_MAP[r.id];
  const msg = r.message || r.status;
  return [msg, 'spec: ' + r.specRef, scenario ? 'conformance: ' + scenario : null].filter(Boolean).join('\n');
}

function junitCase(r) {
  const attrs = 'classname="mcp.compliance.' + xmlEsc(r.category || 'general') + '" name="' + xmlEsc(r.id + ': ' + r.title) + '"';
  if (r.status === 'pass') return '    <testcase ' + attrs + '/>';
  if (r.status === 'skipped' || r.status === 'not-applicable') {
    return '    <testcase ' + attrs + '><skipped message="' + xmlEsc(r.message || r.status) + '"/></testcase>';
  }
  const detail = junitDetail(r);
  if (r.status === 'warn') return '    <testcase ' + attrs + '><system-out>' + xmlEsc(detail) + '</system-out></testcase>';
  const tag = r.status === 'error' ? 'error' : 'failure';
  return '    <testcase ' + attrs + '><' + tag + ' type="' + xmlEsc(r.status) + '" message="' + xmlEsc(r.message || r.status) + '">' + xmlEsc(detail) + '</' + tag + '></testcase>';
}

function junitAttrs(name, results, counts) {
  const c = counts || {};
  const skipped = (c.skipped || 0) + (c['not-applicable'] || 0);
  return 'name="' + xmlEsc(name) + '" tests="' + results.length + '" failures="' + (c.fail || 0) + '" errors="' + (c.error || 0) + '" skipped="' + skipped + '"';
}

/**
 * Pure JUnit XML export: one <testcase> per rule in report.results.
 * @param {object} summary  complianceSummary(ctx)
 * @param {object} report   runCompliance(...)
 */
export function complianceJunit(summary, report) {
  const results = Array.isArray(report && report.results) ? report.results : [];
  const name = 'MCP compliance: ' + ((summary && summary.url) || 'unknown');
  const attrs = junitAttrs(name, results, report && report.counts);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<testsuites ' + attrs + '>',
    '  <testsuite ' + attrs + '>',
  ];
  for (const r of results) lines.push(junitCase(r));
  lines.push('  </testsuite>', '</testsuites>', '');
  return lines.join('\n');
}
