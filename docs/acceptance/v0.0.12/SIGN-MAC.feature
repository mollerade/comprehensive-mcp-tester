Feature: Sign, notarise and staple the macOS build

  @AC-SIGN-MAC-01 @suite:tooling
  Scenario: Code signature valid
    Given the built .app
    When codesign --verify --deep --strict --verbose=2 runs
    Then it succeeds

  @AC-SIGN-MAC-02 @suite:tooling
  Scenario: Notarised
    Given the built .app
    When spctl -a -vv runs
    Then Gatekeeper accepts it

  @AC-SIGN-MAC-03 @suite:tooling
  Scenario: Stapled for offline use
    Given the DMG
    When xcrun stapler validate runs
    Then the ticket is stapled

  @AC-SIGN-MAC-04 @suite:tooling
  Scenario: Universal binary
    Given the main executable
    When lipo -archs runs
    Then both x86_64 and arm64 are present

  @AC-SIGN-MAC-05 @suite:tooling
  Scenario: No secrets in logs
    Given the macOS job log
    When a test scans it for the certificate password and API key fixture markers
    Then none appear

  @AC-SIGN-MAC-06 @suite:tooling
  Scenario: Keychain cleaned up
    Given the job finishes (success or failure)
    When the cleanup step runs
    Then the temporary keychain is deleted
