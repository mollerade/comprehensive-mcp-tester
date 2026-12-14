Feature: External passmcp verification (#132)

  @AC-QA-PASSMCP-01 @suite:tooling
  Scenario: passmcp helper and documentation are ready without JS runtime deps
    Given the repository documentation and scripts
    When the tooling suite checks passmcp integration
    Then docs/PASSMCP.md documents check, attest, and verify and scripts/check-passmcp.mjs builds valid CLI arguments
