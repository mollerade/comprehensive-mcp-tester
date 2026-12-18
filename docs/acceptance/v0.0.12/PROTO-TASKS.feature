Feature: Tasks extension viewer and progress display

  @AC-PROTO-TASKS-01 @suite:e2e
  Scenario: Task followed to completion
    Given a scenario whose tool returns a task
    When the user runs it
    Then the task's status updates until complete

  @AC-PROTO-TASKS-02 @suite:e2e
  Scenario: Progress shown
    Given a tool that sends progress
    When it runs
    Then the progress is displayed
