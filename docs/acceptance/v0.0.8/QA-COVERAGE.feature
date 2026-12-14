Feature: Coverage includes the client code and enforces a floor (#109)

  @AC-QA-COVERAGE-01 @suite:tooling
  Scenario: Client in the report
    Given a coverage run
    When it completes
    Then the report lists every file under src/ui/js

  @AC-QA-COVERAGE-02 @suite:tooling
  Scenario: Floor enforced
    Given coverage below the floor
    When CI runs
    Then the job fails
