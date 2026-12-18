Feature: Exportable redacted session audit log

  @AC-ENT-AUDIT-01 @suite:ui-logic
  Scenario: Export is redacted
    Given a session with tokens and API keys
    When it is exported
    Then no credential appears in the file
