Feature: stdio servers through the local host

  @AC-PROTO-STDIO-01 @suite:hosts
  Scenario: stdio round trip
    Given a stdio mock server
    When the local host spawns it and the user connects
    Then initialize and tools/list succeed over stdin and stdout
