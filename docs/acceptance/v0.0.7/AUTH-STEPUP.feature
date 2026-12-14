Feature: Automatic scope step-up on 403 insufficient_scope (#45)

  @AC-AUTH-STEPUP-01 @suite:ui-logic
  Scenario: Step-up uses the union of scopes
    Given a 403 insufficient_scope naming a scope not yet granted
    When step-up runs
    Then the authorization request carries the union of the held and requested scopes
