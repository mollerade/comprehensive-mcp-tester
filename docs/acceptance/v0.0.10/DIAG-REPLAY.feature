Feature: Diagnostics replay any logged request, with edit and diff (#17)

  @AC-DIAG-REPLAY-01 @suite:e2e
  Scenario: Replay as-is
    Given a logged tools/call against /mcp
    When the user clicks Replay
    Then the same method and params are sent with a new unique id, and the new Log entry reads replay of #<n>

  @AC-DIAG-REPLAY-02 @suite:e2e
  Scenario: Current credentials used
    Given a request logged with bearer token A
    And the user has since changed the token to B
    When the request is replayed
    Then the mock receives token B

  @AC-DIAG-REPLAY-03 @suite:e2e
  Scenario: Edit before replay
    Given a logged request
    When the user clicks Edit & replay, changes an argument and sends
    Then the JSON editor was pre-filled with the original body and the edited body is sent

  @AC-DIAG-REPLAY-04 @suite:e2e
  Scenario: Diff view
    Given a replay against /slow of a request that first ran against /mcp
    When the replay finishes
    Then the opened Log entry shows the HTTP status, the change in ms and whether the response changed, comparing with the original response, with the changed lines marked

  @AC-DIAG-REPLAY-05 @suite:e2e
  Scenario: Expired session handled
    Given a legacy request whose session the mock has terminated
    When the user replays it
    Then the tester reconnects on its own, as it does for any call, the replay succeeds on a new session, and the result says so

  @AC-DIAG-REPLAY-06 @suite:e2e
  Scenario: Auth requests cannot be replayed
    Given Log entries for the token endpoint and authorization request
    When the user opens their menu
    Then Replay is disabled with a tooltip explaining why
