Feature: Local server behind a corporate HTTP proxy with a custom CA

  @AC-ENT-PROXY-01 @suite:hosts
  Scenario: Through a proxy
    Given a local forward proxy and HTTPS_PROXY set
    When a request is proxied
    Then it goes through the forward proxy
