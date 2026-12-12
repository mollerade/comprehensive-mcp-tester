@issue:90
Feature: Follow pagination and ask only for advertised capabilities
  As a person testing a server with many tools,
  I want complete lists, and no requests for capabilities the server does not offer,
  so that what I see is the server's real surface and Diagnostics counts only real failures.

  @AC-CLIENT-PAGES-01 @suite:e2e
  Scenario: All pages shown
    Given a scenario with two pages of tools
    When the user connects
    Then every tool from both pages is listed

  @AC-CLIENT-PAGES-02 @suite:e2e
  Scenario: No request for an absent capability
    Given a server without the prompts capability
    When the user connects
    Then no prompts/list is sent and Diagnostics counts no failure
