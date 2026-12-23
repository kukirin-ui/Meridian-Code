//! Op 2: `read` — parse Streamable HTTP plain JSON or SSE responses into
//! `result`, `error`, or `input_required`; cut or broken streams are explicitly named, never guessed.
//!
//! Spec references (https://modelcontextprotocol.io/specification/2026-07-28):
//! - Basic > Messages > Responses > Result Responses > ResultType ("complete", "input_required", absent -> "complete", unknown -> invalid)
//! - Basic > Messages > Responses > Error Responses & Error Codes (-32020..-32022, -32601, etc.)
//! - Streamable HTTP > Sending Messages (202 Accepted for notifications, 200 application/json or text/event-stream)
//! - Streamable HTTP > Receiving Messages (SSE notifications, no server-initiated JSON-RPC requests, keep-alive comments)
//! - Streamable HTTP > Request Metadata > Case Sensitivity (case-insensitive HTTP header names)
//! - Streamable HTTP > Request Metadata > Protocol Version Header (400 Bad Request, 404 Not Found with -32601)
//! - Streamable HTTP > Security & Endpoint (403 Forbidden)
//! - Server Features > Tools > Protocol Messages > Input Required Tool Results (inputRequests, requestState)

use serde_json::{json, Map, Value};

use crate::headers::get_header_ci;
use crate::spec::{
    error_code_name, ERR_HEADER_MISMATCH, ERR_METHOD_NOT_FOUND, ERR_MISSING_REQUIRED_CLIENT_CAPABILITY, ERR_UNSUPPORTED_PROTOCOL_VERSION, JSONRPC_VERSION,
    MEDIA_TYPE_JSON, MEDIA_TYPE_SSE, RESULT_TYPE_COMPLETE, RESULT_TYPE_INPUT_REQUIRED,
};
use crate::sse::{parse_sse, SseParseError};

/// Read and classify an HTTP response from an MCP Streamable HTTP endpoint.
pub fn read_response(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return read_error("invalid_input", "read input must be a JSON object", None);
    };

    let Some(status_u64) = obj.get("status").and_then(Value::as_u64) else {
        return read_error("invalid_input", "read requires an integer HTTP 'status'", None);
    };
    if !(100..=599).contains(&status_u64) {
        return read_error("invalid_http_status", &format!("HTTP status {status_u64} is outside valid range 100..=599"), None);
    }
    let status = status_u64 as u16;

    let headers = match obj.get("headers") {
        None | Some(Value::Null) => Map::new(),
        Some(Value::Object(m)) => m.clone(),
        Some(_) => {
            return read_error("invalid_input", "read 'headers' must be a JSON object", None);
        }
    };

    let body = match obj.get("body") {
        None | Some(Value::Null) => "",
        Some(Value::String(s)) => s.as_str(),
        Some(_) => {
            return read_error("invalid_input", "read 'body' must be a string", None);
        }
    };

    let expected_id = obj.get("expected_id");

    // 1. 202 Accepted (Streamable HTTP > Sending Messages: accepted notification with no body)
    if status == 202 {
        if body.trim().is_empty() {
            return json!({
                "ok": true,
                "kind": "result",
                "status": 202,
                "accepted": true,
                "result": Value::Null,
                "notifications": [],
            });
        }
        return read_error(
            "unexpected_body_on_202",
            "HTTP 202 Accepted for an MCP notification MUST have no body (Streamable HTTP > Sending Messages)",
            Some(status),
        );
    }

    // 2. 401 Unauthorized -> input_required (authorization challenge)
    if status == 401 {
        let www_auth = get_header_ci(&headers, "WWW-Authenticate").map(str::to_string);
        let parsed_err = try_parse_jsonrpc_error_body(body);
        return json!({
            "ok": true,
            "kind": "input_required",
            "status": 401,
            "reason": "authorization_required",
            "www_authenticate": www_auth,
            "error": parsed_err,
            "notifications": [],
        });
    }

    // 3. Other non-200 HTTP error statuses (400, 403, 404, 405, 429, 5xx, etc.)
    if status != 200 {
        return classify_non_200_error(status, &headers, body);
    }

    // 4. 200 OK -> dispatch strictly on Content-Type (case-insensitive header name)
    let Some(raw_ct) = get_header_ci(&headers, "Content-Type") else {
        return read_error(
            "missing_content_type",
            "HTTP 200 response is missing a Content-Type header (expected application/json or text/event-stream)",
            Some(200),
        );
    };
    let media_type = raw_ct.split(';').next().unwrap_or("").trim().to_ascii_lowercase();

    match media_type.as_str() {
        MEDIA_TYPE_JSON => read_json_body(body, expected_id),
        MEDIA_TYPE_SSE => read_sse_body(body, expected_id),
        other => read_error(
            "unexpected_content_type",
            &format!("unsupported Content-Type '{other}' on HTTP 200 (expected application/json or text/event-stream)"),
            Some(200),
        ),
    }
}

fn read_json_body(body: &str, expected_id: Option<&Value>) -> Value {
    if body.trim().is_empty() {
        return read_error("empty_json_body", "HTTP 200 application/json response has an empty body", Some(200));
    }
    let val: Value = match serde_json::from_str(body) {
        Ok(v) => v,
        Err(e) => {
            return read_error("malformed_json", &format!("broken or truncated JSON body: {e}"), Some(200));
        }
    };
    classify_jsonrpc_response(&val, expected_id, Vec::new(), None, None)
}

fn read_sse_body(body: &str, expected_id: Option<&Value>) -> Value {
    if body.is_empty() {
        return read_error("empty_sse_stream", "SSE stream ended with 0 bytes and no JSON-RPC response", Some(200));
    }

    let parsed = match parse_sse(body) {
        Ok(p) => p,
        Err(SseParseError::TruncatedEvent { start_line, buffered_data_preview }) => {
            return json!({
                "ok": true,
                "kind": "error",
                "status": 200,
                "code": "truncated_sse_stream",
                "message": format!(
                    "SSE stream was cut off mid-event starting at line {start_line} without a blank-line terminator (preview: '{buffered_data_preview}')"
                ),
                "broken_stream": true,
            });
        }
        Err(SseParseError::MalformedLine { line, reason }) => {
            return json!({
                "ok": true,
                "kind": "error",
                "status": 200,
                "code": "malformed_sse_stream",
                "message": format!("SSE stream malformed at line {line}: {reason}"),
                "broken_stream": true,
            });
        }
    };

    let mut notifications: Vec<Value> = Vec::new();
    let mut terminal_response: Option<Value> = None;

    for (idx, ev) in parsed.events.iter().enumerate() {
        if ev.data.trim().is_empty() {
            // Priming or empty-data event: skip without guessing.
            continue;
        }
        let msg: Value = match serde_json::from_str(&ev.data) {
            Ok(v) => v,
            Err(e) => {
                return json!({
                    "ok": true,
                    "kind": "error",
                    "status": 200,
                    "code": "malformed_sse_json",
                    "message": format!(
                        "SSE event #{} (line {}) contains broken or truncated JSON: {e}",
                        idx + 1,
                        ev.start_line
                    ),
                    "broken_stream": true,
                    "notifications": notifications,
                });
            }
        };

        let Some(msg_obj) = msg.as_object() else {
            return json!({
                "ok": true,
                "kind": "error",
                "status": 200,
                "code": "invalid_jsonrpc_message",
                "message": format!("SSE event #{} (line {}) is not a JSON object", idx + 1, ev.start_line),
                "broken_stream": true,
                "notifications": notifications,
            });
        };

        if msg_obj.get("jsonrpc").and_then(Value::as_str) != Some(JSONRPC_VERSION) {
            return json!({
                "ok": true,
                "kind": "error",
                "status": 200,
                "code": "invalid_jsonrpc_message",
                "message": format!(
                    "SSE event #{} (line {}) is missing jsonrpc='2.0' (Basic > Messages)",
                    idx + 1,
                    ev.start_line
                ),
                "broken_stream": true,
                "notifications": notifications,
            });
        }

        let has_method = msg_obj.contains_key("method");
        let has_id = msg_obj.contains_key("id");
        let has_result = msg_obj.contains_key("result");
        let has_error = msg_obj.contains_key("error");

        if has_method && !has_id {
            // Server-to-client notification (e.g., notifications/progress, notifications/message)
            // Spec: Streamable HTTP > Receiving Messages
            notifications.push(msg);
        } else if has_method && has_id {
            // Spec: Streamable HTTP > Receiving Messages (2026-07-28):
            // "The server MUST NOT send independent JSON-RPC requests on this stream."
            return json!({
                "ok": true,
                "kind": "error",
                "status": 200,
                "code": "forbidden_server_request_on_stream",
                "message": format!(
                    "SSE event #{} (line {}) sent a server-initiated JSON-RPC request ('{}'), which is forbidden in MCP 2026-07-28 (use InputRequiredResult per MRTR instead)",
                    idx + 1,
                    ev.start_line,
                    msg_obj.get("method").and_then(Value::as_str).unwrap_or("?")
                ),
                "broken_stream": true,
                "notifications": notifications,
            });
        } else if has_result || has_error {
            if terminal_response.is_some() {
                return json!({
                    "ok": true,
                    "kind": "error",
                    "status": 200,
                    "code": "multiple_responses_in_stream",
                    "message": format!(
                        "SSE stream emitted more than one terminal JSON-RPC response (second at event #{}, line {})",
                        idx + 1,
                        ev.start_line
                    ),
                    "broken_stream": true,
                    "notifications": notifications,
                });
            }
            terminal_response = Some(msg);
        } else {
            return json!({
                "ok": true,
                "kind": "error",
                "status": 200,
                "code": "invalid_jsonrpc_message",
                "message": format!(
                    "SSE event #{} (line {}) has neither method, result, nor error",
                    idx + 1,
                    ev.start_line
                ),
                "broken_stream": true,
                "notifications": notifications,
            });
        }
    }

    let Some(final_msg) = terminal_response else {
        return json!({
            "ok": true,
            "kind": "error",
            "status": 200,
            "code": "incomplete_stream_no_response",
            "message": format!(
                "SSE stream closed without a terminal JSON-RPC response (received {} notification(s) and {} comment(s))",
                notifications.len(),
                parsed.comment_count
            ),
            "broken_stream": true,
            "notifications": notifications,
            "comment_count": parsed.comment_count,
            "last_event_id": parsed.last_event_id,
            "retry_ms": parsed.retry_ms,
        });
    };

    classify_jsonrpc_response(&final_msg, expected_id, notifications, parsed.last_event_id, parsed.retry_ms)
}

fn classify_jsonrpc_response(
    msg: &Value,
    expected_id: Option<&Value>,
    notifications: Vec<Value>,
    last_event_id: Option<String>,
    retry_ms: Option<u64>,
) -> Value {
    let Some(obj) = msg.as_object() else {
        return read_error("invalid_jsonrpc_message", "JSON-RPC response must be a JSON object", Some(200));
    };

    if obj.get("jsonrpc").and_then(Value::as_str) != Some(JSONRPC_VERSION) {
        return read_error("invalid_jsonrpc_message", "JSON-RPC response MUST have jsonrpc='2.0' (Basic > Messages)", Some(200));
    }

    let has_result = obj.contains_key("result");
    let has_error = obj.contains_key("error");
    if has_result && has_error {
        return read_error("invalid_jsonrpc_response", "JSON-RPC response MUST NOT contain both 'result' and 'error'", Some(200));
    }
    if !has_result && !has_error {
        return read_error("invalid_jsonrpc_response", "JSON-RPC response MUST contain either 'result' or 'error'", Some(200));
    }

    let resp_id = obj.get("id");
    if let Some(exp) = expected_id {
        if resp_id != Some(exp) {
            return read_error(
                "id_mismatch",
                &format!(
                    "JSON-RPC response id ({}) does not match expected request id ({exp}) (Basic > Messages > Responses)",
                    resp_id.map_or_else(|| "missing".to_string(), Value::to_string)
                ),
                Some(200),
            );
        }
    }

    if has_error {
        let Some(err_obj) = obj.get("error").and_then(Value::as_object) else {
            return read_error("invalid_jsonrpc_error", "JSON-RPC 'error' field must be an object (Basic > Messages > Responses > Error Responses)", Some(200));
        };
        let Some(code) = err_obj.get("code").and_then(Value::as_i64) else {
            return read_error("invalid_jsonrpc_error", "JSON-RPC error 'code' must be an integer (Basic > Messages > Responses > Error Responses)", Some(200));
        };
        let Some(message) = err_obj.get("message").and_then(Value::as_str) else {
            return read_error(
                "invalid_jsonrpc_error",
                "JSON-RPC error 'message' must be a string (Basic > Messages > Responses > Error Responses)",
                Some(200),
            );
        };
        return json!({
            "ok": true,
            "kind": "error",
            "status": 200,
            "id": resp_id.cloned().unwrap_or(Value::Null),
            "code": code,
            "code_name": error_code_name(code),
            "message": message,
            "data": err_obj.get("data").cloned().unwrap_or(Value::Null),
            "notifications": notifications,
            "last_event_id": last_event_id,
            "retry_ms": retry_ms,
        });
    }

    // Result response: validate id is present and inspect polymorphic resultType.
    // Spec: Basic > Messages > Responses > Result Responses > ResultType
    let Some(res_id) = resp_id else {
        return read_error("missing_response_id", "JSON-RPC result response MUST include an 'id' (Basic > Messages > Responses > Result Responses)", Some(200));
    };
    if res_id.is_null() {
        return read_error(
            "invalid_response_id",
            "JSON-RPC result response 'id' MUST NOT be null (Basic > Messages > Responses > Result Responses)",
            Some(200),
        );
    }

    let Some(res_obj) = obj.get("result").and_then(Value::as_object) else {
        return read_error("invalid_jsonrpc_result", "JSON-RPC 'result' MUST be a JSON object (Basic > Messages > Responses > Result Responses)", Some(200));
    };

    // Spec: "For backward compatibility with servers implementing earlier protocol versions,
    // which do not include resultType, clients MUST treat an absent resultType as 'complete'."
    let result_type = match res_obj.get("resultType") {
        None => RESULT_TYPE_COMPLETE,
        Some(Value::String(s)) => s.as_str(),
        Some(_) => {
            return read_error("invalid_result_type", "result 'resultType' must be a string (Basic > Messages > Responses > ResultType)", Some(200));
        }
    };

    match result_type {
        RESULT_TYPE_COMPLETE => json!({
            "ok": true,
            "kind": "result",
            "status": 200,
            "id": res_id,
            "result_type": RESULT_TYPE_COMPLETE,
            "result": Value::Object(res_obj.clone()),
            "notifications": notifications,
            "last_event_id": last_event_id,
            "retry_ms": retry_ms,
        }),
        RESULT_TYPE_INPUT_REQUIRED => {
            // Spec: Server Features > Tools > Protocol Messages > Input Required Tool Results
            let Some(input_requests) = res_obj.get("inputRequests").and_then(Value::as_object) else {
                return read_error(
                    "invalid_input_required_result",
                    "resultType='input_required' MUST include an 'inputRequests' object (Tools > Input Required Tool Results)",
                    Some(200),
                );
            };
            if input_requests.is_empty() {
                return read_error("invalid_input_required_result", "resultType='input_required' has an empty 'inputRequests' object", Some(200));
            }
            json!({
                "ok": true,
                "kind": "input_required",
                "status": 200,
                "id": res_id,
                "result_type": RESULT_TYPE_INPUT_REQUIRED,
                "reason": "mrtr_input_required",
                "input_requests": Value::Object(input_requests.clone()),
                "request_state": res_obj.get("requestState").cloned().unwrap_or(Value::Null),
                "notifications": notifications,
                "last_event_id": last_event_id,
                "retry_ms": retry_ms,
            })
        }
        other => {
            // Spec: "A resultType of any value unrecognized by the client MUST be considered invalid."
            read_error(
                "unrecognized_result_type",
                &format!("unrecognized resultType '{other}' MUST be treated as invalid (Basic > Messages > Responses > ResultType)"),
                Some(200),
            )
        }
    }
}

fn classify_non_200_error(status: u16, headers: &Map<String, Value>, body: &str) -> Value {
    let parsed_err = try_parse_jsonrpc_error_body(body);
    let rpc_code = parsed_err.as_ref().and_then(|e| e.get("code")).and_then(Value::as_i64);

    let (code_label, hint) = match status {
        400 => {
            let modern = matches!(rpc_code, Some(ERR_HEADER_MISMATCH | ERR_MISSING_REQUIRED_CLIENT_CAPABILITY | ERR_UNSUPPORTED_PROTOCOL_VERSION));
            if modern {
                (
                    error_code_name(rpc_code.unwrap_or(0)).unwrap_or("http_bad_request"),
                    "modern MCP 400 Bad Request JSON-RPC error (do not fall back to legacy initialize)",
                )
            } else {
                ("http_bad_request", "HTTP 400 Bad Request without recognized modern JSON-RPC error (may indicate legacy server)")
            }
        }
        403 => ("http_forbidden", "HTTP 403 Forbidden (server rejected request or invalid Origin header per Streamable HTTP > Security & Endpoint)"),
        404 => {
            if rpc_code == Some(ERR_METHOD_NOT_FOUND) {
                ("method_not_found", "HTTP 404 with JSON-RPC -32601 Method not found (Streamable HTTP > Protocol Version Header)")
            } else {
                ("http_not_found", "HTTP 404 Not Found without JSON-RPC -32601 (endpoint missing or legacy server)")
            }
        }
        405 => ("http_method_not_allowed", "HTTP 405 Method Not Allowed (Streamable HTTP > Backward Compatibility)"),
        429 => ("http_too_many_requests", "HTTP 429 Too Many Requests (rate limited)"),
        500..=599 => ("http_server_error", "HTTP 5xx server error"),
        _ => ("http_error", "unexpected non-200 HTTP status"),
    };

    json!({
        "ok": true,
        "kind": "error",
        "status": status,
        "code": code_label,
        "rpc_code": rpc_code,
        "rpc_code_name": rpc_code.and_then(error_code_name),
        "message": parsed_err
            .as_ref()
            .and_then(|e| e.get("message"))
            .and_then(Value::as_str)
            .unwrap_or(hint),
        "hint": hint,
        "retry_after": get_header_ci(headers, "Retry-After"),
        "jsonrpc_error": parsed_err,
        "notifications": [],
    })
}

fn try_parse_jsonrpc_error_body(body: &str) -> Option<Value> {
    if body.trim().is_empty() {
        return None;
    }
    let v: Value = serde_json::from_str(body).ok()?;
    let obj = v.as_object()?;
    if obj.get("jsonrpc").and_then(Value::as_str) != Some(JSONRPC_VERSION) {
        return None;
    }
    obj.get("error").cloned()
}

fn read_error(code: &str, message: &str, status: Option<u16>) -> Value {
    json!({
        "ok": true,
        "kind": "error",
        "status": status,
        "code": code,
        "message": message,
        "notifications": [],
    })
}
