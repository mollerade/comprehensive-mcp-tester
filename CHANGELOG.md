# Changelog

All notable changes to MCP Tester are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The project is pre-1.0, so any release may change behaviour (see [Stability guarantees](README.md#stability-guarantees)).

Releases start at 0.0.1 and each one increments the version by exactly 0.0.1 ([policy](docs/POLICIES.md#versioning)). The 0.8.0 to 0.10.0 entries below record the history before releases started: those numbers were set in the files but never tagged or released, and their dates are those of the commits that set them.

## [Unreleased]

## [0.0.12] - 2026-12-18

### Added

- **Multi-round tool requests (MRTR)** (`src/ui/js/protocol.js`): handle `resultType: "input_required"`, collect `inputResponses`, and retry with mock scenario `/scenario/mrtr/mcp` ([#111](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/111)).
- **`subscriptions/listen`** (`src/ui/js/protocol.js`): per-type opt-in, `io.modelcontextprotocol/subscriptionId` tracking, notifications panel, and automatic `tools/list_changed` refresh ([#112](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/112)).
- **Tasks & progress**: `tasks/get` task viewer and `notifications/progress` tracking by `progressToken` ([#113](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/113)).
- **Console, templates & completion**: `resources/templates/list`, `completion/complete`, and raw JSON-RPC request console ([#114](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/114)).
- **Headless CI compliance gate**: `--baseline`, `--junit-out`, and `--spec-version` flags on `scripts/compliance.mjs`, plus `.github/actions/compliance/action.yml` ([#115](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/115)).
- **Tool-description security & rug-pull detection**: `MCP-TRUST-001` rule (`src/core/compliance/rules/trust.js`) and per-server description hash comparison across connections ([#116](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/116)).
- **Redacted session audit log**: `exportAuditLog()` exporting Log and exchanges with credentials and secret variables redacted ([#119](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/119)).
- **Server Card & registry `server.json` validators**: `validateServerCard()` and `validateRegistryServer()` flagging missing required fields ([#121](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/121)).
- **Corporate HTTP proxy & custom CA**: `HTTPS_PROXY` / `HTTP_PROXY` / `NO_PROXY` and `MCP_TESTER_CA_CERT` support in `src/hosts/guarded-fetch.js` ([#118](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/118)).
- **Enterprise-managed authorization (ID-JAG) & experimental DPoP**: `exchangeIdJagToken()` and `createDpopProof()` traced in `auth.trace` ([#117](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/117)).
- **Docker image**: Multi-stage non-root `Dockerfile` and `.dockerignore` for the Node host ([#24](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/24)).
- **Docker GHCR workflow**: Multi-arch (`linux/amd64`, `linux/arm64`) release-tag workflow with smoke gate, vulnerability gate, SBOM, and SLSA provenance attestations ([#25](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/25)).
- **Agent playground & evaluation**: `/llm` loopback-guarded route (`src/core/llm.js`), Ollama/LM Studio detection, tool-calling loop with read-only/destructive approval gates, and repeat/A-B eval (`src/ui/js/agent.js`, [#30](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/30), [#31](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/31), [#32](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/32), [#33](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/33), [#34](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/34)).
- **Local stdio bridge**: Opt-in local Node stdio JSON-RPC bridge (`src/hosts/stdio-bridge.js`, ADR 0003 amendment, [#120](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/120)).
- **Desktop host & signing workflows**: Desktop loopback adapter (`src/hosts/desktop.js`, `docs/adr/0001-desktop-shell.md`) and macOS/Windows signing workflow (`.github/workflows/desktop.yml`, [#26](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/26), [#27](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/27), [#28](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/28), [#29](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/29)).

## [0.0.11] - 2026-12-17

### Added

- **Variables & environments** with in-memory secrets (`src/ui/js/vars.js`): `{{var}}` substitution in URL, headers, and JSON bodies, built-ins `{{$uuid}}` and `{{$timestamp}}`, `\{{literal}}` escaping, undefined-variable send blocking, and secret redaction in Log and cURL ([#20](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/20)).
- **Collections** (`src/ui/js/collections.js`, `docs/collection.schema.json`): save, keyboard-reorder (`Alt+ArrowUp`/`ArrowDown`), export without secrets (`schemaVersion: 1`), and schema-validated import with newer-version warning ([#21](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/21)).
- **Collection runner** (`src/ui/js/runner.js`): sequential execution, declarative assertions (`status`, `kind`, `duration_lt`, `path_equals`, `path_contains`), stop-on-first-failure, in-flight cancellation, and JUnit XML export ([#22](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/22)).
- **Edit & replay** on any logged request: edit the JSON body and send it again, with a fresh JSON-RPC id ([#17](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/17)).
- A replay now shows its result in the opened Log entry, compared with the original response: status, time change, and the changed lines side by side.
- An **Include secrets in the next copy** switch next to Copy cURL and Copy PowerShell. Copies use `$MCP_TOKEN` / `$MCP_API_KEY` placeholders unless it is on, and it turns itself off after one copy ([#18](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/18)).
- **Download JUnit** in the Compliance tab, `junit` in the `/compliance` response, and `--junit` in `npm run compliance`.

### Fixed

- The Flow tab drew a normal fallback from `server/discover` to `initialize` as a failure, and marked the later steps as not reached. The refused probe is now drawn as a dashed "refused, fell back" step, and the Mermaid export says the same.
- Replay compared the request with the response, and the comparison was never shown. It now compares the original response with the replay's.
- Copy cURL could send the session header twice (`Mcp-Session-Id` and `mcp-session-id`), so the copied command failed with "Session not found". It now carries the live session and protocol version once.

### Security

- The Log stored and showed request headers in full, including `Authorization` and API-key headers, since 0.0.6. Credential headers are now redacted in the Log; Copy cURL still uses placeholders or, when asked, your live credentials.

## [0.0.10] - 2026-12-16

### Added

- Request replay, edit, and diff helpers (`src/ui/js/replay.js`): `replayLogEntry()`, `replayBodyFrom()`, `replayDiff()`, and Log entry actions blocking replay of OAuth token/authorization requests ([#17](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/17)).
- Copy any logged request as POSIX cURL or PowerShell `Invoke-RestMethod` (`src/ui/js/curl.js`), redacted by default with `$MCP_TOKEN`/`$MCP_API_KEY` (`$env:MCP_TOKEN`/`$env:MCP_API_KEY`), safe shell quoting, protocol headers, and one-shot secret opt-in ([#18](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/18)).

### Fixed

- Guarded `findCall()` in `tests/e2e.test.mjs` against `body: null` recorded mock calls.

## [0.0.9] - 2026-12-15

### Added

- Log-driven hints engine (`src/ui/js/hints.js`) covering 401 without challenge, Accept/406, allowlist policy block, timeout, expired legacy session (with Reconnect action), DNS/TLS failure, and HTML/SSO interstitial responses, dismissible per server in memory ([#14](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/14)).
- Connection flow model and inline SVG diagram (`src/ui/js/flow.js`, **Flow** tab) built deterministically from the Log with zero external resources and clickable steps that jump to the matching Log entry ([#15](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/15)).
- Mermaid sequence diagram export (`flowToMermaid()`, **Copy Mermaid**, and **Download .md**) with failure annotations, label escaping, secret redaction, tester version, and server host ([#16](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/16)).

## [0.0.8] - 2026-12-14

### Added

- Refactored complexity hotspots: `chartGeometry()` / `svgAxes()` / `svgPath()` (`src/ui/js/diagnostics-chart.js`), `percentiles()` / `streaks()` / `counts()` (`diagnostics.js`), `hintValue()` / `SUGGEST_BY_TYPE` with `$ref`, `anyOf`, `oneOf`, `allOf`, and `exclusiveMinimum` (`schema.js`), split `auth.js` into `auth-core.js`, `auth-flows.js`, and `auth-view.js`, extracted `views.js` tool detail/hydration helpers, and introduced a shared host route table `src/core/routes.js` ([#106](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/106)).
- Replaced inline `on*=` event handlers with `data-action`/`data-input`/`data-change`/`data-keydown`/`data-hover` attributes and a single delegated listener (`src/ui/js/events.js`), added assembled-client `no-undef` linting (`tools/lint/run.mjs`), and switched CSP `script-src` to a build-time `'sha256-...'` hash without `'unsafe-inline'` ([#107](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/107)).
- Centralized connection state writes behind named transitions (`connectStart`, `connectFail`, `connected`, `sessionSet`, `eraSet`, `serverUrlSet`, `disconnectState`) in `src/ui/js/state.js` ([#108](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/108)).
- Added per-file client coverage via `vm.Script` with real filenames across all UI logic suites, `scripts/check-coverage.mjs` (`npm run coverage`), and an enforced line coverage floor (`100%` — `3353/3353` lines across all 22 client files) ([#109](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/109)).

### Changed

- Fixed `scripts/version.mjs` to fall back to the newest released `## [X.Y.Z]` heading in `CHANGELOG.md` in git repositories without `v*` tags.
- Synced with upstream `mollerade/comprehensive-mcp-tester` (`9447a11`), bringing in the `actions/setup-node` `v7.1.0` bump.
- Aligned all remaining pinned GitHub Actions: `actions/setup-node` `v7.0.0` → `v7.1.0` (`ci.yml`, `release.yml`), `actions/upload-artifact` `v7.0.1` → `v7.0.2` (`ci.yml`, `release.yml`), and `github/codeql-action/{init,analyze,upload-sarif}` `v4.38.2` → `v4.38.3` (`codeql.yml`, `scorecard.yml`).
- Bumped `mkdocs-material` from `9.7.7` to `9.8.2` in `docs/manual/requirements.in` and `docs/manual/requirements.txt` (with updated SHA-256 hashes).

## [0.0.7] - 2026-12-12

### Added

- Conformance suite mapping (`docs/compliance-mapping.md`) and pure JUnit XML export (`complianceJunit()` in `src/core/compliance/report.js`) ([#105](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/105)).
- Automatic scope union step-up helper (`unionScopes()`) on HTTP 403 `insufficient_scope` responses in `src/ui/js/auth.js` ([#45](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/45)).
- External [`passmcp`](https://github.com/sebastienrousseau/passmcp) integration guide (`docs/PASSMCP.md`), `scripts/check-passmcp.mjs`, and `make passmcp` target with zero runtime JS dependencies added ([#132](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/132)).

## [0.0.6] - 2026-12-12

### Added

- ADR 0009 recording `POST /compliance` on both hosts so the modern ES module compliance engine stays shared across Node, Cloudflare Worker, and future CLI ([#103](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/103)).
- W3C `traceparent` generated per request in `_meta` and `traceId` logged by `src/core/proxy-log.js` ([#104](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/104)).
- Unified exchange recorder (`state.exchanges`) keeping request headers, all SSE messages, and timing, with request headers shown in the Log ([#102](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/102)).
- JSON-RPC, HTTP transport, and legacy/stateless lifecycle compliance rules and Compliance tab (`POST /compliance`) integrated from upstream (`mollerade/comprehensive-mcp-tester`), plus `docs/compliance-report.schema.json` ([#10](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/10), [#13](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/13)).

## [0.0.5] - 2026-12-12

### Added

- Structured JSON proxy access logs (`src/core/proxy-log.js`, no headers or bodies), `GET /healthz` returning `{ ok, version, policy }`, `SIGTERM` graceful drain on the local Node host, and `[observability] enabled = true` in `wrangler.toml` ([#98](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/98)).
- Operations guide (`docs/OPERATIONS.md`) and refreshed `docs/ARCHITECTURE.md` ([#100](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/100)).
- Memoised and gzipped HTML responses on the local Node host, a 512 KB Worker bundle size budget in `scripts/build.mjs`, and capped mock call history when run standalone ([#101](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/101)).

### Changed

- Proxy HTML responses now report an expired Cloudflare Access session hint, and policy 403 responses name `MCP_TESTER_ALLOWED_TARGETS` ([#99](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/99)).
- Completes the stabilisation and security epic across v0.0.2 to v0.0.5 ([#81](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/81)).

## [0.0.4] - 2026-12-12

### Changed

- Replaced Google Fonts `@import` in `src/ui/styles.css` with system font stacks and removed external font/style origins from `CONTENT_SECURITY_POLICY` ([ADR 0008](docs/adr/0008-system-fonts-no-external-origins.md), [#71](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/71)).
- Shared `baseHeaders()` in `src/core/security-headers.js` across both Node and Worker hosts (`nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store`) ([#96](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/96)).
- Isolated OAuth pop-ups (`popup.opener = null`) with `BroadcastChannel` hand-back, escaped `'` in `esc()`, guarded `null` property schemas, stripped URL query/userinfo from diagnostic exports, and collapsed newlines in `mdCell` ([#96](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/96)).
- Removed unpinned `npx` calls from `package.json` and `Makefile`, added `persist-credentials: false` to all workflow checkouts, and added `npm audit --prefix tools/lint` to CI ([#97](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/97)).

## [0.0.3] - 2026-12-11

### Added

- Protocol version picker (`Auto`, `2026-07-28`, `2025-11-25`) next to Connect, with Log entries explaining the negotiation path taken ([#95](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/95)).
- Diagnostics `ping` probe option ([#92](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/92)).
- Output schema validation (`structuredContent` against `outputSchema`) and expired access token warnings ([#93](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/93)).

### Changed

- Spec-compliant SSE parser (`parseSSE`, supporting CR/LF/CRLF, optional space after `data:`, comments, and multi-line `data:`) and JSON-RPC `id` matching (`pickSSEResponse`), logging extra notifications/messages ([#89](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/89)).
- Paginated `tools/list`, `resources/list`, and `prompts/list` via `nextCursor` (up to 50 pages), gated on advertised server capabilities ([#90](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/90)).
- Legacy session handling per 2025-11-25: probes never overwrite `state.sessionId`, HTTP 404 on a live session re-initialises and retries once, and Disconnect sends `DELETE` with `mcp-session-id` ([#91](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/91)).
- Non-overlapping Diagnostics monitor (`setTimeout` after each probe settles) and stable control bar (`#diagBody` updates only) ([#92](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/92)).
- Log renders headers only and expands bodies on demand, inserts new entries incrementally, and keeps full bodies for the newest 50 entries with a 64 KB preview for older entries ([#94](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/94)).

### Fixed

- Tool results with `isError: true` render as errors, `handleConnect` catches synchronous/async `negotiate()` errors, `pickVersion` validates date strings, and `parseQuery` tolerates malformed `%` escapes ([#93](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/93)).

## [0.0.2] - 2026-12-11

### Added

- `.compliance.yml`, `GEMINI.md` (importing `AGENTS.md`), and `REUSE.toml` (configured for `PolyForm-Noncommercial-1.0.0`) to align repository governance and compliance metadata with `sebastienrousseau/standards`.

### Fixed

- Updated `tools/lint` dependencies (`cross-spawn`, `eslint`, `eslint-plugin-sonarjs`) to resolve Dependabot alert #4 and `npm audit` findings in `tools/lint` (supersedes PR #124).

## [0.0.1] - 2026-10-02

### Added

- The licence: PolyForm Noncommercial License 1.0.0, chosen by the upstream author, in `LICENSE`, `package.json` and the README ([#51](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/51), [#46](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/46)).
- `npm run test:ci`: every suite with a JUnit report per Node version; CI uploads the reports and lists failing tests by acceptance criterion in the job summary. The e2e suite fails instead of skipping when Chromium is missing and `CI=true`, and every CI job has a timeout of 15 minutes or less ([#6](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/6)).
- `npm run version:bump` and `npm run version:check`: the next version (exactly +0.0.1) set everywhere at once, the changelog's Unreleased section dated, and CI rejecting any other version. The UI header and the first line of the built Worker show the version ([#7](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/7)).
- A lint gate: ESLint in CI at zero findings, the client held to ES5 classic scripts, and the complexity ceilings enforced with a baseline of existing offenders that may only shrink. ESLint installs from `tools/lint`, so the project's own install stays Playwright only ([#43](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/43)).
- A Content-Security-Policy on the page from both hosts: requests only to its own origin, no framing, no rebasing or posting forms elsewhere ([#41](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/41)).
- CodeQL, OpenSSF Scorecard, dependency review, `npm audit` and registry-signature checks in CI, with every GitHub Action pinned by commit; a devcontainer checked in CI to boot to a green test suite; a pre-commit configuration; `AGENTS.md` (which `CLAUDE.md` now imports), `GOVERNANCE.md`, `SUPPORT.md` and `CITATION.cff`. Releases also ship their Sigstore provenance bundle ([#56](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/56)).
- `docs/packaging.md` for anyone repackaging the tool, and a CI check that the build is reproducible: the same commit gives byte-identical files ([#55](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/55)).
- A release pipeline: each signed `v*` tag publishes a GitHub release with the built files, a CycloneDX SBOM, `SHA256SUMS`, and Sigstore-signed build provenance, after a preflight on the tag and every version reference, and reads the published release back ([#54](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/54)).
- A user manual built from the repository's Markdown and published to GitHub Pages on each release, architecture decision records in `docs/adr/`, and a CI check that every relative link and anchor resolves ([#53](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/53)).
- A `Makefile`: `make check` runs the offline CI gate, and `make install` / `make uninstall` install the local server as an `mcp-tester` command, honouring `PREFIX` and `DESTDIR` ([#52](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/52)).
- Acceptance-criteria traceability check, `npm run test:trace`: every criterion in `docs/acceptance/` needs a test titled with its ID, and CI runs it ([#4](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/4)).
- Mock server scenario registry: every behaviour is a named scenario on `/scenario/<name>/mcp`, listed by `GET /__scenarios`, with seven deliberate spec violations, a `?delay=<ms>` knob and `startMock({ port: 0 })` for tests ([#5](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/5)).
- The spec compliance rule engine (`src/core/compliance/`): rules as data, graded against the protocol version the server claims; the build now fails if `src/core/` reaches for a platform-specific API ([#9](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/9)).
- A logo, and stated policies for versioning (every release is +0.0.1), deprecation (announced, then kept for at least one release) and the Node.js floor (the oldest LTS still in maintenance), in `docs/POLICIES.md`.
- `ROADMAP.md`, `CHANGELOG.md`, `DEVELOPMENT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `docs/ARCHITECTURE.md`, `docs/POLICIES.md`, `docs/STANDARDS.md`, issue and PR templates, Dependabot, and a docs-lint CI job.

### Deprecated

- `ALLOWED_ORIGINS`, in favour of `MCP_TESTER_ALLOWED_TARGETS`. It keeps working, with a warning at startup (local server) or in the Worker log, for at least one more release ([#88](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/88)).

### Changed

- **Version numbering restarts at 0.0.1.** Nothing was ever released under 0.8.0 to 0.10.0, so the first release is 0.0.1 under the versioning policy; until then the version reads 0.0.0.
- **Node.js 22 or later is now required** (was 20). Node 20 reached end of life on 2026-04-30; CI now tests Node 22 and 24 ([#58](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/58)).
- README restructured into the standard layout; the roadmap moved to `ROADMAP.md`.
- Operator settings, validated by both hosts: `MCP_TESTER_ALLOWED_TARGETS` (origins such as `https://developer.hsbc.com`, replacing hostnames), and ceilings for the timeout (`MCP_TESTER_MAX_TIMEOUT_MS`), retries (`MCP_TESTER_MAX_RETRIES`) and response size (`MCP_TESTER_MAX_RESPONSE_BYTES`). An invalid value stops the local server, or makes the Worker's `/proxy` answer a JSON 500, naming the variable. The local server prints its bind address, allowed targets and limits on start, and `mcp-tester --help` lists every setting ([#88](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/88)).
- A Cancel button on a running tool call, resource read or prompt: it frees the UI at once, stops the proxy's fetch to the server (both hosts now stop it whenever the browser goes away), and sends `notifications/cancelled` with the request's id. `wrangler.toml` sets the `enable_request_signal` compatibility flag the Worker needs for this; dashboard deployments add it under Settings. The mock server gains the `hang-call` scenario ([#86](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/86)).
- A header with an invalid name (such as `bad name`) or a line break in its value is refused with a 400 that names it, instead of crashing the proxy: the local server answered a bare 500 and the Worker Cloudflare's error 1101. The Worker now answers any unexpected error with a JSON 500 and logs the detail ([#87](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/87)).
- **Retries apply only to requests that read**: `server/discover`, lists, `ping`, `resources/read`, `prompts/get` and OAuth discovery. A `tools/call`, `initialize` or token request that times out is never sent again, so a retry cannot repeat a side effect; the Log says why it was not retried ([#85](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/85)).
- A server that answers over SSE and keeps the stream open is no longer reported as a timeout: the proxy returns as soon as the event carrying the response to the request's `id` arrives. The mock server gains the `sse-keepalive` scenario ([#84](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/84)).
- The proxy reads a server's response as a stream and stops at 8 MB, so one large or endless response can no longer exhaust the Worker or the browser. The `/proxy` envelope gains `diag.bodyBytes` and `diag.truncated`, and the Log shows the body size and says when it was cut ([#83](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/83)).
- The proxy core (`proxyMcp`) is split into small steps with their own tests: target validation, outgoing headers, one attempt, the retry loop and the two envelopes. Behaviour and the `/proxy` envelope are unchanged, and `proxyMcp` leaves the complexity baseline ([#82](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/82)).

### Fixed

- The Dependency review job failed outright on a repository whose dependency graph is switched off. It now checks first and, only when the API answers 404, skips the review with a warning annotation and a job-summary line; any other API error still fails the job.
- Six CodeQL findings: the parsed OAuth callback kept every query parameter, `__proto__` included, and now keeps only the authorization response's (`code`, `state`, `iss`, `error`, `error_description`, `error_uri`), a backslash in an error could break the diagnostics report's Markdown table, and the local server's 500 response echoed the internal error message (now logged in the terminal instead). In the mock server, the Basic-auth pattern could backtrack, `?delay=` is clamped with an explicit comparison, and a broken scenario's error goes to the test output rather than the response.
- The manual's CI build failed when a pinned Python package had been released minutes earlier and a PyPI mirror had not caught up; the install now retries, and Dependabot proposes updates only after a 7-day cooldown.
- The trace, README and link checks, the build and the mock server silently exited 0 without doing anything when run from a path that goes through a symlink; a check could pass without having run ([#62](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/62)).
- The request Log kept every entry, so a health monitor left running grew memory and re-render cost without bound; it now keeps the newest 1000 ([#40](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/40)).
- With pop-ups blocked, sign-in saved a client secret, if one was entered, in `sessionStorage` across the redirect. It is no longer saved; a sign-in that needs it asks for it again on return ([#42](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/42)).
- The local server silently exited without starting when run from a path that goes through a symlink (for example macOS's `/tmp` or a Homebrew prefix), and with `PORT=0` it announced port 0 instead of the port it bound.
- `package-lock.json` recorded the project as version 0.8.0 while `package.json` said 0.10.0; the two now always agree, and CI checks it.
- A late response from a previous connection no longer overwrites the current server's tools, session, auth challenge or diagnostics, and a disconnect drops in-flight work ([#39](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/39)).
- The OAuth flow refuses a non-https authorization endpoint (http only on loopback), so a hostile authorization server cannot send the pop-up to a `javascript:` or `data:` URL ([#38](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/38)).
- Untrusted MCP schema names are escaped in form field ids, closing a DOM-XSS path ([#37](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/37)).
- The OAuth end-to-end tests no longer fail intermittently in CI ([#36](https://github.com/sebastienrousseau/comprehensive-mcp-tester/issues/36)).

## [0.10.0] - 2026-09-25

### Added

- Authentication per the MCP 2026-07-28 authorization spec: 401/403 challenge, protected resource and authorization server metadata discovery, CIMD and DCR registration, authorization code with PKCE and the `iss` check, `resource` on every request; bearer, API-key header and client credentials modes.
- Pop-up sign-in with a redirect fallback that resumes on `/oauth/callback`.

### Changed

- The Cloudflare Worker is no longer an open CORS proxy: `/proxy` rejects foreign origins and sends no CORS grants.

## [0.9.0] - 2026-09-25

### Added

- The 2026-07-28 stateless protocol (`server/discover`, per-request `_meta`, mirrored headers), with fallback to the `initialize` handshake.

## [0.8.0] - 2026-09-25

### Added

- First release: one codebase served as a Cloudflare Worker and a local Node server, with the MCP proxy core, the single-file UI, diagnostics and the health monitor.

[Unreleased]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.12...HEAD
[0.0.12]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.11...v0.0.12
[0.0.11]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.10...v0.0.11
[0.0.10]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.9...v0.0.10
[0.0.9]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.8...v0.0.9
[0.0.8]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.7...v0.0.8
[0.0.7]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.6...v0.0.7
[0.0.6]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.5...v0.0.6
[0.0.5]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.4...v0.0.5
[0.0.4]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.3...v0.0.4
[0.0.3]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.2...v0.0.3
[0.0.2]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/sebastienrousseau/comprehensive-mcp-tester/compare/73359a7...v0.0.1
[0.10.0]: https://github.com/mollerade/comprehensive-mcp-tester/commit/73359a7
[0.9.0]: https://github.com/mollerade/comprehensive-mcp-tester/commit/f15ce72
[0.8.0]: https://github.com/mollerade/comprehensive-mcp-tester/commit/5bc37f5
