Feature: Approval gate and safety controls for model-initiated tool calls

  @AC-AGENT-SAFETY-01 @suite:ui-logic
  Scenario: Ask by default
    Given a fresh session and a tool with no annotations
    When the model calls it
    Then approval is required

  @AC-AGENT-SAFETY-02 @suite:ui-logic
  Scenario: Reject returns an error to the model
    Given an approval card
    When the user clicks Reject
    Then an error is returned to the model

  @AC-AGENT-SAFETY-03 @suite:ui-logic
  Scenario: Auto-approve only for read-only tools
    Given a tool annotated readOnlyHint: true and one without
    When the user opens each tool's settings
    Then only the read-only tool allows auto-approve

  @AC-AGENT-SAFETY-04 @suite:ui-logic
  Scenario: Destructive always asks
    Given a tool annotated destructiveHint: true with auto-approve forced in state
    When the model calls it
    Then approval is still required

  @AC-AGENT-SAFETY-05 @suite:ui-logic
  Scenario: Edit before approving
    Given an approval card
    When the user edits an argument and approves
    Then the edited argument is sent

  @AC-AGENT-SAFETY-06 @suite:ui-logic
  Scenario: Settings reset on reload
    Given auto-approve enabled for a read-only tool
    When the page reloads
    Then auto-approve is disabled
