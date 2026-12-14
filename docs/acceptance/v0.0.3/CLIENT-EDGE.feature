@issue:93
Feature: Tool errors, expired tokens, negotiation and decoding edge cases
  As a person reading results,
  I want errors shown as errors and odd inputs handled,
  so that the tool never reports a failure as a success or gets stuck.

  @AC-CLIENT-EDGE-01 @suite:ui-logic
  Scenario: Tool errors look like errors
    Given a tool result with isError: true
    When it is shown
    Then the result is marked as an error

  @AC-CLIENT-EDGE-02 @suite:ui-logic
  Scenario: Output schema checked
    Given a result whose structuredContent breaks its outputSchema
    When it is shown
    Then a warning names the failing property

  @AC-CLIENT-EDGE-03 @suite:ui-logic
  Scenario: Connect never sticks
    Given negotiate throwing an exception
    When the user connects
    Then state.connecting is false afterwards and the error is shown

  @AC-CLIENT-EDGE-04 @suite:ui-logic
  Scenario: Bad escape tolerated
    Given a callback URL with %zz in an unused parameter
    When it is parsed
    Then sign-in continues
