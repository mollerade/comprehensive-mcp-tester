/**
 * Lifecycle compliance rules tests (#10): AC-SPEC-LIFECYCLE-01..07.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCompliance } from '../../src/core/compliance/engine.js';
import { COMPLIANCE_CATALOGUE } from '../../src/core/compliance/catalogue.js';

const initEx = (result = { protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'mock', version: '1.0' } }) => ({
  request: { method: 'initialize', url: 'http://127.0.0.1/mcp', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} } },
  response: { status: 200, headers: { 'content-type': 'application/json', 'mcp-session-id': 's1' }, messages: [{ jsonrpc: '2.0', id: 1, result }] },
});

const pingEx = (reqId = 2, resMsg = { jsonrpc: '2.0', id: 2, result: {} }) => ({
  request: { method: 'ping', url: 'http://127.0.0.1/mcp', headers: { 'mcp-session-id': 's1' }, body: { jsonrpc: '2.0', id: reqId, method: 'ping', params: {} } },
  response: { status: 200, headers: { 'content-type': 'application/json' }, messages: [resMsg] },
});

const notifEx = (status = 202, bodyText = '') => ({
  request: { method: 'notifications/initialized', url: 'http://127.0.0.1/mcp', headers: { 'mcp-session-id': 's1' }, body: { jsonrpc: '2.0', method: 'notifications/initialized', params: {} } },
  response: { status, headers: {}, messages: [], bodyText },
});

const byId = (report, id) => report.results.find((r) => r.id === id);

test('AC-SPEC-LIFECYCLE-01: Compliant legacy server', () => {
  const report = runCompliance(COMPLIANCE_CATALOGUE, {
    claimedVersion: '2025-11-25',
    probed: true,
    exchanges: [initEx(), notifEx(), pingEx()],
    probes: {
      unknownMethod: { status: 200, messages: [{ jsonrpc: '2.0', id: 9, error: { code: -32601, message: 'Method not found' } }] },
      malformedJson: { status: 400, messages: [{ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }] },
      missingSession: { status: 400, messages: [] },
      unknownSession: { status: 404, messages: [] },
    },
  });
  for (const r of report.results) {
    if (r.id.startsWith('MCP-RPC-') || r.id.startsWith('MCP-HTTP-') || r.id.startsWith('MCP-LEG-')) {
      assert.equal(r.status, 'pass', r.id + ': ' + (r.message || ''));
    }
  }
});

test('AC-SPEC-LIFECYCLE-02: Wrong jsonrpc version fails', () => {
  const report = runCompliance(COMPLIANCE_CATALOGUE, {
    claimedVersion: '2025-11-25',
    probed: false,
    exchanges: [initEx(), pingEx(2, { jsonrpc: '1.0', id: 2, result: {} })],
  });
  const r = byId(report, 'MCP-RPC-001');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /"jsonrpc":"1\.0"/);
});

test('AC-SPEC-LIFECYCLE-03: Mismatched id fails', () => {
  const report = runCompliance(COMPLIANCE_CATALOGUE, {
    claimedVersion: '2025-11-25',
    probed: false,
    exchanges: [initEx(), pingEx(7, { jsonrpc: '2.0', id: 99, result: {} })],
  });
  const r = byId(report, 'MCP-RPC-002');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /7.*99/);
});

test('AC-SPEC-LIFECYCLE-04: Unknown method must be -32601', () => {
  const report = runCompliance(COMPLIANCE_CATALOGUE, {
    claimedVersion: '2025-11-25',
    probed: true,
    exchanges: [initEx()],
    probes: { unknownMethod: { status: 200, messages: [{ jsonrpc: '2.0', id: 9, result: {} }] } },
  });
  assert.equal(byId(report, 'MCP-RPC-003').status, 'fail');
});

test('AC-SPEC-LIFECYCLE-05: Notifications need 202', () => {
  const report = runCompliance(COMPLIANCE_CATALOGUE, {
    claimedVersion: '2025-11-25',
    probed: false,
    exchanges: [initEx(), notifEx(200, '{"ok":true}')],
  });
  const r = byId(report, 'MCP-HTTP-002');
  assert.equal(r.status, 'fail');
  assert.match(r.message, /200/);
  assert.match(r.message, /11/);
});

test('AC-SPEC-LIFECYCLE-06: Unknown session must be 404', () => {
  const report = runCompliance(COMPLIANCE_CATALOGUE, {
    claimedVersion: '2025-11-25',
    probed: true,
    exchanges: [initEx()],
    probes: { unknownSession: { status: 200, messages: [] } },
  });
  assert.equal(byId(report, 'MCP-LEG-003').status, 'fail');
});

test('AC-SPEC-LIFECYCLE-07: Stateless server skips legacy rules', () => {
  const report = runCompliance(COMPLIANCE_CATALOGUE, {
    claimedVersion: '2026-07-28',
    probed: false,
    exchanges: [{
      request: { method: 'server/discover', url: 'http://127.0.0.1/modern', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'server/discover', params: {} } },
      response: { status: 200, headers: { 'content-type': 'application/json' }, messages: [{ jsonrpc: '2.0', id: 1, result: {} }] },
    }],
  });
  for (const r of report.results.filter((x) => x.id.startsWith('MCP-LEG-'))) {
    assert.equal(r.status, 'not-applicable', r.id);
  }
  assert.equal(byId(report, 'MCP-MOD-001').status, 'pass');
});
