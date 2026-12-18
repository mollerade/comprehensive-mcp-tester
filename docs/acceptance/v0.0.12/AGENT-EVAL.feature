Feature: Tool description evaluation with repeat runs and A/B comparison

  @AC-AGENT-EVAL-01 @suite:ui-logic
  Scenario: Selection accuracy
    Given an eval set of 5 prompts and a mock LLM scripted to pick the right tool for 4
    When the eval runs once
    Then selection accuracy is 0.8

  @AC-AGENT-EVAL-02 @suite:ui-logic
  Scenario: Argument validity
    Given a mock LLM that returns schema-invalid arguments for 1 of 5 prompts
    When the eval runs
    Then argument validity is 0.8

  @AC-AGENT-EVAL-03 @suite:ui-logic
  Scenario: Dry run by default
    Given any eval run
    When it finishes
    Then no tool calls were sent to the MCP server

  @AC-AGENT-EVAL-04 @suite:ui-logic
  Scenario: Repeat runs
    Given N set to 3
    When the eval runs
    Then 3 runs are recorded per prompt

  @AC-AGENT-EVAL-05 @suite:ui-logic
  Scenario: A/B comparison
    Given variant B overrides the echo description
    When the user runs A vs B
    Then A and B metrics are compared

  @AC-AGENT-EVAL-06 @suite:ui-logic
  Scenario: Export
    Given a completed eval
    When the user exports it
    Then JSON is produced
