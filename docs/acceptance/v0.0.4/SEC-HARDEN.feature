@issue:96
Feature: Hardening: shared security headers, pop-up isolation, escaping, schemas and exports
  As a security reviewer,
  I want both hosts to send the same headers and the UI to handle hostile input defensively,
  so that the tool meets the same bar wherever it runs.

  @AC-SEC-HARDEN-01 @suite:hosts
  Scenario: Same headers everywhere
    Given every route on both hosts
    When a request is made
    Then the same security header set is present

  @AC-SEC-HARDEN-02 @suite:e2e
  Scenario: Pop-up without opener
    Given OAuth sign-in with pop-ups allowed
    When the pop-up opens
    Then window.opener is null in it and sign-in completes

  @AC-SEC-HARDEN-03 @suite:ui-logic
  Scenario: Quotes escaped
    Given the string '
    When esc runs
    Then it returns &#39;

  @AC-SEC-HARDEN-04 @suite:ui-logic
  Scenario: Export keeps no query
    Given a server URL with ?api_key=x
    When the diagnostics report is exported
    Then the file contains no query string
