Feature: Collection runner with simple assertions

  @AC-COLL-RUN-01 @suite:e2e
  Scenario: Sequential run
    Given a collection of three requests against /mcp
    When the user clicks Run all
    Then requests are sent in order, each finishes before the next starts, and a summary shows 3 passed

  @AC-COLL-RUN-02 @suite:ui-logic
  Scenario: Assertion failure reported
    Given an assertion result.tools.length equals 99
    When the run executes
    Then that request is marked failed with expected 99, got <n>

  @AC-COLL-RUN-03 @suite:e2e
  Scenario: Stop on first failure
    Given stop-on-failure enabled and request 1 of 3 fails
    When the run executes
    Then requests 2 and 3 are marked not run

  @AC-COLL-RUN-04 @suite:e2e
  Scenario: Duration assertion
    Given an assertion duration < 200 ms on a request to ?delay=300
    When the run executes
    Then the request fails with the measured duration shown

  @AC-COLL-RUN-05 @suite:ui-logic
  Scenario: JUnit export
    Given a finished run with 2 passes and 1 failure
    When the user exports JUnit
    Then the XML has tests="3" failures="1" and the failure message

  @AC-COLL-RUN-06 @suite:e2e
  Scenario: Cancellable
    Given a run against /hang
    When the user clicks Stop
    Then the in-flight request is aborted within 1 second and the run is marked stopped
