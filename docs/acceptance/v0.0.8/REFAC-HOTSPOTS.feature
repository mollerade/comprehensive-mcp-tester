Feature: Refactor the worst complexity offenders (#106)

  @AC-REFAC-HOTSPOTS-01 @suite:tooling
  Scenario: Baseline shrinks
    Given the refactored files
    When npm run lint runs
    Then none of the named functions is in the baseline

  @AC-REFAC-HOTSPOTS-02 @suite:ui-logic
  Scenario: Chart geometry tested
    Given a set of probes with failures
    When chartGeometry runs
    Then segments break at failures and a lone success is a dot

  @AC-REFAC-HOTSPOTS-03 @suite:ui-logic
  Scenario: Suggestions follow $ref and anyOf
    Given a required parameter defined by $ref or anyOf
    When a suggested request is built
    Then the parameter gets a non-null suggestion
