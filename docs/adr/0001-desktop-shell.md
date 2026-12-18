# ADR 0001 (Desktop): Desktop Shell Adapter

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

Corporate users on macOS and Windows want a native launcher that starts the local Node host on a free loopback port (`127.0.0.1`), enforces single-instance locking, preserves all loopback security invariants (`Host` 421, `Origin` 403, `/oauth/callback`), and stops the server cleanly on quit.

## Decision

Wrap `createServer()` from `src/hosts/node-server.js` in a thin `src/hosts/desktop.js` adapter (`startDesktopHost`). The core proxy (`src/core/`) and single-file UI (`src/ui/`) remain unchanged.
