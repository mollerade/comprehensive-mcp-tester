Feature: Connect to Ollama and LM Studio local models

  @AC-AGENT-LLM-01 @suite:ui-logic
  Scenario: Ollama detected
    Given the mock LLM on the Ollama port
    When the user opens the Playground
    Then Ollama is detected

  @AC-AGENT-LLM-02 @suite:ui-logic
  Scenario: LM Studio detected
    Given the mock LLM on the OpenAI-compatible path
    When the user enters its base URL
    Then LM Studio is detected

  @AC-AGENT-LLM-03 @suite:ui-logic
  Scenario: Tool conversion
    Given the tools returned by mock /mcp
    When toProviderTools(tools, 'openai') runs
    Then OpenAI tool definitions are returned

  @AC-AGENT-LLM-04 @suite:ui-logic
  Scenario: Unreachable model explained
    Given no model server running
    When the user opens the Playground
    Then an unreachable explanation is shown

  @AC-AGENT-LLM-05 @suite:hosts
  Scenario: LLM route is loopback-only by default
    Given the local host without LLM_ALLOWED_HOSTS
    When a /llm request targets http://10.0.0.5:11434
    Then it is refused with 403

  @AC-AGENT-LLM-06 @suite:hosts
  Scenario: LLM route has the proxy's protections
    Given the local host
    When a /llm request comes from a foreign Origin
    Then it is refused with 403
