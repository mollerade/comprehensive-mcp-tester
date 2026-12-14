# ADR 0009: Compliance grading runs on the host (`POST /compliance`)

**Status:** Accepted

## Context

The spec compliance rule engine in `src/core/compliance/` is modern ES module JavaScript, while the browser client in `src/ui/js/` is ES5-style classic scripts concatenated into a single HTML file (ADR 0002). Two options were considered:

1. **Rewrite the engine in ES5 inside the client**: duplicates or constrains the rule engine and keeps a future headless CLI from sharing it.
2. **Expose a `POST /compliance` endpoint on both hosts**: keeps `src/core/compliance/` as modern, platform-free ES modules reused by the Worker, the local Node server, and a future CLI.

## Decision

Expose `POST /compliance` on both hosts (Node and Cloudflare Worker). The client records exchanges and posts them (plus claimed version and probe toggle) to `/compliance`; the host calls `runCompliance()` and returns the structured report JSON.

## Consequences

- One platform-free rule engine shared across the Node host, Cloudflare Worker, and future CLI.
- No ES5 rewrite required for compliance rules.
- Both hosts enforce the same origin and content-type checks on `/compliance` as on `/proxy`.
