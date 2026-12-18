Feature: Headless compliance check CLI and GitHub Action

  @AC-CI-CLI-01 @suite:tooling
  Scenario: Gate on a planted failure
    Given the mock server with one rule broken and an empty baseline
    When the Action runs
    Then it fails and the JUnit file names the rule

  @AC-CI-CLI-02 @suite:tooling
  Scenario: Baseline accepts known failures
    Given the same run with that rule in the baseline
    When the Action runs
    Then it passes
