//! Op 4: `call` — validate tool arguments against `tool.inputSchema` and say in ONE sentence what is wrong.
//!
//! Spec references (https://modelcontextprotocol.io/specification/2026-07-28):
//! - Server Features > Tools > Protocol Messages > Calling Tools
//! - Server Features > Tools > Data Types > Tool
//! - Basic > JSON Schema Usage
//! - Streamable HTTP > Custom Headers from Tool Parameters > Client Behavior

use serde_json::{json, Value};

use crate::headers::build_custom_param_headers;
use crate::schema::{validate_instance, validate_tool_input_schema};

/// Validate `args` against `tool.inputSchema`.
/// When invalid, returns `valid: false` and `error` as ONE plain English sentence.
pub fn validate_call(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return invalid(None, "Call input must be a JSON object.");
    };

    let Some(tool_obj) = obj.get("tool").and_then(Value::as_object) else {
        return invalid(None, "Call input must include a 'tool' object.");
    };

    let Some(tool_name) = tool_obj.get("name").and_then(Value::as_str) else {
        return invalid(None, "Tool definition must include a non-empty string 'name'.");
    };
    if tool_name.is_empty() {
        return invalid(None, "Tool definition 'name' must not be empty.");
    }

    let Some(input_schema) = tool_obj.get("inputSchema") else {
        return invalid(Some(tool_name), "Tool definition is missing its required 'inputSchema' object.");
    };

    let bindings = match validate_tool_input_schema(input_schema) {
        Ok(b) => b,
        Err(reason) => {
            return invalid(Some(tool_name), &ensure_one_sentence(&reason));
        }
    };

    let args = match obj.get("args").or_else(|| obj.get("arguments")) {
        None | Some(Value::Null) => json!({}),
        Some(v) if v.is_object() => v.clone(),
        Some(_) => {
            return invalid(Some(tool_name), "Tool arguments must be a JSON object.");
        }
    };

    if let Err(err_sentence) = validate_instance(input_schema, &args) {
        return invalid(Some(tool_name), &ensure_one_sentence(&err_sentence));
    }

    let custom_headers = match build_custom_param_headers(&bindings, &args) {
        Ok(h) => h,
        Err(reason) => {
            return invalid(Some(tool_name), &ensure_one_sentence(&reason));
        }
    };

    json!({
        "ok": true,
        "valid": true,
        "tool": tool_name,
        "params": {
            "name": tool_name,
            "arguments": args,
        },
        "custom_headers": Value::Object(custom_headers),
    })
}

fn invalid(tool_name: Option<&str>, sentence: &str) -> Value {
    json!({
        "ok": true,
        "valid": false,
        "tool": tool_name,
        "error": sentence,
    })
}

fn ensure_one_sentence(raw: &str) -> String {
    let single_line = raw.replace(['\r', '\n'], " ");
    let trimmed = single_line.trim();
    if trimmed.is_empty() {
        return "Arguments failed schema validation.".to_string();
    }
    if trimmed.ends_with('.') || trimmed.ends_with('!') || trimmed.ends_with('?') {
        trimmed.to_string()
    } else {
        format!("{trimmed}.")
    }
}
