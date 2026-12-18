Feature: Minimal non-root Dockerfile for the Node host

  @AC-DOCKER-IMAGE-01 @suite:hosts
  Scenario: Non-root
    Given the built image
    When a test runs id -u in the container
    Then the result is not 0

  @AC-DOCKER-IMAGE-02 @suite:hosts
  Scenario: Healthy on start
    Given a started container
    When 20 seconds pass
    Then docker inspect reports health healthy

  @AC-DOCKER-IMAGE-03 @suite:hosts
  Scenario: Env variables honoured
    Given -e ALLOWED_ORIGINS=example.com
    When the UI tries to reach the mock on another host
    Then the proxy refuses with the allowlist error

  @AC-DOCKER-IMAGE-04 @suite:hosts
  Scenario: Graceful shutdown
    Given a running container with an in-flight request to /slow
    When docker stop is sent
    Then the container exits with code 0 within 5 seconds

  @AC-DOCKER-IMAGE-05 @suite:tooling
  Scenario: Lean image
    Given the built image
    When its contents and size are inspected
    Then it is under 150 MB and contains no tests, src/ui sources or dev dependencies

  @AC-DOCKER-IMAGE-06 @suite:hosts
  Scenario: Allowed hosts extendable
    Given -e MCP_TESTER_ALLOWED_HOSTS=tester.internal
    When a request arrives with Host: tester.internal:8787
    Then it is accepted
