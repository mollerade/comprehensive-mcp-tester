Feature: Lint the assembled script, delegated events, no unsafe-inline for scripts (#107)

  @AC-REFAC-EVENTS-01 @suite:tooling
  Scenario: No unsafe-inline for scripts
    Given the built page
    When the build self-check runs
    Then script-src carries a hash and no 'unsafe-inline'

  @AC-REFAC-EVENTS-02 @suite:tooling
  Scenario: Undefined names fail lint
    Given a misspelt cross-file call
    When npm run lint runs
    Then it fails naming the undefined identifier

  @AC-REFAC-EVENTS-03 @suite:e2e
  Scenario: No CSP violations
    Given the full e2e run
    When it completes
    Then no CSP violation is recorded
