/**
 * Compliance conformance mapping and JUnit XML export (#105).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPLIANCE_CATALOGUE } from '../../src/core/compliance/catalogue.js';
import { runCompliance } from '../../src/core/compliance/engine.js';
import { complianceJunit, CONFORMANCE_SCENARIO_MAP } from '../../src/core/compliance/report.js';

const mappingDoc = readFileSync(new URL('../../docs/compliance-mapping.md', import.meta.url), 'utf8');

test('AC-SPEC-CONFORM-01: Every rule cites its sources', () => {
  const knownIds = new Set(COMPLIANCE_CATALOGUE.map((r) => r.id));
  for (const r of COMPLIANCE_CATALOGUE) {
    assert.ok(typeof r.specRef === 'string' && r.specRef.startsWith('https://'), r.id + ' must have https specRef');
    assert.ok(mappingDoc.includes('`' + r.id + '`'), r.id + ' must appear in docs/compliance-mapping.md');
  }
  for (const [ruleId, scenarioId] of Object.entries(CONFORMANCE_SCENARIO_MAP)) {
    assert.ok(knownIds.has(ruleId), 'unknown rule in CONFORMANCE_SCENARIO_MAP: ' + ruleId);
    assert.ok(scenarioId.length > 0 && mappingDoc.includes('`' + scenarioId + '`'), ruleId + ' scenario missing in mapping doc');
  }
});

test('AC-SPEC-CONFORM-02: JUnit export', () => {
  const report = runCompliance(COMPLIANCE_CATALOGUE, { claimedVersion: '2025-11-25' });
  const summary = { url: 'http://127.0.0.1:8788/mcp', era: 'legacy', graded: true };
  const xml = complianceJunit(summary, report);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<testsuites '));
  assert.ok(xml.includes('<testsuite '));
  assert.ok(xml.includes('tests="' + report.results.length + '"'));
  const cases = xml.match(/<testcase\b/g) || [];
  assert.equal(cases.length, report.results.length);
  assert.ok(xml.includes('</testsuite>'));
  assert.ok(xml.includes('</testsuites>'));
  // Ensure XML escaping handles special characters
  const escaped = complianceJunit({ url: 'http://127.0.0.1/mcp?a=1&b=2' }, {
    counts: { fail: 1 },
    results: [{ id: 'MCP-X-1', category: 'test', title: 'A < B & "C"', status: 'fail', message: 'bad <val>', specRef: 'https://modelcontextprotocol.io/spec' }],
  });
  assert.ok(escaped.includes('&amp;'));
  assert.ok(escaped.includes('&lt;val&gt;'));
  assert.ok(escaped.includes('<failure '));
});
