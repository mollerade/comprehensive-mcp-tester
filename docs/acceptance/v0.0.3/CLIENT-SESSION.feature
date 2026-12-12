@issue:91
Feature: Handle legacy sessions per 2025-11-25
  As a person testing a legacy server,
  I want session loss handled and sessions closed properly,
  so that a restarted server or a Diagnostics probe does not break my connection.

  @AC-CLIENT-SESSION-01 @suite:e2e
  Scenario: Session loss recovers
    Given a legacy session the mock has terminated
    When the next request returns 404
    Then the client re-initialises and retries once

  @AC-CLIENT-SESSION-02 @suite:ui-logic
  Scenario: Probes never change the session
    Given a connected legacy session and the monitor running
    When an initialize probe answers with a new session id
    Then the connection keeps its original session id

  @AC-CLIENT-SESSION-03 @suite:e2e
  Scenario: Disconnect closes the session
    Given a connected legacy session
    When the user disconnects
    Then the mock receives a DELETE with that session id
