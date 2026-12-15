Feature: Diagnostics log-driven hints for common failures (#14)

  @AC-DIAG-HINTS-01 @suite:ui-logic
  Scenario: Hint table is complete
    Given a fixture Log entry for each of the seven initial causes
    When hintsFor runs on each
    Then each returns exactly one hint with the expected ID

  @AC-DIAG-HINTS-02 @suite:ui-logic
  Scenario: No hints on success
    Given a successful tools/list entry
    When hintsFor runs
    Then it returns an empty array

  @AC-DIAG-HINTS-03 @suite:e2e
  Scenario: Allowlist hint names the variable
    Given the local server runs with ALLOWED_ORIGINS=example.com
    When the user connects to 127.0.0.1:8788
    Then the hint names ALLOWED_ORIGINS and the blocked host 127.0.0.1

  @AC-DIAG-HINTS-04 @suite:e2e
  Scenario: SSO interstitial detected
    Given scenario html-login-page that returns 200 text/html
    When the user connects
    Then hint HINT-RESP-001 says the response is HTML and suggests checking the URL or SSO/VPN

  @AC-DIAG-HINTS-05 @suite:e2e
  Scenario: Expired session hint
    Given a legacy session the mock has terminated
    When the next request returns 404
    Then the hint suggests reconnecting and offers a Reconnect button that re-runs initialize

  @AC-DIAG-HINTS-06 @suite:e2e
  Scenario: Hints are dismissible
    Given a Log entry showing a hint
    When the user dismisses it
    Then that hint ID does not show again for this server until reload
