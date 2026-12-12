@issue:101
Feature: Housekeeping: page cache and gzip, build size budget, mock memory
  As a maintainer,
  I want small efficiency fixes and a visible size budget,
  so that growth is noticed and the local server stays light.

  @AC-OPS-HOUSE-01 @suite:hosts
  Scenario: Gzip when accepted
    Given a request with Accept-Encoding: gzip
    When the page is requested
    Then it is served gzipped

  @AC-OPS-HOUSE-02 @suite:tooling
  Scenario: Size budget enforced
    Given a build whose Worker exceeds the budget
    When the build runs
    Then it fails naming the file and the budget
