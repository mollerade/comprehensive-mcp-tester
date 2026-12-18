Feature: Multi-round tool requests with input_required and inputResponses

  @AC-PROTO-MRTR-01 @suite:e2e
  Scenario: Two-round request
    Given a scenario that answers input_required once
    When the user answers and continues
    Then the retried request carries inputResponses and completes
