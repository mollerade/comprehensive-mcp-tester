@issue:99
Feature: Errors that say what to do
  As a person hitting a deployment problem,
  I want the message to name the cause and the fix,
  so that I do not have to read the source.

  @AC-OPS-ERRORS-01 @suite:ui-logic
  Scenario: HTML from the proxy explained
    Given /proxy answering text/html
    When a request is made
    Then the message suggests an expired Access session

  @AC-OPS-ERRORS-02 @suite:hosts
  Scenario: 403 names the setting
    Given a target outside the policy
    When a request is made
    Then the message names MCP_TESTER_ALLOWED_TARGETS
