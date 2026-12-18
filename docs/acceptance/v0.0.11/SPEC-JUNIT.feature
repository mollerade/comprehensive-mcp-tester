Feature: The compliance report as JUnit XML, wherever the report is

  @AC-SPEC-JUNIT-01 @suite:e2e
  Scenario: Download from the Compliance tab
    Given a finished compliance check
    When the user clicks Download JUnit
    Then an .xml file downloads with one test case per rule, and failing rules carry a failure

  @AC-SPEC-JUNIT-02 @suite:compliance
  Scenario: Returned by the host
    Given a POST to /compliance
    When the check finishes
    Then the answer carries junit next to markdown, with one test case per rule

  @AC-SPEC-JUNIT-03 @suite:compliance
  Scenario: From the command line
    Given npm run compliance with --junit
    When the server fails a rule
    Then JUnit XML is printed, the exit code is still 1, and --json with --junit is a usage error
