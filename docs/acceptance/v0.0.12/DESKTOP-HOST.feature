Feature: Desktop host adapter

  @AC-DESKTOP-HOST-01 @suite:hosts
  Scenario: ADR recorded
    Given the repository
    When a test reads docs/adr/0001-desktop-shell.md
    Then the desktop shell architecture decision is recorded

  @AC-DESKTOP-HOST-02 @suite:hosts
  Scenario: Starts on a free loopback port
    Given port 8787 is already in use
    When the app launches
    Then it binds a free loopback port

  @AC-DESKTOP-HOST-03 @suite:hosts
  Scenario: Loopback security preserved
    Given the running app
    When a request arrives with a foreign Host or Origin
    Then it is rejected with 421 or 403

  @AC-DESKTOP-HOST-04 @suite:hosts
  Scenario: Single instance
    Given the app is running
    When it is launched again
    Then the second launch refuses to start a duplicate instance

  @AC-DESKTOP-HOST-05 @suite:hosts
  Scenario: Quit stops the server
    Given the app is running
    When the user quits
    Then the loopback HTTP server closes cleanly

  @AC-DESKTOP-HOST-06 @suite:hosts
  Scenario: OAuth fallback matches local
    Given the app connecting to mock /secure
    When sign-in starts
    Then the /oauth/callback route is served on the loopback host
