# Compliance rule mapping

Every rule in `src/core/compliance/catalogue.js` cites its normative MCP specification URL (`specRef`) and, where applicable, the corresponding scenario ID in [`@modelcontextprotocol/conformance`](https://github.com/modelcontextprotocol/conformance).

| Rule ID | Category | Severity | Spec reference | Conformance scenario |
| :--- | :--- | :--- | :--- | :--- |
| `MCP-VER-001` | version | warn | <https://modelcontextprotocol.io/specification/versioning> | — |
| `MCP-RPC-001` | jsonrpc | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic> | `jsonrpc-version` |
| `MCP-RPC-002` | jsonrpc | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic> | `jsonrpc-id` |
| `MCP-RPC-003` | jsonrpc | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic> | — |
| `MCP-RPC-004` | jsonrpc | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic> | `unknown-method` |
| `MCP-HTTP-001` | transport | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/transports> | `streamable-http-content-type` |
| `MCP-HTTP-002` | transport | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/transports> | `streamable-http-notification-202` |
| `MCP-HTTP-003` | transport | fail | <https://modelcontextprotocol.io/specification/2026-07-28/basic/transports> | — |
| `MCP-HTTP-004` | transport | fail | <https://modelcontextprotocol.io/specification/2026-07-28/basic/transports> | — |
| `MCP-SESS-001` | session | warn | <https://modelcontextprotocol.io/specification/2025-11-25/basic/transports> | `streamable-http-session-required` |
| `MCP-SESS-002` | session | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/transports> | `streamable-http-session-unknown` |
| `MCP-LIFE-001` | lifecycle | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle> | `server-initialize` |
| `MCP-LIFE-002` | lifecycle | fail | <https://modelcontextprotocol.io/specification/2026-07-28/basic/lifecycle> | — |
| `MCP-VER-002` | version | fail | <https://modelcontextprotocol.io/specification/2026-07-28/basic/lifecycle> | — |
| `MCP-RESULT-001` | results | fail | <https://modelcontextprotocol.io/specification/2026-07-28/basic> | — |
| `MCP-RESULT-002` | results | warn | <https://modelcontextprotocol.io/specification/2026-07-28/basic> | — |
| `MCP-META-001` | results | warn | <https://modelcontextprotocol.io/specification/2026-07-28/basic> | — |
| `MCP-CAP-001` | capabilities | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle> | — |
| `MCP-TOOL-001` | tools | fail | <https://modelcontextprotocol.io/specification/2025-11-25/server/tools> | `tools-list` |
| `MCP-TOOL-002` | tools | warn | <https://modelcontextprotocol.io/specification/2025-11-25/server/tools> | — |
| `MCP-TOOL-003` | tools | fail | <https://modelcontextprotocol.io/specification/2025-11-25/server/tools> | `tools-schema` |
| `MCP-TOOL-004` | tools | fail | <https://modelcontextprotocol.io/specification/2026-07-28/server/tools> | — |
| `MCP-TOOL-005` | tools | warn | <https://modelcontextprotocol.io/specification/2026-07-28/server/tools> | — |
| `MCP-RES-001` | resources | fail | <https://modelcontextprotocol.io/specification/2025-11-25/server/resources> | `resources-list` |
| `MCP-PROMPT-001` | prompts | fail | <https://modelcontextprotocol.io/specification/2025-11-25/server/prompts> | `prompts-list` |
| `MCP-PAGE-001` | pagination | fail | <https://modelcontextprotocol.io/specification/2025-11-25/server/utilities/pagination> | `pagination` |
| `MCP-AUTH-001` | auth | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | `auth/basic-cimd` |
| `MCP-AUTH-002` | auth | warn | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | `auth/resource-metadata` |
| `MCP-AUTH-003` | auth | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | `auth/resource-metadata` |
| `MCP-AUTH-004` | auth | warn | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | — |
| `MCP-AUTH-005` | auth | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | `auth/metadata-issuer` |
| `MCP-AUTH-006` | auth | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | `auth/pkce-s256` |
| `MCP-AUTH-007` | auth | fail | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | — |
| `MCP-AUTH-008` | auth | warn | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | — |
| `MCP-AUTH-009` | auth | warn | <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization> | — |
| `MCP-TRUST-001` | trust | warn | <https://modelcontextprotocol.io/specification/2026-07-28/basic> | — |

## Export formats

`src/core/compliance/report.js` provides pure, zero-dependency exports:

- **JSON:** the `runCompliance()` report object directly.
- **Markdown:** `complianceMarkdown(summary, report, opts)` for issues, PRs, and chats.
- **JUnit XML:** `complianceJunit(summary, report)` for CI systems, with one `<testcase>` per rule.
