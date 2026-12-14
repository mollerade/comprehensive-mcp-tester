@issue:97
Feature: Supply chain: pin the deploy and lint tools, drop checkout credentials, audit tools/lint
  As a maintainer,
  I want no unpinned tool to run with credentials,
  so that a compromised latest release cannot reach my deploy token.

  @AC-SEC-SUPPLY-01 @suite:tooling
  Scenario: No unpinned npx
    Given the Makefile and package.json scripts
    When the governance test scans them
    Then no npx call fetches an unpinned package

  @AC-SEC-SUPPLY-02 @suite:tooling
  Scenario: Checkouts drop credentials
    Given every workflow
    When the governance test scans them
    Then each actions/checkout sets persist-credentials: false
