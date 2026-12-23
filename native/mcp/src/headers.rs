//! Streamable HTTP header encoding, RFC 9110 token validation, and `x-mcp-header` extraction.
//!
//! Spec references:
//! - Streamable HTTP > Request Metadata > Standard Request Headers
//! - Streamable HTTP > Request Metadata > Custom Headers from Tool Parameters > Schema Extension
//! - Streamable HTTP > Request Metadata > Custom Headers from Tool Parameters > Value Encoding
//! - Streamable HTTP > Request Metadata > Case Sensitivity
//! - Server Features > Tools > Data Types > Tool > x-mcp-header

use std::collections::HashSet;

use serde_json::{Map, Value};

use crate::spec::{JS_SAFE_INT_MAX, JS_SAFE_INT_MIN};

const BASE64_SENTINEL_PREFIX: &str = "=?base64?";
const BASE64_SENTINEL_SUFFIX: &str = "?=";

/// A validated `x-mcp-header` binding on a statically reachable primitive property.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct XMcpHeaderBinding {
    /// Header suffix (the `{Name}` in `Mcp-Param-{Name}`).
    pub header_suffix: String,
    /// Chain of `properties` keys from schema root to the annotated property.
    pub property_path: Vec<String>,
    /// Primitive JSON Schema type (`"string"`, `"integer"`, or `"boolean"`).
    pub primitive_type: String,
}

/// RFC 9110 Section 5.1 `1*tchar` HTTP field-name token validation.
/// Spec: Streamable HTTP > Custom Headers from Tool Parameters > Schema Extension
pub fn is_http_token(s: &str) -> bool {
    if s.is_empty() {
        return false;
    }
    s.bytes().all(is_tchar)
}

fn is_tchar(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'!' | b'#' | b'$' | b'%' | b'&' | b'\'' | b'*' | b'+' | b'-' | b'.' | b'^' | b'_' | b'`' | b'|' | b'~')
}

/// Returns true if `raw` can be carried as a plain ASCII HTTP header value without Base64 encoding.
///
/// Spec: Streamable HTTP > Custom Headers from Tool Parameters > Value Encoding
/// - Visible ASCII (0x21..=0x7E), space (0x20), horizontal tab (0x09)
/// - No leading or trailing whitespace
/// - Must NOT match the Base64 sentinel pattern (`=?base64?...?=`)
pub fn is_plain_safe_header_value(raw: &str) -> bool {
    if raw.is_empty() {
        return true;
    }
    let bytes = raw.as_bytes();
    if matches!(bytes[0], b' ' | b'\t') || matches!(bytes[bytes.len() - 1], b' ' | b'\t') {
        return false;
    }
    if !bytes.iter().all(|&b| (0x21..=0x7E).contains(&b) || b == 0x20 || b == 0x09) {
        return false;
    }
    if raw.starts_with(BASE64_SENTINEL_PREFIX) && raw.ends_with(BASE64_SENTINEL_SUFFIX) {
        return false;
    }
    true
}

/// Encode a header value per Streamable HTTP > Value Encoding.
///
/// Plain safe ASCII values are returned as-is; all others are encoded as
/// `=?base64?{Base64(UTF-8)}?=`.
pub fn encode_header_value(raw: &str) -> String {
    if is_plain_safe_header_value(raw) {
        raw.to_string()
    } else {
        format!("{BASE64_SENTINEL_PREFIX}{}{BASE64_SENTINEL_SUFFIX}", base64_encode(raw.as_bytes()))
    }
}

/// Decode a header value per Streamable HTTP > Value Encoding.
pub fn decode_header_value(encoded: &str) -> Result<String, String> {
    if let Some(rest) = encoded.strip_prefix(BASE64_SENTINEL_PREFIX) {
        if let Some(b64) = rest.strip_suffix(BASE64_SENTINEL_SUFFIX) {
            let bytes = base64_decode(b64)?;
            return String::from_utf8(bytes).map_err(|e| format!("decoded base64 header value is not valid UTF-8: {e}"));
        }
    }
    Ok(encoded.to_string())
}

/// Convert a primitive JSON argument value to its header string representation.
///
/// Spec: Streamable HTTP > Value Encoding & Schema Extension
/// - `string` -> value as-is
/// - `integer` -> decimal string if within JS safe range [-2^53+1, 2^53-1]
/// - `boolean` -> `"true"` or `"false"`
/// - `null` or unsupported type -> `None`
pub fn primitive_value_to_header_string(val: &Value, expected_type: &str) -> Result<Option<String>, String> {
    if val.is_null() {
        return Ok(None);
    }
    match expected_type {
        "string" => match val.as_str() {
            Some(s) => Ok(Some(encode_header_value(s))),
            None => Err("expected string value for x-mcp-header parameter".to_string()),
        },
        "integer" => {
            let n = extract_safe_integer(val).ok_or_else(|| "x-mcp-header integer value is not a safe integer (-2^53+1..2^53-1)".to_string())?;
            Ok(Some(n.to_string()))
        }
        "boolean" => match val.as_bool() {
            Some(b) => Ok(Some(if b { "true".to_string() } else { "false".to_string() })),
            None => Err("expected boolean value for x-mcp-header parameter".to_string()),
        },
        other => Err(format!("unsupported x-mcp-header type '{other}'")),
    }
}

fn extract_safe_integer(val: &Value) -> Option<i64> {
    let n = val.as_number()?;
    if let Some(i) = n.as_i64() {
        if (JS_SAFE_INT_MIN..=JS_SAFE_INT_MAX).contains(&i) {
            return Some(i);
        }
        return None;
    }
    if let Some(u) = n.as_u64() {
        if u <= JS_SAFE_INT_MAX as u64 {
            return Some(u as i64);
        }
        return None;
    }
    if let Some(f) = n.as_f64() {
        if f.is_finite() && f.fract() == 0.0 && f >= JS_SAFE_INT_MIN as f64 && f <= JS_SAFE_INT_MAX as f64 {
            return Some(f as i64);
        }
    }
    None
}

/// Validate and extract all `x-mcp-header` bindings from a tool's `inputSchema`.
///
/// Spec: Streamable HTTP > Custom Headers from Tool Parameters > Schema Extension
/// and Server Features > Tools > Data Types > Tool > x-mcp-header.
pub fn extract_x_mcp_headers(input_schema: &Value) -> Result<Vec<XMcpHeaderBinding>, String> {
    let Some(root_obj) = input_schema.as_object() else {
        return Ok(Vec::new());
    };
    let mut bindings = Vec::new();
    let mut seen_lower = HashSet::new();
    let mut path = Vec::new();

    // Check root itself cannot carry x-mcp-header (root is an object, not a primitive property)
    if root_obj.contains_key("x-mcp-header") {
        return Err("x-mcp-header cannot be placed on the root schema object".to_string());
    }

    walk_schema_for_x_mcp_header(root_obj, true, &mut path, &mut seen_lower, &mut bindings, 0)?;
    Ok(bindings)
}

const MAX_WALK_DEPTH: usize = 32;

fn walk_schema_for_x_mcp_header(
    obj: &Map<String, Value>,
    statically_reachable: bool,
    path: &mut Vec<String>,
    seen_lower: &mut HashSet<String>,
    bindings: &mut Vec<XMcpHeaderBinding>,
    depth: usize,
) -> Result<(), String> {
    if depth > MAX_WALK_DEPTH {
        return Err("schema nesting depth exceeds maximum allowed limit (32)".to_string());
    }

    for (k, v) in obj {
        if k == "x-mcp-header" {
            if !statically_reachable || path.is_empty() {
                return Err("x-mcp-header is only allowed on properties statically reachable via 'properties' keys".to_string());
            }
            let Some(name) = v.as_str() else {
                return Err("x-mcp-header value must be a non-empty string".to_string());
            };
            if name.is_empty() {
                return Err("x-mcp-header value must not be empty".to_string());
            }
            if name.bytes().any(|b| b < 0x20 || b == 0x7F) {
                return Err(format!("x-mcp-header '{name}' contains control characters"));
            }
            if !is_http_token(name) {
                return Err(format!("x-mcp-header '{name}' is not a valid RFC 9110 HTTP token (1*tchar)"));
            }
            let lower = name.to_ascii_lowercase();
            if !seen_lower.insert(lower) {
                return Err(format!("duplicate x-mcp-header '{name}' (must be case-insensitively unique)"));
            }
            let prim_type = match obj.get("type").and_then(Value::as_str) {
                Some(t @ ("string" | "integer" | "boolean")) => t.to_string(),
                Some("number") => {
                    return Err(format!("x-mcp-header '{name}' cannot be applied to type 'number' (only string, integer, boolean)"));
                }
                Some(other) => {
                    return Err(format!("x-mcp-header '{name}' cannot be applied to non-primitive type '{other}'"));
                }
                None => {
                    return Err(format!("x-mcp-header '{name}' requires an explicit primitive type (string, integer, or boolean)"));
                }
            };
            bindings.push(XMcpHeaderBinding { header_suffix: name.to_string(), property_path: path.clone(), primitive_type: prim_type });
        } else if k == "properties" {
            if let Some(props) = v.as_object() {
                for (prop_name, prop_schema) in props {
                    if let Some(prop_obj) = prop_schema.as_object() {
                        path.push(prop_name.clone());
                        walk_schema_for_x_mcp_header(prop_obj, statically_reachable, path, seen_lower, bindings, depth + 1)?;
                        path.pop();
                    }
                }
            }
        } else {
            // Any other keyword (items, oneOf, anyOf, allOf, not, if/then/else, $defs, additionalProperties...)
            // is NOT statically reachable through a pure `properties` chain.
            // We still walk it to reject any forbidden x-mcp-header placed inside it!
            walk_unreachable_value(v, depth + 1)?;
        }
    }

    Ok(())
}

fn walk_unreachable_value(val: &Value, depth: usize) -> Result<(), String> {
    if depth > MAX_WALK_DEPTH {
        return Ok(());
    }
    match val {
        Value::Object(map) => {
            if map.contains_key("x-mcp-header") {
                return Err("x-mcp-header must not appear inside array items, combinators, conditionals, or non-property subschemas".to_string());
            }
            for child in map.values() {
                walk_unreachable_value(child, depth + 1)?;
            }
        }
        Value::Array(arr) => {
            for item in arr {
                walk_unreachable_value(item, depth + 1)?;
            }
        }
        _ => {}
    }
    Ok(())
}

/// Extract custom `Mcp-Param-{Name}` headers from `arguments` using validated bindings.
/// Spec: Streamable HTTP > Custom Headers from Tool Parameters > Client Behavior
pub fn build_custom_param_headers(bindings: &[XMcpHeaderBinding], arguments: &Value) -> Result<Map<String, Value>, String> {
    let mut out = Map::new();
    for binding in bindings {
        let mut cursor = arguments;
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
        if !found || cursor.is_null() {
            continue;
        }
        if let Some(encoded) = primitive_value_to_header_string(cursor, &binding.primitive_type)? {
            out.insert(format!("{}{}", crate::spec::HEADER_PARAM_PREFIX, binding.header_suffix), Value::String(encoded));
        }
    }
    Ok(out)
}

/// Case-insensitive lookup in a JSON headers object.
/// Spec: Streamable HTTP > Request Metadata > Case Sensitivity
pub fn get_header_ci<'a>(headers: &'a Map<String, Value>, name: &str) -> Option<&'a str> {
    for (k, v) in headers {
        if k.eq_ignore_ascii_case(name) {
            if let Some(s) = v.as_str() {
                return Some(s);
            }
        }
    }
    None
}

/// Pure-Rust RFC 4648 standard Base64 encoder (no external crate).
pub fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    let mut chunks = input.chunks_exact(3);
    for chunk in &mut chunks {
        let n = ((chunk[0] as u32) << 16) | ((chunk[1] as u32) << 8) | (chunk[2] as u32);
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        out.push(TABLE[(n & 0x3F) as usize] as char);
    }
    let rem = chunks.remainder();
    match rem.len() {
        1 => {
            let n = (rem[0] as u32) << 16;
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push('=');
            out.push('=');
        }
        2 => {
            let n = ((rem[0] as u32) << 16) | ((rem[1] as u32) << 8);
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
            out.push('=');
        }
        _ => {}
    }
    out
}

/// Pure-Rust RFC 4648 standard Base64 decoder (no external crate).
pub fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    let bytes = input.as_bytes();
    if bytes.len() % 4 != 0 {
        return Err("invalid base64 length".to_string());
    }
    let mut out = Vec::with_capacity((bytes.len() / 4) * 3);
    for (idx, chunk) in bytes.chunks_exact(4).enumerate() {
        let is_last = (idx + 1) * 4 == bytes.len();
        let a = b64_val(chunk[0]).ok_or_else(|| "invalid base64 character".to_string())?;
        let b = b64_val(chunk[1]).ok_or_else(|| "invalid base64 character".to_string())?;
        let pad_c = chunk[2] == b'=';
        let pad_d = chunk[3] == b'=';

        if (pad_c || pad_d) && !is_last {
            return Err("base64 padding found before end of input".to_string());
        }
        if pad_c && !pad_d {
            return Err("invalid base64 padding".to_string());
        }

        let c = if pad_c { 0 } else { b64_val(chunk[2]).ok_or_else(|| "invalid base64 character".to_string())? };
        let d = if pad_d { 0 } else { b64_val(chunk[3]).ok_or_else(|| "invalid base64 character".to_string())? };

        out.push((a << 2) | (b >> 4));
        if !pad_c {
            out.push((b << 4) | (c >> 2));
        }
        if !pad_d {
            out.push((c << 6) | d);
        }
    }
    Ok(out)
}

fn b64_val(b: u8) -> Option<u8> {
    match b {
        b'A'..=b'Z' => Some(b - b'A'),
        b'a'..=b'z' => Some(b - b'a' + 26),
        b'0'..=b'9' => Some(b - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}
