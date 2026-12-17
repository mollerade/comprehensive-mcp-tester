Feature: Credentials stay out of the Log's request headers

  @AC-SEC-LOG-01 @suite:e2e
  Scenario: Credentials are hidden in the Log
    Given the user is signed in with a bearer token
    When a request is logged and its entry is opened
    Then the Authorization header reads Bearer [redacted, <n> chars], the token appears nowhere on the page or in the stored Log, and the server still receives it
