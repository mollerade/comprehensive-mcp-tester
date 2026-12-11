# ADR 0008: System font stacks instead of Google Fonts

**Status:** Accepted

## Context

`src/ui/styles.css` previously imported DM Sans and Source Code Pro from `fonts.googleapis.com` and `fonts.gstatic.com`. Every page load contacted Google, failed offline or behind corporate firewalls, and forced the Content-Security-Policy ([`src/core/security-headers.js`](../../src/core/security-headers.js)) to allow external origins.

## Decision

Remove the Google Fonts `@import` and use system font stacks (`system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` and `ui-monospace, 'SF Mono', Menlo, Consolas, monospace`). Set `font-src 'none'` and remove external origins from `style-src` in `CONTENT_SECURITY_POLICY`.

## Consequences

- Zero external network requests on page load; the UI works completely offline and behind corporate proxies.
- `dist/index.html` stays small without bundling WOFF2 font files.
- Typography follows each operating system's native UI and monospace fonts.
