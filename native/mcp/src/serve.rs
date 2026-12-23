//! Ops 5 & 6: serve_read & serve_write — server-side MCP Streamable HTTP (2026-07-28).
//!
//! Zero network code: Meridian Core accepts sockets/HTTP bytes and passes them here;
//! this module validates incoming HTTP requests and formats outgoing HTTP responses.
//!
//! Authoritative specification (https://modelcontextprotocol.io/specification/2026-07-28):
//! - Basic > Messages > Requests, Responses, ResultType, Error Codes, Notifications
//! - Basic > General fields > _meta
//! - Streamable HTTP > Security & Endpoint (Origin validation -> 403 Forbidden)
//! - Streamable HTTP > Sending Messages (POST only, Content-Type, Accept, 202 Accepted)
//! - Streamable HTTP > Receiving Messages (SSE framing, X-Accel-Buffering: no, notifications)
//! - Streamable HTTP > Request Metadata > Protocol Version Header (-32022, -32601 -> 404)
//! - Streamable HTTP > Request Metadata > Standard Request Headers (Mcp-Method, Mcp-Name)
//! - Streamable HTTP > Request Metadata > Custom Headers from Tool Parameters (Mcp-Param-*)
//! - Streamable HTTP > Request Metadata > Case Sensitivity
//! - Streamable HTTP > Request Metadata > Server Validation (-32020 HeaderMismatch -> 400)
//! - Server Features > Tools > Protocol Messages > Input Required Tool Results

use serde_json::{json, Map, Value};

use crate::headers::{decode_header_value, extract_x_mcp_headers, get_header_ci};
use crate::spec::{
    is_valid_meta_key, is_valid_request_id, ERR_HEADER_MISMATCH, ERR_INVALID_REQUEST, ERR_METHOD_NOT_FOUND, ERR_MISSING_REQUIRED_CLIENT_CAPABILITY,
    ERR_PARSE_ERROR, ERR_UNSUPPORTED_PROTOCOL_VERSION, HEADER_CONTENT_TYPE, HEADER_METHOD, HEADER_NAME, HEADER_PARAM_PREFIX, HEADER_PROTOCOL_VERSION,
    JSONRPC_VERSION, MEDIA_TYPE_JSON, MEDIA_TYPE_SSE, META_PROTOCOL_VERSION, PROTOCOL_VERSION, RESULT_TYPE_COMPLETE, RESULT_TYPE_INPUT_REQUIRED,
};

pub const DEFAULT_MAX_BODY_BYTES: usize = 1_048_576; // 1 MiB
pub const DEFAULT_MAX_HEADER_BYTES: usize = 16_384; // 16 KiB
pub const DEFAULT_MAX_HEADERS: usize = 64;

const DEFAULT_ALLOWED_ORIGINS: &[&str] = &["http://localhost", "http://127.0.0.1", "http://[::1]", "https://localhost", "https://127.0.0.1", "https://[::1]"];

// ============================================================================
// OP 5: serve_read
// ============================================================================

/// Validate an incoming HTTP request to an MCP Streamable HTTP endpoint.
///
/// Returns either:
/// - { ok: true, valid: true, kind: "request" | "notification", request: { ... } }
/// - { ok: true, valid: false, why: "...", error_kind: "...", response: { status, headers, body, body_json } }
pub fn serve_read(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return reject_http(400, "invalid_input", "serve_read input must be a JSON object", ERR_INVALID_REQUEST, None, None, None);
    };

    // Policy & size limits (with safe defaults)
    let max_body_bytes = obj.get("max_body_bytes").and_then(Value::as_u64).map_or(DEFAULT_MAX_BODY_BYTES, |v| usize::try_from(v).unwrap_or(usize::MAX));
    let max_header_bytes = obj.get("max_header_bytes").and_then(Value::as_u64).map_or(DEFAULT_MAX_HEADER_BYTES, |v| usize::try_from(v).unwrap_or(usize::MAX));
    let max_headers = obj.get("max_headers").and_then(Value::as_u64).map_or(DEFAULT_MAX_HEADERS, |v| usize::try_from(v).unwrap_or(usize::MAX));

    let supported_versions: Vec<String> = match obj.get("supported_protocol_versions") {
        None | Some(Value::Null) => vec![PROTOCOL_VERSION.to_string()],
        Some(Value::Array(arr)) => {
            let v: Vec<String> = arr.iter().filter_map(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string).collect();
            if v.is_empty() {
                vec![PROTOCOL_VERSION.to_string()]
            } else {
                v
            }
        }
        Some(_) => {
            return reject_http(400, "invalid_input", "'supported_protocol_versions' must be an array of strings", ERR_INVALID_REQUEST, None, None, None);
        }
    };

    let allowed_origins: Vec<String> = match obj.get("allowed_origins") {
        None | Some(Value::Null) => DEFAULT_ALLOWED_ORIGINS.iter().map(|s| (*s).to_string()).collect(),
        Some(Value::Array(arr)) => arr.iter().filter_map(Value::as_str).map(str::to_string).collect(),
        Some(_) => {
            return reject_http(400, "invalid_input", "'allowed_origins' must be an array of strings", ERR_INVALID_REQUEST, None, None, None);
        }
    };

    let Some(http_method) = obj.get("method").and_then(Value::as_str) else {
        return reject_http(400, "invalid_input", "serve_read requires string HTTP 'method'", ERR_INVALID_REQUEST, None, None, None);
    };

    let headers = match obj.get("headers") {
        None | Some(Value::Null) => Map::new(),
        Some(Value::Object(m)) => m.clone(),
        Some(_) => {
            return reject_http(400, "invalid_input", "serve_read 'headers' must be a JSON object", ERR_INVALID_REQUEST, None, None, None);
        }
    };

    let body = match obj.get("body") {
        None | Some(Value::Null) => "",
        Some(Value::String(s)) => s.as_str(),
        Some(_) => {
            return reject_http(400, "invalid_input", "serve_read 'body' must be a string", ERR_INVALID_REQUEST, None, None, None);
        }
    };

    // ------------------------------------------------------------------------
    // 1. Size limits (431 Request Header Fields Too Large, 413 Payload Too Large)
    // ------------------------------------------------------------------------
    if headers.len() > max_headers {
        return reject_http(
            431,
            "headers_too_many",
            &format!("Request has {} headers, exceeding limit of {max_headers}", headers.len()),
            ERR_INVALID_REQUEST,
            None,
            None,
            None,
        );
    }

    let mut header_bytes: usize = 0;
    for (k, v) in &headers {
        let Some(vs) = v.as_str() else {
            return reject_http(400, "invalid_header_value", &format!("Header '{k}' value must be a string"), ERR_INVALID_REQUEST, None, None, None);
        };
        header_bytes = header_bytes.saturating_add(k.len()).saturating_add(vs.len()).saturating_add(4);
        if header_bytes > max_header_bytes {
            return reject_http(
                431,
                "headers_too_large",
                &format!("Request headers exceed limit of {max_header_bytes} bytes"),
                ERR_INVALID_REQUEST,
                None,
                None,
                None,
            );
        }
    }

    if body.len() > max_body_bytes {
        return reject_http(
            413,
            "payload_too_large",
            &format!("Request body is {} bytes, exceeding limit of {max_body_bytes} bytes", body.len()),
            ERR_INVALID_REQUEST,
            None,
            None,
            None,
        );
    }

    // ------------------------------------------------------------------------
    // 2. HTTP method: POST only (Streamable HTTP > Sending Messages & Backward Compatibility)
    // ------------------------------------------------------------------------
    if !http_method.eq_ignore_ascii_case("POST") {
        let mut extra = Map::new();
        extra.insert("Allow".to_string(), Value::String("POST".to_string()));
        return reject_http(
            405,
            "method_not_allowed",
            &format!("HTTP method '{http_method}' is not allowed on MCP Streamable HTTP endpoint (only POST is supported in 2026-07-28)"),
            ERR_INVALID_REQUEST,
            None,
            None,
            Some(extra),
        );
    }

    // ------------------------------------------------------------------------
    // 3. Origin validation -> 403 Forbidden (Streamable HTTP > Security & Endpoint)
    // ------------------------------------------------------------------------
    if let Some(origin_raw) = get_header_ci(&headers, "Origin") {
        if !is_origin_allowed(origin_raw, &allowed_origins) {
            return reject_http(
                403,
                "forbidden_origin",
                &format!("Origin '{origin_raw}' is invalid or not in allowed_origins (Streamable HTTP > Security & Endpoint)"),
                ERR_INVALID_REQUEST,
                None,
                None,
                None,
            );
        }
    }

    // ------------------------------------------------------------------------
    // 4. Content-Type -> 415 Unsupported Media Type; Accept -> 406 Not Acceptable
    //    (Streamable HTTP > Sending Messages)
    // ------------------------------------------------------------------------
    let Some(ct_raw) = get_header_ci(&headers, HEADER_CONTENT_TYPE) else {
        return reject_http(415, "unsupported_media_type", "Missing Content-Type header (expected application/json)", ERR_INVALID_REQUEST, None, None, None);
    };
    let media_type = ct_raw.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    if media_type != MEDIA_TYPE_JSON {
        return reject_http(
            415,
            "unsupported_media_type",
            &format!("Unsupported Content-Type '{media_type}' (expected application/json)"),
            ERR_INVALID_REQUEST,
            None,
            None,
            None,
        );
    }

    let (accepts_json, accepts_sse) = match get_header_ci(&headers, "Accept") {
        None => (true, false),
        Some(acc_raw) => {
            let (aj, asse) = parse_accept_header(acc_raw);
            if !aj && !asse {
                return reject_http(
                    406,
                    "not_acceptable",
                    &format!("Accept header '{acc_raw}' does not allow application/json or text/event-stream (Streamable HTTP > Sending Messages)"),
                    ERR_INVALID_REQUEST,
                    None,
                    None,
                    None,
                );
            }
            (aj, asse)
        }
    };

    // ------------------------------------------------------------------------
    // 5. JSON-RPC 2.0 body parsing & framing (Basic > Messages)
    // ------------------------------------------------------------------------
    if body.trim().is_empty() {
        return reject_http(400, "parse_error", "Empty request body (expected JSON-RPC 2.0 message)", ERR_PARSE_ERROR, None, None, None);
    }

    let parsed_body: Value = match serde_json::from_str(body) {
        Ok(v) => v,
        Err(e) => {
            return reject_http(400, "parse_error", &format!("Malformed JSON body: {e}"), ERR_PARSE_ERROR, None, None, None);
        }
    };

    let Some(body_obj) = parsed_body.as_object() else {
        return reject_http(400, "invalid_request", "JSON-RPC body must be a JSON object (Basic > Messages)", ERR_INVALID_REQUEST, None, None, None);
    };

    if body_obj.get("jsonrpc").and_then(Value::as_str) != Some(JSONRPC_VERSION) {
        return reject_http(400, "invalid_request", "JSON-RPC body must include jsonrpc='2.0' (Basic > Messages)", ERR_INVALID_REQUEST, None, None, None);
    }

    // Clients MUST NOT send JSON-RPC responses (Streamable HTTP > Sending Messages)
    if body_obj.contains_key("result") || body_obj.contains_key("error") {
        return reject_http(
            400,
            "invalid_request",
            "Client MUST NOT send JSON-RPC responses over Streamable HTTP POST (Streamable HTTP > Sending Messages)",
            ERR_INVALID_REQUEST,
            None,
            None,
            None,
        );
    }

    let Some(rpc_method) = body_obj.get("method").and_then(Value::as_str) else {
        return reject_http(
            400,
            "invalid_request",
            "JSON-RPC message must include a string 'method' (Basic > Messages)",
            ERR_INVALID_REQUEST,
            None,
            None,
            None,
        );
    };
    if rpc_method.is_empty() || rpc_method.bytes().any(|b| b < 0x20 || b == 0x7F) {
        return reject_http(400, "invalid_request", "JSON-RPC 'method' must be non-empty without control characters", ERR_INVALID_REQUEST, None, None, None);
    }

    let id_opt = body_obj.get("id");
    let is_request = id_opt.is_some();
    if let Some(id_val) = id_opt {
        if !is_valid_request_id(id_val) {
            return reject_http(
                400,
                "invalid_request",
                "JSON-RPC request 'id' must be a non-empty string or integer and MUST NOT be null (Basic > Messages > Requests)",
                ERR_INVALID_REQUEST,
                None,
                None,
                None,
            );
        }
    }

    let params_obj = match body_obj.get("params") {
        None => Map::new(),
        Some(Value::Object(m)) => m.clone(),
        Some(_) => {
            return reject_http(
                400,
                "invalid_request",
                "JSON-RPC 'params' must be a JSON object (Basic > Messages > Requests)",
                ERR_INVALID_REQUEST,
                id_opt.cloned(),
                None,
                None,
            );
        }
    };

    let meta_obj = match params_obj.get("_meta") {
        None => Map::new(),
        Some(Value::Object(m)) => {
            for key in m.keys() {
                if !is_valid_meta_key(key) {
                    return reject_http(
                        400,
                        "invalid_request",
                        &format!("Invalid _meta key '{key}' (Basic > General fields > _meta)"),
                        ERR_INVALID_REQUEST,
                        id_opt.cloned(),
                        None,
                        None,
                    );
                }
            }
            m.clone()
        }
        Some(_) => {
            return reject_http(
                400,
                "invalid_request",
                "JSON-RPC 'params._meta' must be a JSON object (Basic > General fields > _meta)",
                ERR_INVALID_REQUEST,
                id_opt.cloned(),
                None,
                None,
            );
        }
    };

    // ------------------------------------------------------------------------
    // 6. Protocol version validation (Streamable HTTP > Protocol Version Header)
    // ------------------------------------------------------------------------
    let header_ver = get_header_ci(&headers, HEADER_PROTOCOL_VERSION);
    let body_ver = match meta_obj.get(META_PROTOCOL_VERSION) {
        None => None,
        Some(Value::String(s)) => Some(s.as_str()),
        Some(_) => {
            return reject_http(
                400,
                "header_mismatch",
                "_meta['io.modelcontextprotocol/protocolVersion'] must be a string",
                ERR_HEADER_MISMATCH,
                id_opt.cloned(),
                None,
                None,
            );
        }
    };

    if let Some(hv) = header_ver {
        if hv.is_empty() || !is_valid_header_chars(hv) {
            return reject_http(
                400,
                "header_mismatch",
                "MCP-Protocol-Version header contains invalid characters or is empty (Streamable HTTP > Server Validation)",
                ERR_HEADER_MISMATCH,
                id_opt.cloned(),
                None,
                None,
            );
        }
    }

    if let (Some(hv), Some(bv)) = (header_ver, body_ver) {
        if hv != bv {
            return reject_http(
                400,
                "header_mismatch",
                &format!(
                    "Header mismatch: MCP-Protocol-Version '{hv}' does not match _meta protocolVersion '{bv}' (Streamable HTTP > Protocol Version Header)"
                ),
                ERR_HEADER_MISMATCH,
                id_opt.cloned(),
                None,
                None,
            );
        }
    }

    let effective_version = match (header_ver, body_ver, is_request) {
        (Some(hv), _, _) => Some(hv),
        (None, Some(bv), false) => Some(bv),
        (None, None, false) => None,
        (None, _, true) => {
            return reject_http(
                400,
                "header_mismatch",
                "Missing required MCP-Protocol-Version header on POST request (Streamable HTTP > Protocol Version Header)",
                ERR_HEADER_MISMATCH,
                id_opt.cloned(),
                None,
                None,
            );
        }
    };

    if let Some(ver) = effective_version {
        if !supported_versions.iter().any(|s| s == ver) {
            return reject_http(
                400,
                "unsupported_protocol_version",
                &format!("Unsupported MCP protocol version '{ver}' (supported: {})", supported_versions.join(", ")),
                ERR_UNSUPPORTED_PROTOCOL_VERSION,
                id_opt.cloned(),
                Some(json!({
                    "requested": ver,
                    "supported": supported_versions,
                })),
                None,
            );
        }
    }

    // ------------------------------------------------------------------------
    // 7. Mcp-Method, Mcp-Name, and Mcp-Param-* checked against body
    //    (Streamable HTTP > Standard Request Headers & Server Validation)
    // ------------------------------------------------------------------------
    let mut validated_mcp_method: Option<String> = None;
    let mut validated_mcp_name: Option<String> = None;

    if is_request {
        let Some(raw_method_hdr) = get_header_ci(&headers, HEADER_METHOD) else {
            return reject_http(
                400,
                "header_mismatch",
                "Missing required Mcp-Method header (Streamable HTTP > Standard Request Headers)",
                ERR_HEADER_MISMATCH,
                id_opt.cloned(),
                None,
                None,
            );
        };
        if !is_valid_header_chars(raw_method_hdr) {
            return reject_http(
                400,
                "header_mismatch",
                "Mcp-Method header contains invalid characters (Streamable HTTP > Server Validation)",
                ERR_HEADER_MISMATCH,
                id_opt.cloned(),
                None,
                None,
            );
        }
        let decoded_method = match decode_header_value(raw_method_hdr) {
            Ok(s) => s,
            Err(e) => {
                return reject_http(
                    400,
                    "header_mismatch",
                    &format!("Malformed Mcp-Method header encoding: {e}"),
                    ERR_HEADER_MISMATCH,
                    id_opt.cloned(),
                    None,
                    None,
                );
            }
        };
        if decoded_method != rpc_method {
            return reject_http(
                400,
                "header_mismatch",
                &format!(
                    "Header mismatch: Mcp-Method header value '{decoded_method}' does not match body method '{rpc_method}' (Streamable HTTP > Server Validation)"
                ),
                ERR_HEADER_MISMATCH,
                id_opt.cloned(),
                None,
                None,
            );
        }
        validated_mcp_method = Some(decoded_method);

        let expected_name: Option<(&str, &str)> = match rpc_method {
            "tools/call" | "prompts/get" => {
                let Some(n) = params_obj.get("name").and_then(Value::as_str) else {
                    return reject_http(
                        400,
                        "invalid_request",
                        &format!("Method '{rpc_method}' requires string 'params.name'"),
                        ERR_INVALID_REQUEST,
                        id_opt.cloned(),
                        None,
                        None,
                    );
                };
                Some(("params.name", n))
            }
            "resources/read" => {
                let Some(u) = params_obj.get("uri").and_then(Value::as_str) else {
                    return reject_http(
                        400,
                        "invalid_request",
                        "Method 'resources/read' requires string 'params.uri'",
                        ERR_INVALID_REQUEST,
                        id_opt.cloned(),
                        None,
                        None,
                    );
                };
                Some(("params.uri", u))
            }
            _ => None,
        };

        let raw_name_hdr = get_header_ci(&headers, HEADER_NAME);
        match (expected_name, raw_name_hdr) {
            (Some((field_label, body_name)), Some(hdr_val)) => {
                if !is_valid_header_chars(hdr_val) {
                    return reject_http(
                        400,
                        "header_mismatch",
                        "Mcp-Name header contains invalid characters (Streamable HTTP > Server Validation)",
                        ERR_HEADER_MISMATCH,
                        id_opt.cloned(),
                        None,
                        None,
                    );
                }
                let decoded_name = match decode_header_value(hdr_val) {
                    Ok(s) => s,
                    Err(e) => {
                        return reject_http(
                            400,
                            "header_mismatch",
                            &format!("Malformed Mcp-Name Base64 sentinel encoding: {e}"),
                            ERR_HEADER_MISMATCH,
                            id_opt.cloned(),
                            None,
                            None,
                        );
                    }
                };
                if decoded_name != body_name {
                    return reject_http(
                        400,
                        "header_mismatch",
                        &format!(
                            "Header mismatch: Mcp-Name header value '{decoded_name}' does not match body {field_label} '{body_name}' (Streamable HTTP > Server Validation)"
                        ),
                        ERR_HEADER_MISMATCH,
                        id_opt.cloned(),
                        None,
                        None,
                    );
                }
                validated_mcp_name = Some(decoded_name);
            }
            (Some((field_label, _)), None) => {
                return reject_http(
                    400,
                    "header_mismatch",
                    &format!("Missing required Mcp-Name header for '{rpc_method}' ({field_label}) (Streamable HTTP > Standard Request Headers)"),
                    ERR_HEADER_MISMATCH,
                    id_opt.cloned(),
                    None,
                    None,
                );
            }
            (None, Some(_)) => {
                return reject_http(
                    400,
                    "header_mismatch",
                    &format!("Unexpected Mcp-Name header on method '{rpc_method}' which has no standard name/uri field (Streamable HTTP > Server Validation)"),
                    ERR_HEADER_MISMATCH,
                    id_opt.cloned(),
                    None,
                    None,
                );
            }
            (None, None) => {}
        }
    }

    // Decode all Mcp-Param-* headers (case-insensitive prefix)
    let mut custom_headers = Map::new();
    let prefix_len = HEADER_PARAM_PREFIX.len();
    for (k, v) in &headers {
        if k.len() > prefix_len && k[..prefix_len].eq_ignore_ascii_case(HEADER_PARAM_PREFIX) {
            let suffix = &k[prefix_len..];
            let raw_val = v.as_str().unwrap_or("");
            if !is_valid_header_chars(raw_val) {
                return reject_http(
                    400,
                    "header_mismatch",
                    &format!("Custom header '{k}' contains invalid characters (Streamable HTTP > Server Behavior for Custom Headers)"),
                    ERR_HEADER_MISMATCH,
                    id_opt.cloned(),
                    None,
                    None,
                );
            }
            let decoded = match decode_header_value(raw_val) {
                Ok(s) => s,
                Err(e) => {
                    return reject_http(
                        400,
                        "header_mismatch",
                        &format!("Malformed Base64 sentinel in custom header '{k}': {e}"),
                        ERR_HEADER_MISMATCH,
                        id_opt.cloned(),
                        None,
                        None,
                    );
                }
            };
            custom_headers.insert(suffix.to_string(), Value::String(decoded));
        }
    }

    // Optional x-mcp-header body-vs-header cross-check when caller supplies tool/inputSchema on tools/call
    if is_request && rpc_method == "tools/call" {
        let schema_opt = obj.get("tool").and_then(|t| t.get("inputSchema")).or_else(|| obj.get("inputSchema"));
        if let Some(schema) = schema_opt {
            if let Ok(bindings) = extract_x_mcp_headers(schema) {
                let args_val = params_obj.get("arguments").cloned().unwrap_or_else(|| json!({}));
                for binding in &bindings {
                    let mut cursor = &args_val;
                    let mut found = true;
                    for seg in &binding.property_path {
                        match cursor.as_object().and_then(|o| o.get(seg)) {
                            Some(next) => cursor = next,
                            None => {
                                found = false;
                                break;
                            }
                        }
                    }
                    let hdr_val = custom_headers.iter().find(|(hk, _)| hk.eq_ignore_ascii_case(&binding.header_suffix)).and_then(|(_, hv)| hv.as_str());

                    if !found || cursor.is_null() {
                        if hdr_val.is_some() {
                            return reject_http(
                                400,
                                "header_mismatch",
                                &format!("Header mismatch: Mcp-Param-{} was sent but parameter is absent/null in body", binding.header_suffix),
                                ERR_HEADER_MISMATCH,
                                id_opt.cloned(),
                                None,
                                None,
                            );
                        }
                    } else {
                        let Some(actual_hdr) = hdr_val else {
                            return reject_http(
                                400,
                                "header_mismatch",
                                &format!("Header mismatch: missing required Mcp-Param-{} header for body parameter", binding.header_suffix),
                                ERR_HEADER_MISMATCH,
                                id_opt.cloned(),
                                None,
                                None,
                            );
                        };
                        if !header_matches_body_primitive(actual_hdr, cursor, &binding.primitive_type) {
                            return reject_http(
                                400,
                                "header_mismatch",
                                &format!("Header mismatch: Mcp-Param-{} value '{actual_hdr}' does not match body value {cursor}", binding.header_suffix),
                                ERR_HEADER_MISMATCH,
                                id_opt.cloned(),
                                None,
                                None,
                            );
                        }
                    }
                }
            }
        }
    }

    let effective_version_owned = effective_version.map(str::to_string);
    json!({
        "ok": true,
        "valid": true,
        "kind": if is_request { "request" } else { "notification" },
        "request": {
            "id": id_opt.cloned().unwrap_or(Value::Null),
            "method": rpc_method,
            "params": Value::Object(params_obj),
            "meta": Value::Object(meta_obj),
            "protocol_version": effective_version_owned,
            "mcp_method": validated_mcp_method,
            "mcp_name": validated_mcp_name,
            "custom_headers": Value::Object(custom_headers),
            "accepts_json": accepts_json,
            "accepts_sse": accepts_sse,
        }
    })
}

// ============================================================================
// OP 6: serve_write
// ============================================================================

/// Format an outgoing MCP Streamable HTTP server response (plain JSON, SSE stream, or 202 Accepted).
pub fn serve_write(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return err("serve_write input must be a JSON object");
    };

    // Extra caller-supplied headers (reject CR/LF header injection)
    let mut headers = Map::new();
    if let Some(extra) = obj.get("headers") {
        let Some(extra_map) = extra.as_object() else {
            return err("serve_write 'headers' must be a JSON object");
        };
        for (k, v) in extra_map {
            let Some(vs) = v.as_str() else {
                return err(&format!("serve_write header '{k}' value must be a string"));
            };
            if k.is_empty() || k.bytes().any(|b| !(0x21..=0x7E).contains(&b) || b == b':') || !is_valid_header_chars(vs) {
                return err(&format!("serve_write header '{k}' has invalid name or control characters"));
            }
            headers.insert(k.clone(), Value::String(vs.to_string()));
        }
    }

    if let Some(pv) = obj.get("protocol_version").and_then(Value::as_str) {
        if pv.is_empty() || !is_valid_header_chars(pv) {
            return err("serve_write 'protocol_version' must be a valid non-empty header value");
        }
        headers.insert(HEADER_PROTOCOL_VERSION.to_string(), Value::String(pv.to_string()));
    }

    // 1. 202 Accepted for notifications (Streamable HTTP > Sending Messages)
    if obj.get("kind").and_then(Value::as_str) == Some("accepted") {
        return json!({
            "ok": true,
            "status": 202,
            "mode": "accepted",
            "headers": Value::Object(headers),
            "body": "",
        });
    }

    let mode = match obj.get("mode") {
        None => "json",
        Some(Value::String(s)) if s == "json" || s == "sse" => s.as_str(),
        Some(_) => return err("serve_write 'mode' must be 'json' or 'sse'"),
    };

    let has_result = obj.contains_key("result");
    let has_error = obj.contains_key("error");
    let has_input_req = obj.contains_key("input_required");
    let payload_count = usize::from(has_result) + usize::from(has_error) + usize::from(has_input_req);
    if payload_count != 1 {
        return err("serve_write requires exactly one of 'result', 'error', 'input_required', or kind='accepted'");
    }

    let (terminal_msg, default_status): (Value, u16) = if has_result {
        let Some(id_val) = obj.get("id") else {
            return err("serve_write with 'result' requires a non-null string or integer 'id'");
        };
        if !is_valid_request_id(id_val) {
            return err("serve_write 'id' must be a non-empty string or integer and MUST NOT be null");
        }
        let Some(res_map) = obj.get("result").and_then(Value::as_object) else {
            return err("serve_write 'result' must be a JSON object");
        };
        let mut out_res = res_map.clone();
        if !out_res.contains_key("resultType") {
            out_res.insert("resultType".to_string(), Value::String(RESULT_TYPE_COMPLETE.to_string()));
        }
        (
            json!({
                "jsonrpc": JSONRPC_VERSION,
                "id": id_val,
                "result": Value::Object(out_res),
            }),
            200,
        )
    } else if has_input_req {
        let Some(id_val) = obj.get("id") else {
            return err("serve_write with 'input_required' requires a non-null string or integer 'id'");
        };
        if !is_valid_request_id(id_val) {
            return err("serve_write 'id' must be a non-empty string or integer and MUST NOT be null");
        }
        let Some(ir_obj) = obj.get("input_required").and_then(Value::as_object) else {
            return err("serve_write 'input_required' must be a JSON object");
        };
        let Some(ir_requests) = ir_obj.get("inputRequests").and_then(Value::as_object) else {
            return err("serve_write 'input_required' must include a non-empty 'inputRequests' object (Tools > Input Required Tool Results)");
        };
        if ir_requests.is_empty() {
            return err("serve_write 'input_required.inputRequests' must not be empty");
        }
        let mut res_map = Map::new();
        res_map.insert("resultType".to_string(), Value::String(RESULT_TYPE_INPUT_REQUIRED.to_string()));
        res_map.insert("inputRequests".to_string(), Value::Object(ir_requests.clone()));
        if let Some(state) = ir_obj.get("requestState") {
            res_map.insert("requestState".to_string(), state.clone());
        }
        (
            json!({
                "jsonrpc": JSONRPC_VERSION,
                "id": id_val,
                "result": Value::Object(res_map),
            }),
            200,
        )
    } else {
        let Some(err_obj) = obj.get("error").and_then(Value::as_object) else {
            return err("serve_write 'error' must be a JSON object");
        };
        let Some(code) = err_obj.get("code").and_then(Value::as_i64) else {
            return err("serve_write 'error.code' must be an integer");
        };
        let Some(message) = err_obj.get("message").and_then(Value::as_str) else {
            return err("serve_write 'error.message' must be a string");
        };

        let mut rpc_err = Map::new();
        rpc_err.insert("code".to_string(), json!(code));
        rpc_err.insert("message".to_string(), Value::String(message.to_string()));
        if let Some(data) = err_obj.get("data") {
            rpc_err.insert("data".to_string(), data.clone());
        }

        let mut envelope = Map::new();
        envelope.insert("jsonrpc".to_string(), Value::String(JSONRPC_VERSION.to_string()));
        if let Some(id_val) = obj.get("id") {
            if !id_val.is_null() && !is_valid_request_id(id_val) {
                return err("serve_write 'id' must be a non-empty string, integer, or null");
            }
            envelope.insert("id".to_string(), id_val.clone());
        }
        envelope.insert("error".to_string(), Value::Object(rpc_err));

        let status = match code {
            ERR_METHOD_NOT_FOUND => 404,
            ERR_PARSE_ERROR | ERR_INVALID_REQUEST | ERR_HEADER_MISMATCH | ERR_MISSING_REQUIRED_CLIENT_CAPABILITY | ERR_UNSUPPORTED_PROTOCOL_VERSION => 400,
            _ => 200,
        };
        (Value::Object(envelope), status)
    };

    let status = match obj.get("status") {
        None => {
            if mode == "sse" {
                200
            } else {
                default_status
            }
        }
        Some(v) => {
            let Some(s) = v.as_u64() else {
                return err("serve_write 'status' must be an integer HTTP status code (100..=599)");
            };
            if !(100..=599).contains(&s) {
                return err("serve_write 'status' must be in range 100..=599");
            }
            s as u16
        }
    };

    if mode == "json" {
        headers.insert(HEADER_CONTENT_TYPE.to_string(), Value::String(MEDIA_TYPE_JSON.to_string()));
        let body_str = match serde_json::to_string(&terminal_msg) {
            Ok(s) => s,
            Err(e) => return err(&format!("failed to serialize JSON-RPC response: {e}")),
        };
        json!({
            "ok": true,
            "status": status,
            "mode": "json",
            "headers": Value::Object(headers),
            "body": body_str,
            "body_json": terminal_msg,
        })
    } else {
        headers.insert(HEADER_CONTENT_TYPE.to_string(), Value::String(MEDIA_TYPE_SSE.to_string()));
        headers.insert("Cache-Control".to_string(), Value::String("no-cache".to_string()));
        headers.insert("X-Accel-Buffering".to_string(), Value::String("no".to_string()));

        let mut sse_body = String::new();
        if let Some(notifs_val) = obj.get("notifications") {
            let Some(notifs) = notifs_val.as_array() else {
                return err("serve_write 'notifications' must be an array");
            };
            for (idx, n) in notifs.iter().enumerate() {
                let Some(n_obj) = n.as_object() else {
                    return err(&format!("serve_write notifications[{idx}] must be a JSON object"));
                };
                if n_obj.contains_key("id") {
                    return err(&format!("serve_write notifications[{idx}] MUST NOT include 'id' (Basic > Messages > Notifications)"));
                }
                let Some(m) = n_obj.get("method").and_then(Value::as_str) else {
                    return err(&format!("serve_write notifications[{idx}] must include a string 'method'"));
                };
                if m.is_empty() {
                    return err(&format!("serve_write notifications[{idx}] 'method' must not be empty"));
                }
                let mut frame = Map::new();
                frame.insert("jsonrpc".to_string(), Value::String(JSONRPC_VERSION.to_string()));
                frame.insert("method".to_string(), Value::String(m.to_string()));
                if let Some(p) = n_obj.get("params") {
                    frame.insert("params".to_string(), p.clone());
                }
                let line = match serde_json::to_string(&Value::Object(frame)) {
                    Ok(s) => s,
                    Err(e) => return err(&format!("failed to serialize notification: {e}")),
                };
                sse_body.push_str("event: message\ndata: ");
                sse_body.push_str(&line);
                sse_body.push_str("\n\n");
            }
        }

        let term_line = match serde_json::to_string(&terminal_msg) {
            Ok(s) => s,
            Err(e) => return err(&format!("failed to serialize SSE response: {e}")),
        };
        sse_body.push_str("event: message\ndata: ");
        sse_body.push_str(&term_line);
        sse_body.push_str("\n\n");

        json!({
            "ok": true,
            "status": status,
            "mode": "sse",
            "headers": Value::Object(headers),
            "body": sse_body,
        })
    }
}

// ============================================================================
// HELPERS
// ============================================================================

#[derive(Debug, PartialEq, Eq)]
struct ParsedOrigin {
    scheme: String,
    host: String,
    port: Option<u16>,
}

/// Strictly parse an HTTP Origin header as scheme://host[:port] (RFC 6454).
/// Rejects "null", whitespace, control chars, userinfo (@), paths (/), queries (?), fragments (#).
fn parse_origin(raw: &str) -> Option<ParsedOrigin> {
    if raw.is_empty() || raw.eq_ignore_ascii_case("null") {
        return None;
    }
    if raw.bytes().any(|b| b <= 0x20 || b >= 0x7F) {
        return None;
    }
    let (scheme_raw, rest) = raw.split_once("://")?;
    let scheme = scheme_raw.to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return None;
    }
    if rest.is_empty() || rest.contains('/') || rest.contains('?') || rest.contains('#') || rest.contains('@') {
        return None;
    }

    let (host, port) = if let Some(after_open) = rest.strip_prefix('[') {
        let (ipv6, after_close) = after_open.split_once(']')?;
        if ipv6.is_empty() {
            return None;
        }
        let host = format!("[{}]", ipv6.to_ascii_lowercase());
        if after_close.is_empty() {
            (host, None)
        } else {
            let p_str = after_close.strip_prefix(':')?;
            let p: u16 = p_str.parse().ok()?;
            if p == 0 {
                return None;
            }
            (host, Some(p))
        }
    } else if let Some((h, p_str)) = rest.rsplit_once(':') {
        if h.is_empty() || h.contains(':') {
            return None;
        }
        let p: u16 = p_str.parse().ok()?;
        if p == 0 {
            return None;
        }
        (h.to_ascii_lowercase(), Some(p))
    } else {
        (rest.to_ascii_lowercase(), None)
    };

    if host.is_empty() {
        return None;
    }
    Some(ParsedOrigin { scheme, host, port })
}

fn is_loopback_host(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "[::1]")
}

fn default_port_for_scheme(scheme: &str) -> u16 {
    if scheme == "https" {
        443
    } else {
        80
    }
}

fn is_origin_allowed(origin_raw: &str, allowed: &[String]) -> bool {
    let Some(incoming) = parse_origin(origin_raw) else {
        return false;
    };
    for entry in allowed {
        let Some(rule) = parse_origin(entry) else {
            continue;
        };
        if incoming.scheme != rule.scheme || incoming.host != rule.host {
            continue;
        }
        match rule.port {
            Some(rp) => {
                let ip = incoming.port.unwrap_or_else(|| default_port_for_scheme(&incoming.scheme));
                if ip == rp {
                    return true;
                }
            }
            None => {
                if is_loopback_host(&rule.host) {
                    return true;
                }
                let ip = incoming.port.unwrap_or_else(|| default_port_for_scheme(&incoming.scheme));
                if ip == default_port_for_scheme(&rule.scheme) {
                    return true;
                }
            }
        }
    }
    false
}

fn parse_accept_header(raw: &str) -> (bool, bool) {
    let mut accepts_json = false;
    let mut accepts_sse = false;
    for part in raw.split(',') {
        let media = part.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
        match media.as_str() {
            "*/*" => {
                accepts_json = true;
                accepts_sse = true;
            }
            "application/json" | "application/*" => accepts_json = true,
            "text/event-stream" | "text/*" => accepts_sse = true,
            _ => {}
        }
    }
    (accepts_json, accepts_sse)
}

fn is_valid_header_chars(s: &str) -> bool {
    s.bytes().all(|b| (0x21..=0x7E).contains(&b) || b == 0x20 || b == 0x09)
}

fn header_matches_body_primitive(hdr: &str, body_val: &Value, expected_type: &str) -> bool {
    match expected_type {
        "string" => body_val.as_str() == Some(hdr),
        "boolean" => match body_val.as_bool() {
            Some(true) => hdr == "true",
            Some(false) => hdr == "false",
            None => false,
        },
        "integer" => {
            let Ok(hf) = hdr.parse::<f64>() else {
                return false;
            };
            let Some(bf) = body_val.as_f64() else {
                return false;
            };
            hf.is_finite() && bf.is_finite() && hf.fract() == 0.0 && bf.fract() == 0.0 && hf == bf
        }
        _ => false,
    }
}

fn reject_http(
    status: u16,
    error_kind: &str,
    why: &str,
    rpc_code: i64,
    id: Option<Value>,
    data: Option<Value>,
    extra_headers: Option<Map<String, Value>>,
) -> Value {
    let mut headers = extra_headers.unwrap_or_default();
    headers.insert(HEADER_CONTENT_TYPE.to_string(), Value::String(MEDIA_TYPE_JSON.to_string()));

    let mut err_obj = Map::new();
    err_obj.insert("code".to_string(), json!(rpc_code));
    err_obj.insert("message".to_string(), Value::String(why.to_string()));
    if let Some(d) = data {
        err_obj.insert("data".to_string(), d);
    }

    let mut rpc_body = Map::new();
    rpc_body.insert("jsonrpc".to_string(), Value::String(JSONRPC_VERSION.to_string()));
    if let Some(id_val) = id {
        rpc_body.insert("id".to_string(), id_val);
    }
    rpc_body.insert("error".to_string(), Value::Object(err_obj));

    let body_json = Value::Object(rpc_body);
    let body_str = serde_json::to_string(&body_json).unwrap_or_else(|_| "{}".to_string());

    json!({
        "ok": true,
        "valid": false,
        "why": why,
        "error_kind": error_kind,
        "response": {
            "status": status,
            "headers": Value::Object(headers),
            "body": body_str,
            "body_json": body_json,
        }
    })
}

fn err(msg: &str) -> Value {
    json!({
        "ok": false,
        "why": msg,
    })
}
