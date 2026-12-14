@issue:95
Feature: Choose the protocol version, or auto
  As a person testing version handling,
  I want to force 2026-07-28, 2025-11-25 or auto, and see which path was taken,
  so that I can test each era deliberately.

  @AC-CLIENT-VERSION-01 @suite:e2e
  Scenario: Forced modern
    Given the picker set to 2026-07-28 and the /dual scenario
    When the user connects
    Then no initialize is sent

  @AC-CLIENT-VERSION-02 @suite:e2e
  Scenario: Forced legacy
    Given the picker set to 2025-11-25 and the /dual scenario
    When the user connects
    Then no server/discover is sent

  @AC-CLIENT-VERSION-03 @suite:e2e
  Scenario: Auto explains itself
    Given auto and a legacy-only scenario
    When the user connects
    Then the Log says the fallback happened and why
