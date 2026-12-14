Feature: Connection state through named transitions (#108)

  @AC-REFAC-STORE-01 @suite:ui-logic
  Scenario: Transitions are the only writers
    Given the client sources
    When a lint rule or test scans them
    Then connection fields are assigned only inside the store
