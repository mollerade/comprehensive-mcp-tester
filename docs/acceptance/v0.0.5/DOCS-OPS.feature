@issue:100
Feature: Docs: operations guide, architecture refresh and version wording
  As an operator or contributor,
  I want accurate documents for deploying and changing the tool,
  so that I can run it safely and find my way in the code.

  @AC-DOCS-OPS-01 @suite:tooling
  Scenario: Docs build clean
    Given the updated docs
    When make links and the strict manual build run
    Then both pass
