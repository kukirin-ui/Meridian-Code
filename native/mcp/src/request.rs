//! Op 1: `request` — build Streamable HTTP headers and JSON-RPC 2.0 body with `_meta` and protocol version.
//!
//! Spec references (https://modelcontextprotocol.io/specification/2026-07-28):
//! - Basic > Messages > Requests (jsonrpc "2.0", non-null string/integer id)
//! - Basic > Messages > Notifications (no id)
//! - Basic > General fields > _meta (io.modelcontextprotocol/protocolVersion, clientCapabilities, clientInfo, key syntax)
//! - Streamable HTTP > Sending Messages (HTTP POST, Accept, Content-Type)
//! - Streamable HTTP > Request Metadata > Protocol Version Header (MCP-Protocol-Version == _meta protocolVersion)
//! - Streamable HTTP > Request Metadata > Standard Request Headers (Mcp-Method, Mcp-Name + Base64 sentinel)
//! - Streamable HTTP > Request Metadata > Custom Headers from Tool Parameters > Client Behavior (Mcp-Param-{Name})

use serde_json::{json, Map, Value};

use crate::headers::{build_custom_param_headers, encode_header_value, extract_x_mcp_headers};
use crate::spec::{
    is_valid_meta_key, is_valid_request_id, ACCEPT_STREAMABLE_HTTP, HEADER_ACCEPT, HEADER_CONTENT_TYPE, HEADER_LEGACY_SESSION_ID, HEADER_METHOD, HEADER_NAME,
    HEADER_PROTOCOL_VERSION, JSONRPC_VERSION, MEDIA_TYPE_JSON, META_CLIENT_CAPABILITIES, META_CLIENT_INFO, META_LOG_LEVEL, META_PROTOCOL_VERSION,
    PROTOCOL_VERSION,
};

/// Build an MCP Streamable HTTP POST request (headers + JSON-RPC 2.0 body).
pub fn build_request(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return err("request input must be a JSON object");
    };

    // 1. Validate method (Basic > Messages > Requests / Notifications)
    let Some(method) = obj.get("method").and_then(Value::as_str) else {
        return err("request requires a non-empty string 'method'");
    };
    if method.is_empty() || method.bytes().any(|b| b < 0x20 || b == 0x7F) {
        return err("request 'method' must be a non-empty string without control characters");
    }

    // 2. Validate id (Basic > Messages > Requests & Notifications)
    // Present id -> Request (MUST be string or integer, MUST NOT be null).
    // Absent id -> Notification (MUST NOT include id).
    let id_opt = obj.get("id");
    let is_notification = id_opt.is_none();
    if let Some(id_val) = id_opt {
        if !is_valid_request_id(id_val) {
            return err("JSON-RPC request 'id' must be a non-empty string or integer and MUST NOT be null (Basic > Messages > Requests)");
        }
    }

    // 3. Protocol version (default 2026-07-28; mirrored in _meta and MCP-Protocol-Version header)
    let protocol_version = match obj.get("protocol_version") {
        None => PROTOCOL_VERSION.to_string(),
        Some(Value::String(s)) if !s.is_empty() && !s.bytes().any(|b| b < 0x20 || b == 0x7F) => s.clone(),
        _ => {
            return err("'protocol_version' must be a non-empty string without control characters");
        }
    };

    // 4. Build params object without clobbering caller params
    let mut params_map = match obj.get("params") {
        None | Some(Value::Null) => Map::new(),
        Some(Value::Object(m)) => m.clone(),
        Some(_) => {
            return err("JSON-RPC 'params' must be a JSON object when provided (Basic > Messages > Requests)");
        }
    };

    // 5. Build and validate _meta (Basic > General fields > _meta)
    let mut meta_map = match params_map.remove("_meta") {
        None => Map::new(),
        Some(Value::Object(m)) => m,
        Some(_) => return err("'params._meta' must be a JSON object"),
    };
    if let Some(extra_meta) = obj.get("meta") {
        let Some(em) = extra_meta.as_object() else {
            return err("'meta' must be a JSON object");
        };
        for (k, v) in em {
            meta_map.insert(k.clone(), v.clone());
        }
    }

    // Validate all _meta key names per Basic > General fields > _meta
    for key in meta_map.keys() {
        if !is_valid_meta_key(key) {
            return err(&format!("invalid _meta key '{key}' (Basic > General fields > _meta)"));
        }
    }

    // For requests, attach required per-request protocol fields in _meta.
    // Spec: Basic > General fields > _meta (Per-request protocol fields)
    if !is_notification {
        if let Some(existing_ver) = meta_map.get(META_PROTOCOL_VERSION) {
            if existing_ver.as_str() != Some(protocol_version.as_str()) {
                return err("protocol_version does not match _meta['io.modelcontextprotocol/protocolVersion'] (Streamable HTTP > Protocol Version Header)");
            }
        } else {
            meta_map.insert(META_PROTOCOL_VERSION.to_string(), Value::String(protocol_version.clone()));
        }

        if let Some(ci) = obj.get("client_info") {
            if !ci.is_object() {
                return err("'client_info' must be a JSON object");
            }
            meta_map.insert(META_CLIENT_INFO.to_string(), ci.clone());
        }

        if let Some(caps) = obj.get("client_capabilities") {
            if !caps.is_object() {
                return err("'client_capabilities' must be a JSON object");
            }
            meta_map.insert(META_CLIENT_CAPABILITIES.to_string(), caps.clone());
        } else if !meta_map.contains_key(META_CLIENT_CAPABILITIES) {
            meta_map.insert(META_CLIENT_CAPABILITIES.to_string(), json!({}));
        }

        if let Some(ll) = obj.get("log_level") {
            if !ll.is_string() {
                return err("'log_level' must be a string");
            }
            meta_map.insert(META_LOG_LEVEL.to_string(), ll.clone());
        }
    }

    if !meta_map.is_empty() {
        params_map.insert("_meta".to_string(), Value::Object(meta_map));
    }

    // 6. Build HTTP headers per Streamable HTTP > Sending Messages & Request Metadata
    let mut headers = Map::new();
    headers.insert(HEADER_CONTENT_TYPE.to_string(), Value::String(MEDIA_TYPE_JSON.to_string()));
    headers.insert(HEADER_ACCEPT.to_string(), Value::String(ACCEPT_STREAMABLE_HTTP.to_string()));
    headers.insert(HEADER_PROTOCOL_VERSION.to_string(), Value::String(protocol_version.clone()));

    if !is_notification {
        // Spec: Streamable HTTP > Request Metadata > Standard Request Headers
        headers.insert(HEADER_METHOD.to_string(), Value::String(encode_header_value(method)));

        // Mcp-Name is REQUIRED for tools/call (params.name), resources/read (params.uri), prompts/get (params.name)
        match method {
            "tools/call" | "prompts/get" => {
                let Some(name) = params_map.get("name").and_then(Value::as_str) else {
                    return err(&format!("method '{method}' requires string 'params.name' for Mcp-Name header (Streamable HTTP > Standard Request Headers)"));
                };
                if name.is_empty() {
                    return err(&format!("method '{method}' requires non-empty 'params.name'"));
                }
                headers.insert(HEADER_NAME.to_string(), Value::String(encode_header_value(name)));
            }
            "resources/read" => {
                let Some(uri) = params_map.get("uri").and_then(Value::as_str) else {
                    return err("method 'resources/read' requires string 'params.uri' for Mcp-Name header (Streamable HTTP > Standard Request Headers)");
                };
                if uri.is_empty() {
                    return err("method 'resources/read' requires non-empty 'params.uri'");
                }
                headers.insert(HEADER_NAME.to_string(), Value::String(encode_header_value(uri)));
            }
            _ => {}
        }

        // Custom headers from tool parameters (x-mcp-header) when tool or inputSchema is provided on tools/call
        // Spec: Streamable HTTP > Custom Headers from Tool Parameters > Client Behavior
        if method == "tools/call" {
            let schema_opt = obj.get("tool").and_then(|t| t.get("inputSchema")).or_else(|| obj.get("inputSchema"));
            if let Some(schema) = schema_opt {
                let bindings = match extract_x_mcp_headers(schema) {
                    Ok(b) => b,
                    Err(e) => {
                        return err(&format!("invalid x-mcp-header in tool inputSchema: {e} (Streamable HTTP > Schema Extension)"));
                    }
                };
                let args_val = params_map.get("arguments").cloned().unwrap_or_else(|| json!({}));
                let custom = match build_custom_param_headers(&bindings, &args_val) {
                    Ok(c) => c,
                    Err(e) => return err(&format!("failed to encode x-mcp-header value: {e}")),
                };
                for (hk, hv) in custom {
                    headers.insert(hk, hv);
                }
            }
        }
    }

    // Optional legacy Mcp-Session-Id for backward-compat 2025-03-26..2025-11-25 servers
    if let Some(sid) = obj.get("session_id").and_then(Value::as_str) {
        if !sid.is_empty() {
            if sid.bytes().any(|b| !(0x21..=0x7E).contains(&b)) {
                return err("'session_id' must contain only visible ASCII characters (0x21..=0x7E)");
            }
            headers.insert(HEADER_LEGACY_SESSION_ID.to_string(), Value::String(sid.to_string()));
        }
    }

    // 7. Assemble JSON-RPC 2.0 body
    let mut body = Map::new();
    body.insert("jsonrpc".to_string(), Value::String(JSONRPC_VERSION.to_string()));
    if let Some(id_val) = id_opt {
        body.insert("id".to_string(), id_val.clone());
    }
    body.insert("method".to_string(), Value::String(method.to_string()));
    if !params_map.is_empty() {
        body.insert("params".to_string(), Value::Object(params_map));
    }

    let body_val = Value::Object(body);
    let body_json = match serde_json::to_string(&body_val) {
        Ok(s) => s,
        Err(e) => return err(&format!("failed to serialize JSON-RPC body: {e}")),
    };

    json!({
        "ok": true,
        "http_method": "POST",
        "headers": Value::Object(headers),
        "body": body_val,
        "body_json": body_json,
        "protocol_version": protocol_version,
        "is_notification": is_notification,
    })
}

fn err(msg: &str) -> Value {
    json!({
        "ok": false,
        "why": msg,
    })
}
