@issue:102
Feature: Record every exchange once for the Log, compliance and replay
  As a person checking compliance,
  I want every request and response recorded with headers, all SSE messages and timing,
  so that rules can grade what actually went over the wire.

  @AC-SPEC-RECORD-01 @suite:e2e
  Scenario: Request headers visible
    Given a 2026-07-28 request
    When it is logged
    Then the entry shows MCP-Protocol-Version, Mcp-Method and Mcp-Name

  @AC-SPEC-RECORD-02 @suite:ui-logic
  Scenario: All SSE messages recorded
    Given an SSE answer with three messages
    When the exchange is recorded
    Then all three are in response.messages
