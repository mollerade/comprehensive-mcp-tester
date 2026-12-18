Feature: Resource templates, completion and raw request console

  @AC-PROTO-CONSOLE-01 @suite:e2e
  Scenario: Raw console
    Given any method name and params
    When the user sends it
    Then the exchange is recorded and shown like any other
