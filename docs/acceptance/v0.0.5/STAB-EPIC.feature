@issue:81
Feature: Stabilisation and security: safe proxy, correct client, safe to share, operable
  As a person relying on MCP Tester at work,
  I want the proxy, the client and the deployments to be correct, bounded and safe before new features land,
  so that a test result or a diagnosis can be trusted, and nothing I type leaks.

  @AC-STAB-EPIC-01 @suite:tooling
  Scenario: No regression across the four releases
    Given every acceptance criterion from 0.0.1 to 0.0.5
    When npm run test:trace runs on the 0.0.5 release branch
    Then every criterion is covered and passes
