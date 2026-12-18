Feature: Chat loop that executes model tool calls against the MCP server

  @AC-AGENT-RUN-01 @suite:ui-logic
  Scenario: Tool call executed and fed back
    Given the mock LLM scripted to call echo with { "text": "hi" }
    When the user sends a prompt and approves
    Then the tool executes and its result is fed back

  @AC-AGENT-RUN-02 @suite:ui-logic
  Scenario: Invalid arguments not sent
    Given the mock LLM scripted to call echo without the required text
    When the call arrives
    Then it is not sent to the server

  @AC-AGENT-RUN-03 @suite:ui-logic
  Scenario: Hallucinated tool handled
    Given the mock LLM scripted to call does_not_exist
    When the call arrives
    Then an unknown-tool error is returned to the model

  @AC-AGENT-RUN-04 @suite:ui-logic
  Scenario: Step limit
    Given a max of 5 steps and a model that calls tools forever
    When the loop runs
    Then it stops at 5 steps

  @AC-AGENT-RUN-05 @suite:ui-logic
  Scenario: Abort
    Given a loop in progress
    When the user clicks Stop
    Then the loop stops

  @AC-AGENT-RUN-06 @suite:ui-logic
  Scenario: Linked to the Log
    Given an executed tool call
    When the user clicks it
    Then it links to the Log entry
