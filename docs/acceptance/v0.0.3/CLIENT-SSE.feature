@issue:89
Feature: Parse every valid SSE stream and match responses by id
  As a person testing a server that answers over SSE,
  I want every valid stream parsed and every message kept,
  so that results are never silently empty and progress or log messages are visible.

  @AC-CLIENT-SSE-01 @suite:ui-logic
  Scenario: No space after data:
    Given the stream data:{"jsonrpc":"2.0","id":1,"result":{}} and a blank line
    When parseSSE runs
    Then it returns one event with that JSON

  @AC-CLIENT-SSE-02 @suite:ui-logic
  Scenario: CRLF line endings
    Given two events separated by CRLF blank lines
    When parseSSE runs
    Then it returns two events

  @AC-CLIENT-SSE-03 @suite:e2e
  Scenario: Response matched by id
    Given a progress notification, then the response with id 7, then a log message
    When a request with id 7 completes
    Then the result shown is id 7's and the other two messages are in the Log
