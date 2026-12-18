Feature: Validate Server Cards and registry server.json

  @AC-DISC-CARDS-01 @suite:compliance
  Scenario: Broken card flagged
    Given a card missing a required field
    When the check runs
    Then it names the field
