Feature: Variables and environments with in-memory secrets

  @AC-VARS-01 @suite:e2e
  Scenario: Substitution everywhere
    Given variable name=echo and a header X-Env: {{env}} with env=dev
    When the user sends tools/call with "name": "{{name}}"
    Then the mock receives tool name echo and header X-Env: dev

  @AC-VARS-02 @suite:e2e
  Scenario: Undefined variable blocks send
    Given a body referencing {{missing}}
    When the user clicks Send
    Then nothing is sent and an inline error names missing

  @AC-VARS-03 @suite:ui-logic
  Scenario: JSON stays valid
    Given variable q with value a"b\c
    When it is substituted into a string argument
    Then the sent body parses and the argument equals a"b\c

  @AC-VARS-04 @suite:e2e
  Scenario: Secrets stay in memory
    Given a secret variable apiKey
    When the page is reloaded
    Then localStorage never contained its value and the variable exists with an empty value

  @AC-VARS-05 @suite:e2e
  Scenario: Secrets redacted in output
    Given secret apiKey=sk_fixture used in a header
    When the request is sent and copied as cURL
    Then the Log and the cURL text show {{apiKey}} or ***, never sk_fixture

  @AC-VARS-06 @suite:e2e
  Scenario: Environment switch
    Given environments dev and prod with different baseUrl
    When the user switches to prod and connects
    Then the connection goes to prod's URL and the status bar shows prod

  @AC-VARS-07 @suite:ui-logic
  Scenario: Escaping and built-ins
    Given a body with \{{literal}} and {{$uuid}}
    When it is sent
    Then the server receives {{literal}} and a valid RFC 4122 UUID
