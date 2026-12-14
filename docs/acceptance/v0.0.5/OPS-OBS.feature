@issue:98
Feature: Observability: structured proxy logs, /healthz and graceful shutdown
  As an operator,
  I want one structured line per proxy call, a health endpoint and a clean shutdown,
  so that I can monitor the service and deploy it behind a load balancer or in Kubernetes.

  @AC-OPS-OBS-01 @suite:hosts
  Scenario: One log line per call
    Given a proxied request with an Authorization header
    When it completes
    Then exactly one JSON line is written and it contains no header value

  @AC-OPS-OBS-02 @suite:hosts
  Scenario: Health endpoint
    Given a running host
    When GET /healthz is requested
    Then it answers 200 with the version and the policy summary

  @AC-OPS-OBS-03 @suite:hosts
  Scenario: Graceful shutdown
    Given a request in flight
    When the process receives SIGTERM
    Then the request completes and the server closes within the drain window
