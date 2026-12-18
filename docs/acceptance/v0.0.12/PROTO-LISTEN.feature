Feature: Subscriptions listen with per-type opt-in

  @AC-PROTO-LISTEN-01 @suite:e2e
  Scenario: Notification shown and list refreshed
    Given a scenario that sends tools/list_changed
    When the user listens for it
    Then the notification appears and the tools list refreshes
