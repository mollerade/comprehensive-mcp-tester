Feature: Tool-description security checks and rug-pull detection

  @AC-TRUST-LINT-01 @suite:compliance
  Scenario: Hidden instruction flagged
    Given a scenario whose tool description hides an instruction
    When the check runs
    Then the tool is flagged with the rule id

  @AC-TRUST-LINT-02 @suite:e2e
  Scenario: Changed description flagged
    Given a server whose description changes between two connections
    When the second connection lists tools
    Then a warning names the changed tool
