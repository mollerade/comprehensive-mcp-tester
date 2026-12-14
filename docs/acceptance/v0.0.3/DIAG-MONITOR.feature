@issue:92
Feature: Probes never overlap and the controls keep what you typed
  As a person running the health monitor,
  I want one probe at a time and controls that do not reset,
  so that slow servers do not pile up requests and I can edit settings while it runs.

  @AC-DIAG-MONITOR-01 @suite:e2e
  Scenario: One probe in flight
    Given scenario /hang, a 5 s interval, 30 s of monitoring
    When the monitor runs
    Then no more than one /proxy probe is in flight at any time

  @AC-DIAG-MONITOR-02 @suite:e2e
  Scenario: Input survives probes
    Given the user typing in Slow above while the monitor runs
    When two probes complete
    Then the typed value and focus are unchanged
