@issue:10
Feature: Compliance: JSON-RPC, transport and lifecycle rules (legacy and stateless)
  As a server developer,
  I want the check to verify JSON-RPC framing, HTTP transport behaviour and the lifecycle rules of my protocol era,
  so that the most common interoperability failures (bad ids, wrong error codes, session handling) are caught first.

  @AC-SPEC-LIFECYCLE-01 @suite:compliance
  Scenario: Compliant legacy server
    Given mock /mcp with negative probes enabled
    When the check runs
    Then every MCP-RPC-*, MCP-HTTP-* and MCP-LEG-* rule passes

  @AC-SPEC-LIFECYCLE-02 @suite:compliance
  Scenario: Wrong jsonrpc version fails
    Given scenario wrong-jsonrpc-version
    When the check runs
    Then MCP-RPC-001 fails with evidence showing "jsonrpc":"1.0"

  @AC-SPEC-LIFECYCLE-03 @suite:compliance
  Scenario: Mismatched id fails
    Given scenario id-mismatch
    When the check runs
    Then MCP-RPC-002 fails and the evidence shows the sent and received ids

  @AC-SPEC-LIFECYCLE-04 @suite:compliance
  Scenario: Unknown method must be -32601
    Given scenario unknown-method-200 with negative probes enabled
    When the check runs
    Then MCP-RPC-003 fails

  @AC-SPEC-LIFECYCLE-05 @suite:compliance
  Scenario: Notifications need 202
    Given scenario notification-200-body
    When the check runs
    Then MCP-HTTP-002 fails with the observed status and body length

  @AC-SPEC-LIFECYCLE-06 @suite:compliance
  Scenario: Unknown session must be 404
    Given scenario session-ignored with negative probes enabled
    When the check runs
    Then MCP-LEG-003 fails

  @AC-SPEC-LIFECYCLE-07 @suite:compliance
  Scenario: Stateless server skips legacy rules
    Given mock /modern
    When the check runs
    Then all MCP-LEG-* rules are not-applicable and MCP-MOD-001 passes

  @AC-SPEC-LIFECYCLE-08 @suite:e2e
  Scenario: Negative probes are opt-in
    Given negative probes are disabled (the default)
    When the check runs against /mcp
    Then rules with needsProbe are skipped (probes disabled), no malformed request appears in the Log, and the toggle state is shown in the report
