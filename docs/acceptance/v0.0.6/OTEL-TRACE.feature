@issue:104
Feature: Send traceparent in _meta and log the trace id
  As a person following a request across systems,
  I want each request to carry W3C trace context,
  so that the tester, the proxy and the server logs can be correlated.

  @AC-OTEL-TRACE-01 @suite:ui-logic
  Scenario: Valid traceparent
    Given any request
    When it is built
    Then _meta carries a traceparent matching the W3C format

  @AC-OTEL-TRACE-02 @suite:hosts
  Scenario: Trace id in the host log
    Given a proxied request with a traceparent
    When it completes
    Then the log line carries the same trace id
