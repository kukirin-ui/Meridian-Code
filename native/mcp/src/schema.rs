//! JSON Schema validation (2020-12 default + draft-07) for MCP tools and arguments.
//!
//! Spec references:
//! - Basic > JSON Schema Usage > Schema Dialect
//! - Basic > JSON Schema Usage > Implementation Requirements
//! - Basic > JSON Schema Usage > $ref Resolution
//! - Basic > JSON Schema Usage > Composition-Keyword Resource Use
//! - Server Features > Tools > Data Types > Tool

use serde_json::{Map, Value};

use crate::headers::{extract_x_mcp_headers, XMcpHeaderBinding};

/// Maximum recursion depth for schema validation to prevent DoS.
/// Spec: Basic > JSON Schema Usage > Composition-Keyword Resource Use
pub const MAX_SCHEMA_DEPTH: usize = 32;

/// Maximum subschema evaluations per validation call to prevent DoS.
/// Spec: Basic > JSON Schema Usage > Composition-Keyword Resource Use
pub const MAX_SCHEMA_NODES: usize = 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SchemaDialect {
    Draft202012,
    Draft07,
}

/// Detect and validate the JSON Schema dialect from `$schema`.
/// Spec: Basic > JSON Schema Usage > Schema Dialect & Implementation Requirements
pub fn check_dialect(schema: &Map<String, Value>) -> Result<SchemaDialect, String> {
    let Some(val) = schema.get("$schema") else {
        return Ok(SchemaDialect::Draft202012);
    };
    let Some(uri) = val.as_str() else {
        return Err("Schema '$schema' must be a string URI.".to_string());
    };
    match uri {
        "https://json-schema.org/draft/2020-12/schema" | "http://json-schema.org/draft/2020-12/schema" | "https://json-schema.org/draft/2020-12/schema#" => {
            Ok(SchemaDialect::Draft202012)
        }
        "http://json-schema.org/draft-07/schema#"
        | "https://json-schema.org/draft-07/schema#"
        | "http://json-schema.org/draft-07/schema"
        | "https://json-schema.org/draft-07/schema" => Ok(SchemaDialect::Draft07),
        other => Err(format!("Unsupported JSON Schema dialect '{other}' (supported: 2020-12 and draft-07).")),
    }
}

/// Validate that a tool's `inputSchema` is structurally sound and extract its `x-mcp-header` bindings.
///
/// Spec:
/// - Server Features > Tools > Data Types > Tool
/// - Basic > JSON Schema Usage
/// - Streamable HTTP > Custom Headers from Tool Parameters > Schema Extension
pub fn validate_tool_input_schema(schema: &Value) -> Result<Vec<XMcpHeaderBinding>, String> {
    let Some(obj) = schema.as_object() else {
        return Err("Tool inputSchema must be a JSON object.".to_string());
    };
    let _dialect = check_dialect(obj)?;

    // Tool inputSchema root type must be "object" if specified (and MCP tools take an arguments object).
    if let Some(t) = obj.get("type") {
        if t.as_str() != Some("object") {
            return Err("Tool inputSchema root 'type' must be 'object'.".to_string());
        }
    }

    let mut nodes = 0usize;
    validate_schema_node(schema, schema, 0, &mut nodes)?;

    // Validate all x-mcp-header annotations (strictly required for Streamable HTTP).
    extract_x_mcp_headers(schema)
}

fn validate_schema_node(node: &Value, root: &Value, depth: usize, nodes: &mut usize) -> Result<(), String> {
    if depth > MAX_SCHEMA_DEPTH {
        return Err("Schema exceeds maximum nesting depth of 32.".to_string());
    }
    *nodes += 1;
    if *nodes > MAX_SCHEMA_NODES {
        return Err("Schema exceeds maximum node budget of 1024.".to_string());
    }

    match node {
        Value::Bool(_) => return Ok(()),
        Value::Object(_) => {}
        _ => return Err("JSON Schema node must be an object or boolean.".to_string()),
    }

    let obj = node.as_object().expect("checked object");

    // Check $ref: reject external/network URIs and unresolved local pointers.
    // Spec: Basic > JSON Schema Usage > $ref Resolution
    if let Some(ref_val) = obj.get("$ref") {
        let Some(ref_str) = ref_val.as_str() else {
            return Err("Schema '$ref' must be a string.".to_string());
        };
        resolve_local_ref(root, ref_str)?;
    }

    if let Some(t) = obj.get("type") {
        match t {
            Value::String(s) => {
                if !is_valid_json_type(s) {
                    return Err(format!("Schema contains unknown type '{s}'."));
                }
            }
            Value::Array(arr) => {
                if arr.is_empty() {
                    return Err("Schema 'type' array must not be empty.".to_string());
                }
                for item in arr {
                    let Some(s) = item.as_str() else {
                        return Err("Schema 'type' array entries must be strings.".to_string());
                    };
                    if !is_valid_json_type(s) {
                        return Err(format!("Schema contains unknown type '{s}'."));
                    }
                }
            }
            _ => return Err("Schema 'type' must be a string or array of strings.".to_string()),
        }
    }

    if let Some(props) = obj.get("properties") {
        let Some(props_obj) = props.as_object() else {
            return Err("Schema 'properties' must be an object.".to_string());
        };
        for prop_schema in props_obj.values() {
            validate_schema_node(prop_schema, root, depth + 1, nodes)?;
        }
    }

    if let Some(req) = obj.get("required") {
        let Some(req_arr) = req.as_array() else {
            return Err("Schema 'required' must be an array of strings.".to_string());
        };
        for item in req_arr {
            if !item.is_string() {
                return Err("Schema 'required' entries must be strings.".to_string());
            }
        }
    }

    if let Some(ap) = obj.get("additionalProperties") {
        validate_schema_node(ap, root, depth + 1, nodes)?;
    }

    if let Some(items) = obj.get("items") {
        validate_schema_node(items, root, depth + 1, nodes)?;
    }

    if let Some(en) = obj.get("enum") {
        let Some(arr) = en.as_array() else {
            return Err("Schema 'enum' must be a non-empty array.".to_string());
        };
        if arr.is_empty() {
            return Err("Schema 'enum' must not be empty.".to_string());
        }
    }

    for kw in ["minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties"] {
        if let Some(v) = obj.get(kw) {
            if v.as_u64().is_none() {
                return Err(format!("Schema '{kw}' must be a non-negative integer."));
            }
        }
    }

    for kw in ["minimum", "maximum", "multipleOf"] {
        if let Some(v) = obj.get(kw) {
            if v.as_f64().is_none() {
                return Err(format!("Schema '{kw}' must be a number."));
            }
        }
    }
    if let Some(m) = obj.get("multipleOf").and_then(Value::as_f64) {
        if m <= 0.0 || !m.is_finite() {
            return Err("Schema 'multipleOf' must be a finite number greater than 0.".to_string());
        }
    }

    for kw in ["allOf", "anyOf", "oneOf"] {
        if let Some(v) = obj.get(kw) {
            let Some(arr) = v.as_array() else {
                return Err(format!("Schema '{kw}' must be a non-empty array."));
            };
            if arr.is_empty() {
                return Err(format!("Schema '{kw}' must not be empty."));
            }
            for sub in arr {
                validate_schema_node(sub, root, depth + 1, nodes)?;
            }
        }
    }

    if let Some(not_schema) = obj.get("not") {
        validate_schema_node(not_schema, root, depth + 1, nodes)?;
    }

    for defs_kw in ["$defs", "definitions"] {
        if let Some(defs) = obj.get(defs_kw) {
            let Some(defs_obj) = defs.as_object() else {
                return Err(format!("Schema '{defs_kw}' must be an object."));
            };
            for sub in defs_obj.values() {
                validate_schema_node(sub, root, depth + 1, nodes)?;
            }
        }
    }

    Ok(())
}

/// Resolve a local JSON Pointer `$ref` (e.g. `#/$defs/Address`), rejecting all external URIs.
/// Spec: Basic > JSON Schema Usage > `$ref` Resolution
pub fn resolve_local_ref<'a>(root: &'a Value, ref_str: &str) -> Result<&'a Value, String> {
    if !ref_str.starts_with('#') {
        return Err(format!("External or network '$ref' '{ref_str}' is forbidden and cannot be dereferenced."));
    }
    if ref_str == "#" {
        return Ok(root);
    }
    let Some(pointer) = ref_str.strip_prefix("#/") else {
        return Err(format!("Unsupported '$ref' fragment '{ref_str}'."));
    };
    let mut cur = root;
    for raw_seg in pointer.split('/') {
        let seg = raw_seg.replace("~1", "/").replace("~0", "~");
        cur = match cur {
            Value::Object(map) => map.get(&seg).ok_or_else(|| format!("Unresolved local '$ref' '{ref_str}'."))?,
            Value::Array(arr) => {
                let idx: usize = seg.parse().map_err(|_| format!("Unresolved local '$ref' '{ref_str}'."))?;
                arr.get(idx).ok_or_else(|| format!("Unresolved local '$ref' '{ref_str}'."))?
            }
            _ => return Err(format!("Unresolved local '$ref' '{ref_str}'.")),
        };
    }
    Ok(cur)
}

fn is_valid_json_type(t: &str) -> bool {
    matches!(t, "object" | "string" | "integer" | "number" | "boolean" | "array" | "null")
}

/// Validate a JSON value against a JSON Schema, returning at most ONE plain English sentence on error.
pub fn validate_instance(schema: &Value, instance: &Value) -> Result<(), String> {
    let mut nodes = 0usize;
    validate_instance_at(schema, schema, instance, "", 0, &mut nodes)
}

fn validate_instance_at(schema: &Value, root: &Value, instance: &Value, path: &str, depth: usize, nodes: &mut usize) -> Result<(), String> {
    if depth > MAX_SCHEMA_DEPTH {
        return Err(format!("{} could not be validated because schema nesting exceeded the depth limit of {MAX_SCHEMA_DEPTH}.", label_path(path)));
    }
    *nodes += 1;
    if *nodes > MAX_SCHEMA_NODES {
        return Err(format!("{} could not be validated because schema evaluation exceeded the node limit of {MAX_SCHEMA_NODES}.", label_path(path)));
    }

    match schema {
        Value::Bool(true) => return Ok(()),
        Value::Bool(false) => {
            return Err(format!("{} is disallowed by the tool schema.", label_path(path)));
        }
        Value::Object(_) => {}
        _ => {
            return Err("Tool schema is invalid because a schema node is not an object or boolean.".to_string());
        }
    }

    let obj = schema.as_object().expect("checked object");

    if let Some(ref_str) = obj.get("$ref").and_then(Value::as_str) {
        let target = resolve_local_ref(root, ref_str)?;
        validate_instance_at(target, root, instance, path, depth + 1, nodes)?;
    }

    // 1. const
    if let Some(expected) = obj.get("const") {
        if !json_equals(instance, expected) {
            return Err(format!("{} must equal {expected}, got {instance}.", label_path(path)));
        }
    }

    // 2. enum
    if let Some(en) = obj.get("enum").and_then(Value::as_array) {
        if !en.iter().any(|candidate| json_equals(instance, candidate)) {
            let allowed: Vec<String> = en.iter().map(Value::to_string).collect();
            return Err(format!("{} must be one of [{}], got {instance}.", label_path(path), allowed.join(", ")));
        }
    }

    // 3. type
    if let Some(type_val) = obj.get("type") {
        match type_val {
            Value::String(expected) => {
                if !matches_json_type(instance, expected) {
                    return Err(format!("{} must be of type {expected}, got {}.", label_path(path), actual_json_type(instance)));
                }
            }
            Value::Array(types) => {
                let allowed: Vec<&str> = types.iter().filter_map(Value::as_str).collect();
                if !allowed.iter().any(|t| matches_json_type(instance, t)) {
                    return Err(format!("{} must be one of types [{}], got {}.", label_path(path), allowed.join(", "), actual_json_type(instance)));
                }
            }
            _ => {}
        }
    }

    // 4. String constraints
    if let Some(s) = instance.as_str() {
        let char_len = s.chars().count();
        if let Some(min_len) = obj.get("minLength").and_then(Value::as_u64) {
            if (char_len as u64) < min_len {
                return Err(format!("{} must be at least {min_len} characters long, got {char_len}.", label_path(path)));
            }
        }
        if let Some(max_len) = obj.get("maxLength").and_then(Value::as_u64) {
            if (char_len as u64) > max_len {
                return Err(format!("{} must be at most {max_len} characters long, got {char_len}.", label_path(path)));
            }
        }
    }

    // 5. Numeric constraints
    if let Some(n) = instance.as_f64() {
        if let Some(min) = obj.get("minimum").and_then(Value::as_f64) {
            let exclusive_draft07 = obj.get("exclusiveMinimum").and_then(Value::as_bool).unwrap_or(false);
            if exclusive_draft07 {
                if n <= min {
                    return Err(format!("{} must be strictly greater than {min}, got {instance}.", label_path(path)));
                }
            } else if n < min {
                return Err(format!("{} must be at least {min}, got {instance}.", label_path(path)));
            }
        }
        if let Some(ex_min) = obj.get("exclusiveMinimum").and_then(Value::as_f64) {
            if n <= ex_min {
                return Err(format!("{} must be strictly greater than {ex_min}, got {instance}.", label_path(path)));
            }
        }
        if let Some(max) = obj.get("maximum").and_then(Value::as_f64) {
            let exclusive_draft07 = obj.get("exclusiveMaximum").and_then(Value::as_bool).unwrap_or(false);
            if exclusive_draft07 {
                if n >= max {
                    return Err(format!("{} must be strictly less than {max}, got {instance}.", label_path(path)));
                }
            } else if n > max {
                return Err(format!("{} must be at most {max}, got {instance}.", label_path(path)));
            }
        }
        if let Some(ex_max) = obj.get("exclusiveMaximum").and_then(Value::as_f64) {
            if n >= ex_max {
                return Err(format!("{} must be strictly less than {ex_max}, got {instance}.", label_path(path)));
            }
        }
        if let Some(mult) = obj.get("multipleOf").and_then(Value::as_f64) {
            if mult > 0.0 && mult.is_finite() {
                let quotient = n / mult;
                let nearest = quotient.round();
                if (quotient - nearest).abs() > 1e-9 {
                    return Err(format!("{} must be a multiple of {mult}, got {instance}.", label_path(path)));
                }
            }
        }
    }

    // 6. Array constraints
    if let Some(arr) = instance.as_array() {
        if let Some(min_items) = obj.get("minItems").and_then(Value::as_u64) {
            if (arr.len() as u64) < min_items {
                return Err(format!("{} must contain at least {min_items} items, got {}.", label_path(path), arr.len()));
            }
        }
        if let Some(max_items) = obj.get("maxItems").and_then(Value::as_u64) {
            if (arr.len() as u64) > max_items {
                return Err(format!("{} must contain at most {max_items} items, got {}.", label_path(path), arr.len()));
            }
        }
        if obj.get("uniqueItems").and_then(Value::as_bool) == Some(true) {
            for i in 0..arr.len() {
                for j in (i + 1)..arr.len() {
                    if json_equals(&arr[i], &arr[j]) {
                        return Err(format!("{} must contain only unique items, but items at index {i} and {j} are duplicates.", label_path(path)));
                    }
                }
            }
        }
        if let Some(item_schema) = obj.get("items") {
            for (i, item) in arr.iter().enumerate() {
                let child_path = if path.is_empty() { format!("[{i}]") } else { format!("{path}[{i}]") };
                validate_instance_at(item_schema, root, item, &child_path, depth + 1, nodes)?;
            }
        }
    }

    // 7. Object constraints
    if let Some(inst_obj) = instance.as_object() {
        if let Some(min_props) = obj.get("minProperties").and_then(Value::as_u64) {
            if (inst_obj.len() as u64) < min_props {
                return Err(format!("{} must have at least {min_props} properties, got {}.", label_path(path), inst_obj.len()));
            }
        }
        if let Some(max_props) = obj.get("maxProperties").and_then(Value::as_u64) {
            if (inst_obj.len() as u64) > max_props {
                return Err(format!("{} must have at most {max_props} properties, got {}.", label_path(path), inst_obj.len()));
            }
        }
        if let Some(req_arr) = obj.get("required").and_then(Value::as_array) {
            for req in req_arr {
                if let Some(key) = req.as_str() {
                    if !inst_obj.contains_key(key) {
                        let missing = join_path(path, key);
                        return Err(format!("Missing required argument '{missing}'."));
                    }
                }
            }
        }
        let props = obj.get("properties").and_then(Value::as_object);
        let add_props = obj.get("additionalProperties");
        for (k, v) in inst_obj {
            let child_path = join_path(path, k);
            if let Some(prop_schema) = props.and_then(|p| p.get(k)) {
                validate_instance_at(prop_schema, root, v, &child_path, depth + 1, nodes)?;
            } else if let Some(ap) = add_props {
                match ap {
                    Value::Bool(false) => {
                        return Err(format!("Unexpected argument '{child_path}' is not allowed by the tool schema."));
                    }
                    Value::Bool(true) => {}
                    sub => {
                        validate_instance_at(sub, root, v, &child_path, depth + 1, nodes)?;
                    }
                }
            }
        }
    }

    // 8. Composition keywords: allOf, anyOf, oneOf, not
    if let Some(all_of) = obj.get("allOf").and_then(Value::as_array) {
        for sub in all_of {
            validate_instance_at(sub, root, instance, path, depth + 1, nodes)?;
        }
    }
    if let Some(any_of) = obj.get("anyOf").and_then(Value::as_array) {
        let mut matched = false;
        for sub in any_of {
            if validate_instance_at(sub, root, instance, path, depth + 1, nodes).is_ok() {
                matched = true;
                break;
            }
        }
        if !matched {
            return Err(format!("{} does not match any of the allowed schema variants.", label_path(path)));
        }
    }
    if let Some(one_of) = obj.get("oneOf").and_then(Value::as_array) {
        let mut matches = 0usize;
        for sub in one_of {
            if validate_instance_at(sub, root, instance, path, depth + 1, nodes).is_ok() {
                matches += 1;
            }
        }
        if matches != 1 {
            return Err(format!("{} must match exactly one schema variant, but matched {matches}.", label_path(path)));
        }
    }
    if let Some(not_schema) = obj.get("not") {
        if validate_instance_at(not_schema, root, instance, path, depth + 1, nodes).is_ok() {
            return Err(format!("{} matched a forbidden 'not' schema.", label_path(path)));
        }
    }

    Ok(())
}

fn label_path(path: &str) -> String {
    if path.is_empty() {
        "Arguments".to_string()
    } else {
        format!("Argument '{path}'")
    }
}

fn join_path(base: &str, key: &str) -> String {
    if base.is_empty() {
        key.to_string()
    } else {
        format!("{base}.{key}")
    }
}

fn matches_json_type(val: &Value, expected: &str) -> bool {
    match expected {
        "null" => val.is_null(),
        "boolean" => val.is_boolean(),
        "string" => val.is_string(),
        "array" => val.is_array(),
        "object" => val.is_object(),
        "number" => val.is_number(),
        "integer" => {
            if let Some(n) = val.as_number() {
                if n.is_i64() || n.is_u64() {
                    return true;
                }
                if let Some(f) = n.as_f64() {
                    return f.is_finite() && f.fract() == 0.0;
                }
            }
            false
        }
        _ => false,
    }
}

fn actual_json_type(val: &Value) -> &'static str {
    match val {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(n) => {
            if n.is_i64() || n.is_u64() {
                "integer"
            } else {
                "number"
            }
        }
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

/// JSON Schema equality (numbers 1 and 1.0 are equal per JSON Schema spec).
fn json_equals(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(na), Value::Number(nb)) => match (na.as_f64(), nb.as_f64()) {
            (Some(fa), Some(fb)) => fa == fb,
            _ => na == nb,
        },
        (Value::Array(aa), Value::Array(ab)) => aa.len() == ab.len() && aa.iter().zip(ab.iter()).all(|(x, y)| json_equals(x, y)),
        (Value::Object(oa), Value::Object(ob)) => oa.len() == ob.len() && oa.iter().all(|(k, va)| ob.get(k).is_some_and(|vb| json_equals(va, vb))),
        _ => a == b,
    }
}

/// JSON Schema draft-07 / 2020-12 validation keywords that this validator does NOT enforce.
/// Reported explicitly in call responses as "unchecked": [...] so callers never receive
/// a silent valid: true when unsupported constraints exist.
const UNCHECKED_VALIDATION_KEYWORDS: &[&str] = &[
    "pattern",
    "format",
    "if",
    "then",
    "else",
    "dependentRequired",
    "dependentSchemas",
    "dependencies",
    "patternProperties",
    "propertyNames",
    "contains",
    "minContains",
    "maxContains",
    "prefixItems",
    "unevaluatedProperties",
    "unevaluatedItems",
    "contentMediaType",
    "contentEncoding",
    "contentSchema",
];

/// Collect all unchecked JSON Schema validation keywords present anywhere in schema.
/// Returns a sorted, deduplicated list of keyword names.
pub fn collect_unchecked_keywords(schema: &Value) -> Vec<String> {
    let mut found = std::collections::BTreeSet::new();
    let mut nodes = 0usize;
    walk_unchecked(schema, 0, &mut nodes, &mut found);
    found.into_iter().collect()
}

fn walk_unchecked(node: &Value, depth: usize, nodes: &mut usize, found: &mut std::collections::BTreeSet<String>) {
    if depth > MAX_SCHEMA_DEPTH || *nodes > MAX_SCHEMA_NODES {
        return;
    }
    *nodes += 1;
    let Some(obj) = node.as_object() else {
        return;
    };

    for &kw in UNCHECKED_VALIDATION_KEYWORDS {
        if obj.contains_key(kw) {
            found.insert(kw.to_string());
        }
    }

    for map_kw in ["properties", "$defs", "definitions", "patternProperties", "dependentSchemas"] {
        if let Some(sub_map) = obj.get(map_kw).and_then(Value::as_object) {
            for sub in sub_map.values() {
                walk_unchecked(sub, depth + 1, nodes, found);
            }
        }
    }
    for single_kw in ["items", "additionalProperties", "not", "if", "then", "else", "contains", "propertyNames"] {
        if let Some(sub) = obj.get(single_kw) {
            walk_unchecked(sub, depth + 1, nodes, found);
        }
    }
    for arr_kw in ["allOf", "anyOf", "oneOf", "prefixItems"] {
        if let Some(arr) = obj.get(arr_kw).and_then(Value::as_array) {
            for sub in arr {
                walk_unchecked(sub, depth + 1, nodes, found);
            }
        }
    }
}
