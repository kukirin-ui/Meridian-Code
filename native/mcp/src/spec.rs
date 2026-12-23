//! Official MCP 2026-07-28 protocol constants and specification references.
//!
//! Authoritative specification:
//! - Base protocol: https://modelcontextprotocol.io/specification/2026-07-28/basic
//! - Transports overview: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports
//! - Streamable HTTP: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
//! - Versioning & Compatibility: https://modelcontextprotocol.io/specification/2026-07-28/basic/lifecycle
//! - Tools: https://modelcontextprotocol.io/specification/2026-07-28/server/tools
//! - Elicitation: https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation

/// Default MCP protocol revision implemented by this crate.
/// Spec: Streamable HTTP > Request Metadata > Protocol Version Header
pub const PROTOCOL_VERSION: &str = "2026-07-28";

/// JSON-RPC version string.
/// Spec: Basic > Messages
pub const JSONRPC_VERSION: &str = "2.0";

/// HTTP headers defined by Streamable HTTP (2026-07-28).
/// Spec: Streamable HTTP > Sending Messages & Request Metadata
pub const HEADER_CONTENT_TYPE: &str = "Content-Type";
pub const HEADER_ACCEPT: &str = "Accept";
pub const HEADER_PROTOCOL_VERSION: &str = "MCP-Protocol-Version";
pub const HEADER_METHOD: &str = "Mcp-Method";
pub const HEADER_NAME: &str = "Mcp-Name";
pub const HEADER_PARAM_PREFIX: &str = "Mcp-Param-";
/// Legacy 2025-03-26..2025-11-25 session header (only emitted if caller explicitly supplies session_id).
/// Spec: Streamable HTTP > Backward Compatibility > Earlier Streamable HTTP Revisions
pub const HEADER_LEGACY_SESSION_ID: &str = "Mcp-Session-Id";

pub const MEDIA_TYPE_JSON: &str = "application/json";
pub const MEDIA_TYPE_SSE: &str = "text/event-stream";
pub const ACCEPT_STREAMABLE_HTTP: &str = "application/json, text/event-stream";

/// Reserved _meta keys defined by Basic > General fields > _meta.
pub const META_PROTOCOL_VERSION: &str = "io.modelcontextprotocol/protocolVersion";
pub const META_CLIENT_INFO: &str = "io.modelcontextprotocol/clientInfo";
pub const META_CLIENT_CAPABILITIES: &str = "io.modelcontextprotocol/clientCapabilities";
pub const META_LOG_LEVEL: &str = "io.modelcontextprotocol/logLevel";
pub const META_SERVER_INFO: &str = "io.modelcontextprotocol/serverInfo";
pub const META_SUBSCRIPTION_ID: &str = "io.modelcontextprotocol/subscriptionId";
pub const META_PROGRESS_TOKEN: &str = "progressToken";

/// Polymorphic ResultType values.
/// Spec: Basic > Messages > Responses > Result Responses > ResultType
pub const RESULT_TYPE_COMPLETE: &str = "complete";
pub const RESULT_TYPE_INPUT_REQUIRED: &str = "input_required";

/// JSON-RPC 2.0 & MCP 2026-07-28 Error Codes.
/// Spec: Basic > Messages > Responses > Error Codes
pub const ERR_PARSE_ERROR: i64 = -32700;
pub const ERR_INVALID_REQUEST: i64 = -32600;
pub const ERR_METHOD_NOT_FOUND: i64 = -32601;
pub const ERR_INVALID_PARAMS: i64 = -32602;
pub const ERR_INTERNAL_ERROR: i64 = -32603;
pub const ERR_LEGACY_RESOURCE_NOT_FOUND: i64 = -32002;
pub const ERR_HEADER_MISMATCH: i64 = -32020;
pub const ERR_MISSING_REQUIRED_CLIENT_CAPABILITY: i64 = -32021;
pub const ERR_UNSUPPORTED_PROTOCOL_VERSION: i64 = -32022;

/// Safe IEEE 754 double-precision integer bounds (-2^53 + 1 ..= 2^53 - 1).
/// Spec: Streamable HTTP > Custom Headers from Tool Parameters > Schema Extension
pub const JS_SAFE_INT_MAX: i64 = 9_007_199_254_740_991;
pub const JS_SAFE_INT_MIN: i64 = -9_007_199_254_740_991;

/// Map a numeric JSON-RPC / MCP error code to its standard name, if defined.
/// Spec: Basic > Messages > Responses > Error Codes
pub fn error_code_name(code: i64) -> Option<&'static str> {
    match code {
        ERR_PARSE_ERROR => Some("ParseError"),
        ERR_INVALID_REQUEST => Some("InvalidRequest"),
        ERR_METHOD_NOT_FOUND => Some("MethodNotFound"),
        ERR_INVALID_PARAMS => Some("InvalidParams"),
        ERR_INTERNAL_ERROR => Some("InternalError"),
        ERR_LEGACY_RESOURCE_NOT_FOUND => Some("LegacyResourceNotFound"),
        ERR_HEADER_MISMATCH => Some("HeaderMismatch"),
        ERR_MISSING_REQUIRED_CLIENT_CAPABILITY => Some("MissingRequiredClientCapability"),
        ERR_UNSUPPORTED_PROTOCOL_VERSION => Some("UnsupportedProtocolVersion"),
        _ => None,
    }
}

/// Validate a `_meta` key name per Basic > General fields > `_meta`.
///
/// Format: optional prefix (dot-separated labels starting with a letter, ending with letter/digit,
/// interior letters/digits/hyphens, followed by `/`) + name (empty, or starts & ends with
/// ASCII alphanumeric, interior alphanumerics, `-`, `_`, `.`).
pub fn is_valid_meta_key(key: &str) -> bool {
    let (prefix, name) = match key.split_once('/') {
        Some((p, n)) => (Some(p), n),
        None => (None, key),
    };

    if let Some(p) = prefix {
        if p.is_empty() {
            return false;
        }
        for label in p.split('.') {
            if label.is_empty() {
                return false;
            }
            let bytes = label.as_bytes();
            if !bytes[0].is_ascii_alphabetic() {
                return false;
            }
            if !bytes[bytes.len() - 1].is_ascii_alphanumeric() {
                return false;
            }
            if !bytes.iter().all(|b| b.is_ascii_alphanumeric() || *b == b'-') {
                return false;
            }
        }
    }

    if name.is_empty() {
        // Spec: "Unless empty, MUST begin and end with an alphanumeric character"
        return prefix.is_some();
    }

    let nbytes = name.as_bytes();
    if !nbytes[0].is_ascii_alphanumeric() || !nbytes[nbytes.len() - 1].is_ascii_alphanumeric() {
        return false;
    }
    nbytes.iter().all(|b| b.is_ascii_alphanumeric() || matches!(*b, b'-' | b'_' | b'.'))
}

/// Returns true if the `_meta` prefix is reserved for MCP use
/// (second label is `modelcontextprotocol` or `mcp`).
/// Spec: Basic > General fields > `_meta`
pub fn is_reserved_meta_prefix(key: &str) -> bool {
    let Some((prefix, _)) = key.split_once('/') else {
        return false;
    };
    let mut labels = prefix.split('.');
    let _first = labels.next();
    matches!(labels.next(), Some("modelcontextprotocol" | "mcp"))
}

/// Returns true if the JSON value is a valid JSON-RPC / MCP request ID.
/// Spec: Basic > Messages > Requests ("Requests MUST include a string or integer ID.
/// Unlike base JSON-RPC, the ID MUST NOT be null.")
pub fn is_valid_request_id(val: &serde_json::Value) -> bool {
    match val {
        serde_json::Value::String(s) => !s.is_empty(),
        serde_json::Value::Number(n) => n.is_i64() || n.is_u64(),
        _ => false,
    }
}
