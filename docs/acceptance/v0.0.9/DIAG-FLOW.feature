Feature: Diagnostics connection flow diagram built from the Log (#15)

  @AC-DIAG-FLOW-01 @suite:e2e
  Scenario: Legacy handshake drawn
    Given a successful connection to /mcp
    When the Flow tab opens
    Then steps initialize, notifications/initialized, tools/list, resources/list, prompts/list appear in order, all ok

  @AC-DIAG-FLOW-02 @suite:e2e
  Scenario: Stateless connection drawn
    Given a successful connection to /modern
    When the Flow tab opens
    Then no initialize step appears and the header shows stateless

  @AC-DIAG-FLOW-03 @suite:e2e
  Scenario: Failure point is obvious
    Given a connection to /secure-mixup
    When the flow renders
    Then the iss check step is marked failed and later steps are shown as not reached

  @AC-DIAG-FLOW-04 @suite:e2e
  Scenario: Steps link to the Log
    Given a rendered flow
    When the user clicks a step
    Then the Log scrolls to and highlights the matching entry

  @AC-DIAG-FLOW-05 @suite:ui-logic
  Scenario: Model is deterministic
    Given a fixture list of Log entries
    When flowModel runs twice
    Then the outputs are deep-equal and match the stored snapshot

  @AC-DIAG-FLOW-06 @suite:e2e
  Scenario: No external resources
    Given the built page
    When the flow renders in the e2e browser with network requests recorded
    Then no request is made to any host other than the tester itself
