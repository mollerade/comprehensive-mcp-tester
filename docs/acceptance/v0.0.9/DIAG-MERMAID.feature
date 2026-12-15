Feature: Diagnostics export the connection flow as Mermaid for GitHub (#16)

  @AC-DIAG-MERMAID-01 @suite:e2e
  Scenario: Valid sequence diagram
    Given a completed connection to /secure
    When the user clicks Copy Mermaid
    Then the clipboard text starts with sequenceDiagram and parses without error

  @AC-DIAG-MERMAID-02 @suite:ui-logic
  Scenario: Failures annotated
    Given a failed connection to /secure-mixup
    When Mermaid is exported
    Then the failing step is followed by Note over text containing failed

  @AC-DIAG-MERMAID-03 @suite:ui-logic
  Scenario: Special characters escaped
    Given a tool named a;b#c "q"
    When Mermaid is exported
    Then the output still parses and the label displays the original name

  @AC-DIAG-MERMAID-04 @suite:ui-logic
  Scenario: Secrets redacted
    Given a bearer token tok_fixture_123 is set
    When Mermaid is exported
    Then the output does not contain tok_fixture_123

  @AC-DIAG-MERMAID-05 @suite:e2e
  Scenario: GitHub-ready download
    Given a completed flow
    When the user clicks Download .md
    Then the file contains a ```mermaid fence, the tester version and the server URL host
