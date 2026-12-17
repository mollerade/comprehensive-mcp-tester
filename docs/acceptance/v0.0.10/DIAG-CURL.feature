Feature: Diagnostics copy any request as cURL or PowerShell, redacted by default (#18)

  @AC-DIAG-CURL-01 @suite:e2e
  Scenario: Direct, runnable command
    Given a logged tools/list against the mock
    When the user copies it as cURL and the test runs it with curl
    Then the command targets the mock URL (not /proxy) and returns the same JSON-RPC result

  @AC-DIAG-CURL-02 @suite:ui-logic
  Scenario: Redacted by default
    Given a bearer token tok_fixture_123 is set
    When the request is copied as cURL
    Then the command contains Authorization: Bearer $MCP_TOKEN and not the token

  @AC-DIAG-CURL-03 @suite:e2e
  Scenario: Opt-in secrets are not remembered
    Given the same request
    When the user ticks Include secrets, confirms, and copies twice
    Then the first copy contains the token and the second copy is redacted again

  @AC-DIAG-CURL-04 @suite:e2e
  Scenario: Shell quoting is safe
    Given a body containing it's, $HOME and a backtick
    When it is copied as cURL and executed by sh
    Then the server receives the body byte-for-byte and no expansion occurs

  @AC-DIAG-CURL-05 @suite:ui-logic
  Scenario: Protocol headers included
    Given a legacy session request
    When it is copied
    Then the command includes Accept: application/json, text/event-stream, MCP-Protocol-Version and Mcp-Session-Id

  @AC-DIAG-CURL-06 @suite:ui-logic
  Scenario: PowerShell variant
    Given the same request
    When the user copies it as PowerShell
    Then the output uses Invoke-RestMethod -Method Post with a here-string body and $env:MCP_TOKEN
