@issue:103
Feature: ADR: where compliance grading runs
  As a maintainer,
  I want a recorded decision on where the rule engine runs,
  so that the compliance work and a future CLI build on one design.

  @AC-SPEC-ADR-01 @suite:tooling
  Scenario: ADR recorded
    Given the decision
    When ADR 0008 is added
    Then the ADR index and manual navigation list it and make links passes
