Feature: Collections of saved requests with import and export

  @AC-COLL-01 @suite:e2e
  Scenario: Save and persist
    Given a composed tools/call
    When the user saves it to collection Smoke and reloads the page
    Then Smoke contains the request with method, params and headers intact

  @AC-COLL-02 @suite:e2e
  Scenario: Keyboard reordering
    Given a collection with requests A, B, C
    When the user focuses C and presses Alt+ArrowUp twice
    Then the order is C, A, B and persists after reload

  @AC-COLL-03 @suite:ui-logic
  Scenario: Export excludes secrets
    Given a request using secret variable token
    When the collection is exported
    Then the JSON contains {{token}}, not its value, and validates against docs/collection.schema.json

  @AC-COLL-04 @suite:ui-logic
  Scenario: Round trip
    Given an exported collection file
    When it is imported into a fresh browser profile
    Then the imported collection is deep-equal to the original apart from new internal ids

  @AC-COLL-05 @suite:ui-logic
  Scenario: Invalid import rejected
    Given a JSON file missing schemaVersion
    When the user imports it
    Then nothing is added and the error names the first schema violation

  @AC-COLL-06 @suite:ui-logic
  Scenario: Newer schema warns
    Given a file with schemaVersion: 2
    When the user imports it
    Then a warning explains it was made by a newer version and asks for confirmation
