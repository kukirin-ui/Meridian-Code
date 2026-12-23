# meridian-mcp (`native/mcp`)

Protocol-only MCP client engine in Rust (library `mcp` + CLI binary `meridian-mcp`) for Meridian Core.

- **Zero network code**: Core sends and receives the bytes; `meridian-mcp` builds requests and reads answers.
- **Zero new external crates**: depends only on workspace `serde_json`.
- **`#![deny(unsafe_code)]`**, panic-free JSON stdin -> JSON stdout interface.

## Authoritative Specification

Implemented against the live **Model Context Protocol Specification `2026-07-28`** on `modelcontextprotocol.io`:

- Base Protocol: `https://modelcontextprotocol.io/specification/2026-07-28/basic`
- Transports Overview: `https://modelcontextprotocol.io/specification/2026-07-28/basic/transports`
- Streamable HTTP: `https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http`
- Versioning & Compatibility: `https://modelcontextprotocol.io/specification/2026-07-28/basic/lifecycle`
- Tools: `https://modelcontextprotocol.io/specification/2026-07-28/server/tools`
- Elicitation: `https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation`

## Operations (One JSON on stdin -> One JSON on stdout)

1. `request`: `{ "op": "request", "method": "...", "params": {...}, "id": 1 }` -> HTTP POST headers (`Content-Type`, `Accept`, `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`, optional `Mcp-Param-{Name}`) + JSON-RPC 2.0 body with `_meta`.
2. `read`: `{ "op": "read", "status": 200, "headers": {...}, "body": "..." }` -> classifies plain JSON or SSE stream into `result`, `error`, or `input_required`; cut/broken/incomplete streams are explicitly named, never guessed.
3. `tools`: `{ "op": "tools", "list": [...], "budget": 400 }` -> validates schemas (rejecting invalid `x-mcp-header` tools per spec), flags and strips untrusted model-order / prompt-injection text, and shortens descriptions to `<= budget` Unicode characters.
4. `call`: `{ "op": "call", "tool": {...}, "args": {...} }` -> validates arguments against `tool.inputSchema` (2020-12 / draft-07) and reports any mismatch in one plain English sentence.

## Rule-to-Specification Mapping

| Rule | Specification Section (`2026-07-28`) |
| --- | --- |
| JSON-RPC `"2.0"` framing, non-null string/integer `id`, notifications omit `id` | Basic > Messages > Requests & Notifications |
| Required `_meta` fields (`io.modelcontextprotocol/protocolVersion`, `clientCapabilities`) & key syntax | Basic > General fields > `_meta` |
| HTTP POST, `Content-Type: application/json`, `Accept: application/json, text/event-stream` | Streamable HTTP > Sending Messages |
| `MCP-Protocol-Version` header mirrors `_meta.io.modelcontextprotocol/protocolVersion` | Streamable HTTP > Request Metadata > Protocol Version Header |
| `Mcp-Method` (all requests) and `Mcp-Name` (`tools/call`, `resources/read`, `prompts/get`) | Streamable HTTP > Request Metadata > Standard Request Headers |
| `x-mcp-header` 6 constraints + `Mcp-Param-{Name}` extraction & tool rejection | Streamable HTTP > Custom Headers from Tool Parameters > Schema Extension & Tools > `x-mcp-header` |
| `=?base64?...?=` header value encoding (non-ASCII, whitespace, control, sentinel collision) | Streamable HTTP > Custom Headers from Tool Parameters > Value Encoding |
| Case-insensitive HTTP header matching | Streamable HTTP > Request Metadata > Case Sensitivity |
| `202 Accepted` empty body for notifications | Streamable HTTP > Sending Messages |
| `400` (`-32020`/`-32021`/`-32022`), `403` Origin rejection, `404` (`-32601`) | Streamable HTTP > Security & Endpoint, Protocol Version Header, Server Validation |
| SSE keep-alive comments ignored, no server-initiated JSON-RPC requests, cut/broken streams named | Streamable HTTP > Receiving Messages |
| Polymorphic `resultType` (`"complete"`, `"input_required"`, absent->`"complete"`, unknown->invalid) | Basic > Messages > Responses > Result Responses > ResultType |
| MRTR `InputRequiredResult` (`inputRequests`, `requestState`) | Server Features > Tools > Protocol Messages > Input Required Tool Results |
| Tool name conventions & uniqueness; untrusted tool text/annotations | Server Features > Tools > Data Types > Tool & Tool Names |
| JSON Schema 2020-12 default + draft-07, no external `$ref`, depth/node DoS bounds | Basic > JSON Schema Usage |

## What It Cannot Do

- Does not open sockets, send HTTP requests, or perform TLS/DNS (no network code; not tested against a live MCP server).
- Does not perform OAuth 2.1 token exchange or browser redirects (surfaces `401` + `WWW-Authenticate` as `input_required`).
- Does not validate JSON Schema `pattern` (regex) or `format` (e.g. `email`, `date-time`) or `if`/`then`/`else`/`dependentRequired` (no regex crate is added).
- Does not dereference external/network `$ref` URIs (explicitly rejected per spec).
- Does not manage stateful legacy `2024-11-05` HTTP+SSE GET endpoints or resumable `Last-Event-ID` reconnection loops.
