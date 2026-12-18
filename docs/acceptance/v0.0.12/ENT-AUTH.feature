Feature: Enterprise-managed authorization (ID-JAG) and DPoP

  @AC-ENT-AUTH-01 @suite:ui-logic
  Scenario: ID-JAG flow traced
    Given a mock enterprise IdP and authorization server
    When the user signs in
    Then each exchange step appears in the trace and the token is used
