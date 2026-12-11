@issue:94
Feature: Render Log bodies on demand and keep a byte budget
  As a person running long sessions against servers with big responses,
  I want a Log that stays fast and keeps my expanded entries open,
  so that the page does not freeze or run out of memory.

  @AC-LOG-PERF-01 @suite:ui-logic
  Scenario: Fast with big bodies
    Given 1000 entries of 100 KB
    When the Log renders
    Then it takes under 20 ms and produces under 1 MB of HTML

  @AC-LOG-PERF-02 @suite:e2e
  Scenario: Expanded entries stay open
    Given an expanded Log entry
    When another request is logged
    Then the entry is still expanded

  @AC-LOG-PERF-03 @suite:ui-logic
  Scenario: Byte budget
    Given 1000 entries of 1 MB
    When they are logged
    Then the stored bytes stay within the budget
