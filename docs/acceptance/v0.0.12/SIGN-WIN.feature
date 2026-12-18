Feature: Authenticode-sign the Windows build

  @AC-SIGN-WIN-01 @suite:tooling
  Scenario: Executable signed
    Given the built exe
    When signtool verify /pa /v runs
    Then it succeeds

  @AC-SIGN-WIN-02 @suite:tooling
  Scenario: Installer signed
    Given the built installer
    When signtool verify /pa /v runs
    Then it succeeds

  @AC-SIGN-WIN-03 @suite:tooling
  Scenario: Timestamped
    Given the signed exe
    When its signature is inspected
    Then an RFC 3161 timestamp is present

  @AC-SIGN-WIN-04 @suite:tooling
  Scenario: SHA-256 digest
    Given the signed exe
    When its signature is inspected
    Then SHA-256 digest algorithm is used

  @AC-SIGN-WIN-05 @suite:tooling
  Scenario: Version resource matches
    Given package version 0.0.7
    When the exe's FileVersion is read
    Then it matches package.json version

  @AC-SIGN-WIN-06 @suite:tooling
  Scenario: Protected environment
    Given the workflow file
    When a test parses the signing job
    Then it requires the protected release environment
