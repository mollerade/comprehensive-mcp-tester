@issue:13
Feature: Compliance: report panel with evidence, cancel, and JSON / Markdown export
  As a server developer running the check,
  I want a clear report that puts failures first, shows the evidence and spec link for each rule, and exports to JSON and Markdown,
  so that I can fix issues quickly and paste the result into a GitHub issue or CI artefact.

  @AC-SPEC-REPORT-01 @suite:e2e
  Scenario: Summary appears
    Given the tester is connected
    When the user clicks Check compliance
    Then a progress indicator shows, then counts for pass / warn / fail / error / not-applicable and an overall badge

  @AC-SPEC-REPORT-02 @suite:e2e
  Scenario: Failures first with evidence
    Given a run with fails and passes
    When the report renders
    Then failed rules are listed first, each expands to evidence and a spec link that opens in a new tab with rel="noopener"

  @AC-SPEC-REPORT-03 @suite:e2e
  Scenario: JSON export matches schema
    Given a completed run against /mcp
    When the user clicks Export JSON
    Then a file named compliance-<host>-<timestamp>.json downloads and validates against docs/compliance-report.schema.json

  @AC-SPEC-REPORT-04 @suite:ui-logic
  Scenario: Markdown export
    Given the same run
    When the user clicks Export Markdown
    Then the output starts with # MCP compliance report and contains a table with columns Rule, Status, Title

  @AC-SPEC-REPORT-05 @suite:e2e
  Scenario: Cancel stops the run
    Given a check running against /slow
    When the user clicks Cancel
    Then no further probe is sent after 1 second and the report is marked incomplete

  @AC-SPEC-REPORT-06 @suite:e2e
  Scenario: Phone width
    Given a 390 px wide viewport
    When a report is shown
    Then the page has no horizontal scroll and every control can be reached

  @AC-SPEC-REPORT-07 @suite:e2e
  Scenario: Status is not colour-only
    Given any report
    When a test inspects each status badge
    Then it has visible text and an aria-label naming the status
