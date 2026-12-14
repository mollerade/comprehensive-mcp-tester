Feature: Conformance suite alignment and JUnit export (#105)

  @AC-SPEC-CONFORM-01 @suite:compliance
  Scenario: Every rule cites its sources
    Given the rule catalogue
    When the compliance suite checks it
    Then every rule has an https spec reference, and a scenario ID where the mapping lists one

  @AC-SPEC-CONFORM-02 @suite:compliance
  Scenario: JUnit export
    Given a graded report
    When it is exported as JUnit
    Then the file validates and has one test case per rule
