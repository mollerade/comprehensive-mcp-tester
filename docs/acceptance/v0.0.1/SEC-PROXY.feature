Feature: Refused target hints in the UI

  @AC-SEC-PROXY-10 @suite:e2e
  Scenario: A refusal is shown as a failed call with the proxy's reason
    Given a target the proxy refuses
    When the UI connects to it
    Then the connection fails, the server is never contacted, no sign-in is offered
    And the Log shows the proxy's reason and the hint to set MCP_TESTER_ALLOWED_TARGETS
