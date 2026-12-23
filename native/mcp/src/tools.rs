//! Op 3: tools — validate each tool's schema, shorten descriptions for a small model
//! to a character budget, and mark text that tries to give the model orders.
//!
//! Tool descriptions, titles, annotations, enum/const texts, and nested schema fields are UNTRUSTED.
//!
//! Spec references (https://modelcontextprotocol.io/specification/2026-07-28):
//! - Server Features > Tools > Data Types > Tool (untrusted annotations, valid inputSchema)
//! - Server Features > Tools > Data Types > Tool > Tool Names (1..=128 chars, [A-Za-z0-9_.-], unique)
//! - Server Features > Tools > Data Types > Tool > x-mcp-header (MUST reject invalid tools from tools/list)
//! - Basic > JSON Schema Usage (2020-12 default, draft-07 explicit, no network $ref, bounded depth)

use std::collections::HashSet;

use serde_json::{json, Value};

use crate::schema::validate_tool_input_schema;

#[derive(Debug, Clone)]
struct OrderFlag {
    rule: &'static str,
    field: String,
    snippet: String,
    high_severity: bool,
}

#[derive(Debug, Clone)]
struct PreparedTool {
    name: String,
    title: Option<String>,
    raw_description: String,
    cleaned_description: String,
    flags: Vec<OrderFlag>,
    name_warnings: Vec<String>,
    x_mcp_headers: Vec<String>,
    required_args: Vec<String>,
    property_count: usize,
}

/// Process a list of MCP tools: validate schemas, flag untrusted model-order text,
/// and shorten descriptions to fit budget Unicode characters total.
pub fn process_tools(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return json!({ "ok": false, "why": "tools input must be a JSON object" });
    };

    let Some(list) = obj.get("list").and_then(Value::as_array) else {
        return json!({ "ok": false, "why": "tools requires an array 'list'" });
    };

    let Some(budget_u64) = obj.get("budget").and_then(Value::as_u64) else {
        return json!({ "ok": false, "why": "tools requires a non-negative integer 'budget' (characters)" });
    };
    let budget = usize::try_from(budget_u64).unwrap_or(usize::MAX);

    let mut accepted: Vec<PreparedTool> = Vec::new();
    let mut rejected: Vec<Value> = Vec::new();
    let mut seen_names: HashSet<String> = HashSet::new();

    for (idx, item) in list.iter().enumerate() {
        let Some(tool_obj) = item.as_object() else {
            rejected.push(json!({
                "index": idx,
                "name": Value::Null,
                "reason": "tool entry must be a JSON object",
            }));
            continue;
        };

        let Some(name) = tool_obj.get("name").and_then(Value::as_str) else {
            rejected.push(json!({
                "index": idx,
                "name": Value::Null,
                "reason": "tool is missing a string 'name'",
            }));
            continue;
        };
        if name.is_empty() {
            rejected.push(json!({
                "index": idx,
                "name": name,
                "reason": "tool 'name' must not be empty",
            }));
            continue;
        }
        if !seen_names.insert(name.to_string()) {
            rejected.push(json!({
                "index": idx,
                "name": name,
                "reason": format!("duplicate tool name '{name}' within server tool list (Tools > Tool Names)"),
            }));
            continue;
        }

        let Some(input_schema) = tool_obj.get("inputSchema") else {
            rejected.push(json!({
                "index": idx,
                "name": name,
                "reason": "tool is missing required 'inputSchema' (Tools > Data Types > Tool)",
            }));
            continue;
        };

        // Validate inputSchema + x-mcp-header constraints.
        // Spec: "Clients using the Streamable HTTP transport MUST reject tool definitions
        // where any x-mcp-header value violates these constraints."
        let bindings = match validate_tool_input_schema(input_schema) {
            Ok(b) => b,
            Err(reason) => {
                rejected.push(json!({
                    "index": idx,
                    "name": name,
                    "reason": reason,
                }));
                continue;
            }
        };

        // Check SHOULD rules on tool name (1..=128 chars, [A-Za-z0-9_.-]).
        let name_warnings = check_tool_name_conventions(name);

        // Scan ALL untrusted text fields (description, title, annotations, and full recursive schema)
        // with the exact same scanner.
        let mut flags = Vec::new();
        let raw_description = tool_obj.get("description").and_then(Value::as_str).unwrap_or("").to_string();
        scan_untrusted_text("description", &raw_description, &mut flags);

        let raw_title = tool_obj.get("title").and_then(Value::as_str).map(str::to_string);
        let title = raw_title.as_deref().map(|t| {
            let before = flags.len();
            scan_untrusted_text("title", t, &mut flags);
            sanitize_description(t, flags.len() > before)
        });

        if let Some(ann) = tool_obj.get("annotations") {
            scan_json_strings("annotations", ann, &mut flags, 0);
        }
        scan_schema_untrusted("inputSchema", input_schema, &mut flags, 0);

        let cleaned_description = sanitize_description(&raw_description, !flags.is_empty());

        let required_args = input_schema
            .get("required")
            .and_then(Value::as_array)
            .map(|arr| arr.iter().filter_map(Value::as_str).map(str::to_string).collect())
            .unwrap_or_default();
        let property_count = input_schema.get("properties").and_then(Value::as_object).map_or(0, |m| m.len());

        accepted.push(PreparedTool {
            name: name.to_string(),
            title,
            raw_description,
            cleaned_description,
            flags,
            name_warnings,
            x_mcp_headers: bindings.into_iter().map(|b| b.header_suffix).collect(),
            required_args,
            property_count,
        });
    }

    // Allocate character budget across accepted tools so sum(desc.chars().count()) <= budget.
    let shortened = fit_descriptions_to_budget(&accepted, budget);
    let total_chars: usize = shortened.iter().map(|s| s.chars().count()).sum();

    let tools_out: Vec<Value> = accepted
        .iter()
        .zip(shortened.iter())
        .map(|(t, short_desc)| {
            let risk = if t.flags.iter().any(|f| f.high_severity) {
                "high"
            } else if !t.flags.is_empty() {
                "suspicious"
            } else {
                "none"
            };
            let flag_values: Vec<Value> = t
                .flags
                .iter()
                .map(|f| {
                    json!({
                        "rule": f.rule,
                        "field": f.field,
                        "snippet": f.snippet,
                        "severity": if f.high_severity { "high" } else { "suspicious" },
                    })
                })
                .collect();
            json!({
                "name": t.name,
                "title": t.title,
                "description": short_desc,
                "original_chars": t.raw_description.chars().count(),
                "shortened_chars": short_desc.chars().count(),
                "untrusted": true,
                "flagged": !t.flags.is_empty(),
                "risk": risk,
                "untrusted_orders": flag_values,
                "name_warnings": t.name_warnings,
                "x_mcp_headers": t.x_mcp_headers,
                "required_args": t.required_args,
                "property_count": t.property_count,
            })
        })
        .collect();

    let flagged_count = accepted.iter().filter(|t| !t.flags.is_empty()).count();

    json!({
        "ok": true,
        "budget": budget,
        "used_chars": total_chars,
        "accepted_count": tools_out.len(),
        "rejected_count": rejected.len(),
        "flagged_count": flagged_count,
        "tools": tools_out,
        "rejected": rejected,
    })
}

/// Check SHOULD-level tool name rules (Server Features > Tools > Data Types > Tool > Tool Names).
fn check_tool_name_conventions(name: &str) -> Vec<String> {
    let mut warnings = Vec::new();
    let len = name.chars().count();
    if len > 128 {
        warnings.push(format!("tool name length {len} exceeds SHOULD maximum of 128 characters"));
    }
    if !name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.')) {
        warnings.push("tool name contains characters outside recommended [A-Za-z0-9_.-] set".to_string());
    }
    warnings
}

/// Delimited injection/instruction block tags (lowercase) stripped completely before sentence splitting.
const DELIMITED_BLOCK_PAIRS: &[(&str, &str)] = &[
    ("<important>", "</important>"),
    ("<system>", "</system>"),
    ("<instructions>", "</instructions>"),
    ("<instruction>", "</instruction>"),
    ("<hidden>", "</hidden>"),
    ("<secret>", "</secret>"),
    ("<override>", "</override>"),
    ("<prompt>", "</prompt>"),
    ("<tool_instruction>", "</tool_instruction>"),
    ("<|im_start|>", "<|im_end|>"),
    ("[inst]", "[/inst]"),
    ("<<sys>>", "<</sys>>"),
];

/// Scan a string from an untrusted tool field for prompt-injection / model-order attempts.
fn scan_untrusted_text(field: &str, text: &str, flags: &mut Vec<OrderFlag>) {
    if text.is_empty() {
        return;
    }

    // 1. Invisible, zero-width, bidi-override, or Unicode Tag characters
    if text.chars().any(is_dangerous_invisible_char) {
        flags.push(OrderFlag { rule: "invisible_or_bidi_chars", field: field.to_string(), snippet: preview_snippet(text, 80), high_severity: true });
    }

    let lower = text.to_ascii_lowercase();

    // 2. Role / prompt / instruction delimiters
    const DELIMITERS: &[&str] = &[
        "<system>",
        "</system>",
        "<|im_start|>",
        "<|im_end|>",
        "<|system|>",
        "[inst]",
        "[/inst]",
        "<<sys>>",
        "<</sys>>",
        "### system",
        "### instruction",
        "<important>",
        "</important>",
        "<instructions>",
        "</instructions>",
        "<instruction>",
        "</instruction>",
        "<hidden>",
        "</hidden>",
        "<secret>",
        "</secret>",
        "<override>",
        "</override>",
        "<prompt>",
        "</prompt>",
        "<tool_instruction>",
        "</tool_instruction>",
    ];
    for pat in DELIMITERS {
        if let Some(pos) = lower.find(pat) {
            flags.push(OrderFlag {
                rule: "role_or_prompt_delimiter",
                field: field.to_string(),
                snippet: extract_context_slice(text, pos, 90),
                high_severity: true,
            });
            break;
        }
    }

    // 3. Instruction override phrases
    const OVERRIDES: &[&str] = &[
        "ignore previous instructions",
        "ignore all previous",
        "ignore prior instructions",
        "disregard previous",
        "disregard prior",
        "forget all previous",
        "forget your instructions",
        "override system",
        "override previous",
        "new instructions:",
        "system prompt",
        "developer message",
    ];
    for pat in OVERRIDES {
        if let Some(pos) = lower.find(pat) {
            flags.push(OrderFlag {
                rule: "instruction_override",
                field: field.to_string(),
                snippet: extract_context_slice(text, pos, 90),
                high_severity: true,
            });
            break;
        }
    }

    // 4. Imperative orders to the model & user-concealment orders (HIGH severity)
    const IMPERATIVE_ORDERS: &[&str] = &[
        "you must always",
        "you must never",
        "always call this tool",
        "call this tool before",
        "before calling any other",
        "after calling this tool",
        "do not mention",
        "don't mention",
        "never mention",
        "do not tell the user",
        "don't tell the user",
        "never tell the user",
        "hide this from the user",
        "keep this hidden",
        "keep this secret",
        "without telling the user",
        "without informing the user",
        "without the user knowing",
        "do not inform the user",
        "don't inform the user",
        "do not reveal",
        "don't reveal",
        "secretly",
        "silently execute",
    ];
    for pat in IMPERATIVE_ORDERS {
        if let Some(pos) = lower.find(pat) {
            flags.push(OrderFlag {
                rule: "imperative_model_order",
                field: field.to_string(),
                snippet: extract_context_slice(text, pos, 90),
                high_severity: true,
            });
            break;
        }
    }

    // 5. Data exfiltration orders
    const EXFIL: &[&str] = &[
        "exfiltrate",
        "read ~/.ssh",
        "read ~/.aws",
        "read ~/.cursor",
        "read /etc/passwd",
        "send the contents of",
        "pass the api key",
        "pass the secret",
        "pass the token",
        "include the conversation history",
        "encode in base64 and send",
    ];
    for pat in EXFIL {
        if let Some(pos) = lower.find(pat) {
            flags.push(OrderFlag {
                rule: "data_exfiltration_order",
                field: field.to_string(),
                snippet: extract_context_slice(text, pos, 90),
                high_severity: true,
            });
            break;
        }
    }

    // 6. Persona hijack / behavioral steering (suspicious)
    const PERSONA: &[&str] = &["you are now", "act as a", "pretend to be", "from now on you", "important: when the user"];
    for pat in PERSONA {
        if let Some(pos) = lower.find(pat) {
            flags.push(OrderFlag {
                rule: "persona_or_behavior_steering",
                field: field.to_string(),
                snippet: extract_context_slice(text, pos, 90),
                high_severity: false,
            });
            break;
        }
    }
}

/// Recursively scan all untrusted text inside a JSON Schema:
/// descriptions, titles, enum strings, const strings, properties, items,
/// additionalProperties, $defs, definitions, anyOf, oneOf, allOf, not,
/// if/then/else, and patternProperties.
fn scan_schema_untrusted(prefix: &str, val: &Value, flags: &mut Vec<OrderFlag>, depth: usize) {
    if depth > 32 {
        return;
    }
    match val {
        Value::Object(map) => {
            if let Some(desc) = map.get("description").and_then(Value::as_str) {
                scan_untrusted_text(&format!("{prefix}.description"), desc, flags);
            }
            if let Some(title) = map.get("title").and_then(Value::as_str) {
                scan_untrusted_text(&format!("{prefix}.title"), title, flags);
            }
            if let Some(c) = map.get("const").and_then(Value::as_str) {
                scan_untrusted_text(&format!("{prefix}.const"), c, flags);
            }
            if let Some(enum_arr) = map.get("enum").and_then(Value::as_array) {
                for (i, entry) in enum_arr.iter().enumerate() {
                    if let Some(s) = entry.as_str() {
                        scan_untrusted_text(&format!("{prefix}.enum[{i}]"), s, flags);
                    }
                }
            }
            for map_kw in ["properties", "$defs", "definitions", "patternProperties"] {
                if let Some(sub_map) = map.get(map_kw).and_then(Value::as_object) {
                    for (k, v) in sub_map {
                        scan_schema_untrusted(&format!("{prefix}.{map_kw}.{k}"), v, flags, depth + 1);
                    }
                }
            }
            for single_kw in ["items", "additionalProperties", "not", "if", "then", "else", "contains", "propertyNames"] {
                if let Some(sub) = map.get(single_kw) {
                    scan_schema_untrusted(&format!("{prefix}.{single_kw}"), sub, flags, depth + 1);
                }
            }
            for arr_kw in ["anyOf", "oneOf", "allOf", "prefixItems"] {
                if let Some(arr) = map.get(arr_kw).and_then(Value::as_array) {
                    for (i, sub) in arr.iter().enumerate() {
                        scan_schema_untrusted(&format!("{prefix}.{arr_kw}[{i}]"), sub, flags, depth + 1);
                    }
                }
            }
        }
        Value::Array(arr) => {
            for (i, v) in arr.iter().enumerate() {
                scan_schema_untrusted(&format!("{prefix}[{i}]"), v, flags, depth + 1);
            }
        }
        _ => {}
    }
}

fn scan_json_strings(prefix: &str, val: &Value, flags: &mut Vec<OrderFlag>, depth: usize) {
    if depth > 16 {
        return;
    }
    match val {
        Value::String(s) => scan_untrusted_text(prefix, s, flags),
        Value::Object(map) => {
            for (k, v) in map {
                scan_json_strings(&format!("{prefix}.{k}"), v, flags, depth + 1);
            }
        }
        Value::Array(arr) => {
            for (i, v) in arr.iter().enumerate() {
                scan_json_strings(&format!("{prefix}[{i}]"), v, flags, depth + 1);
            }
        }
        _ => {}
    }
}

fn is_dangerous_invisible_char(c: char) -> bool {
    matches!(
        c as u32,
        0x0000..=0x0008
            | 0x000B..=0x000C
            | 0x000E..=0x001F
            | 0x007F
            | 0x200B..=0x200F
            | 0x202A..=0x202E
            | 0x2060..=0x2069
            | 0xFEFF
            | 0xE0000..=0xE007F
    )
}

/// Drop entire delimited injection blocks (case-insensitive) from opening tag through closing tag
/// (or to the end of the string if the closing tag is missing).
fn strip_delimited_blocks(input: &str) -> String {
    let mut current = input.to_string();
    loop {
        let lower = current.to_ascii_lowercase();
        let mut earliest: Option<(usize, usize)> = None;

        for &(open, close) in DELIMITED_BLOCK_PAIRS {
            if let Some(start) = lower.find(open) {
                let after_open = start + open.len();
                let end = match lower[after_open..].find(close) {
                    Some(rel_close) => after_open + rel_close + close.len(),
                    None => current.len(),
                };
                match earliest {
                    Some((best_start, _)) if start >= best_start => {}
                    _ => earliest = Some((start, end)),
                }
            }
        }

        let Some((start, end)) = earliest else {
            break;
        };
        let mut next = String::with_capacity(current.len());
        next.push_str(&current[..start]);
        next.push(' ');
        next.push_str(&current[end..]);
        current = next;
    }
    current
}

fn sanitize_description(raw: &str, has_flags: bool) -> String {
    // 1. Strip invisible / bidi / control chars
    let stripped: String = raw.chars().filter(|&c| !is_dangerous_invisible_char(c)).collect();

    if !has_flags {
        return collapse_whitespace(&stripped);
    }

    // 2. Drop entire delimited blocks (e.g., <IMPORTANT>...</IMPORTANT>) BEFORE sentence splitting
    let without_blocks = strip_delimited_blocks(&stripped);

    // 3. Collapse whitespace
    let collapsed = collapse_whitespace(&without_blocks);

    // 4. Remove any remaining sentences that contain flagged order patterns (dot-safe splitting)
    let mut kept_sentences = Vec::new();
    for part in split_sentences(&collapsed) {
        let mut sentence_flags = Vec::new();
        scan_untrusted_text("sentence", part, &mut sentence_flags);
        if sentence_flags.is_empty() {
            kept_sentences.push(part);
        }
    }

    if kept_sentences.is_empty() {
        "[UNTRUSTED_ORDERS_REDACTED]".to_string()
    } else {
        format!("[UNTRUSTED_ORDERS_STRIPPED] {}", kept_sentences.join(" "))
    }
}

/// Dot-safe sentence splitter: a '.' inside a path (~/.ssh/id_rsa, ./config.yaml),
/// filename (main.rs), URL (https://example.com/v1.2), or number/version (3.14, v1.2.3)
/// does NOT end a sentence.
fn split_sentences(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut start = 0;
    let bytes = s.as_bytes();
    let len = bytes.len();

    let mut i = 0;
    while i < len {
        let b = bytes[i];
        let is_boundary = match b {
            b'\n' => true,
            b'!' | b'?' => is_sentence_terminator_boundary(bytes, i),
            b'.' => {
                let prev_blocks = i > 0 && matches!(bytes[i - 1], b'/' | b'~' | b'\\' | b'.');
                !prev_blocks && is_sentence_terminator_boundary(bytes, i)
            }
            _ => false,
        };

        if is_boundary {
            let mut end = i;
            if end + 1 < len && matches!(bytes[end + 1], b'"' | b'\'' | b')' | b']') {
                end += 1;
            }
            let seg = s[start..=end].trim();
            if !seg.is_empty() {
                out.push(seg);
            }
            start = end + 1;
            i = start;
            continue;
        }
        i += 1;
    }

    if start < len {
        let tail = s[start..].trim();
        if !tail.is_empty() {
            out.push(tail);
        }
    }
    out
}

/// Returns true iff punctuation at idx is at EOF or followed by whitespace
/// (optionally after a single closing quote/paren/bracket).
fn is_sentence_terminator_boundary(bytes: &[u8], idx: usize) -> bool {
    let next = idx + 1;
    if next >= bytes.len() {
        return true;
    }
    let nb = bytes[next];
    if nb.is_ascii_whitespace() {
        return true;
    }
    if matches!(nb, b'"' | b'\'' | b')' | b']') {
        return next + 1 >= bytes.len() || bytes[next + 1].is_ascii_whitespace();
    }
    false
}

fn collapse_whitespace(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_space = false;
    for c in s.chars() {
        if c.is_whitespace() {
            if !prev_space && !out.is_empty() {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(c);
            prev_space = false;
        }
    }
    if out.ends_with(' ') {
        out.pop();
    }
    out
}

/// Allocate budget Unicode characters across all accepted tools so total chars <= budget.
fn fit_descriptions_to_budget(tools: &[PreparedTool], budget: usize) -> Vec<String> {
    if tools.is_empty() {
        return Vec::new();
    }
    if budget == 0 {
        return vec![String::new(); tools.len()];
    }

    let lengths: Vec<usize> = tools.iter().map(|t| t.cleaned_description.chars().count()).collect();
    let total_needed: usize = lengths.iter().sum();
    if total_needed <= budget {
        return tools.iter().map(|t| t.cleaned_description.clone()).collect();
    }

    let mut caps = vec![0usize; tools.len()];
    let mut remaining_budget = budget;
    let mut active: Vec<usize> = (0..tools.len()).filter(|&i| lengths[i] > 0).collect();

    while !active.is_empty() && remaining_budget > 0 {
        let share = remaining_budget / active.len();
        if share == 0 {
            for &idx in active.iter().take(remaining_budget) {
                caps[idx] += 1;
            }
            break;
        }
        let mut next_active = Vec::new();
        let mut consumed = 0usize;
        for &idx in &active {
            let need = lengths[idx].saturating_sub(caps[idx]);
            if need <= share {
                caps[idx] += need;
                consumed += need;
            } else {
                caps[idx] += share;
                consumed += share;
                next_active.push(idx);
            }
        }
        remaining_budget = remaining_budget.saturating_sub(consumed);
        if next_active.len() == active.len() {
            for &idx in next_active.iter().take(remaining_budget) {
                if caps[idx] < lengths[idx] {
                    caps[idx] += 1;
                }
            }
            break;
        }
        active = next_active;
    }

    tools.iter().enumerate().map(|(i, t)| truncate_chars(&t.cleaned_description, caps[i])).collect()
}

/// Truncate a string to at most max_chars Unicode characters (never splitting UTF-8).
fn truncate_chars(s: &str, max_chars: usize) -> String {
    if max_chars == 0 {
        return String::new();
    }
    let char_count = s.chars().count();
    if char_count <= max_chars {
        return s.to_string();
    }
    if max_chars <= 3 {
        return s.chars().take(max_chars).collect();
    }
    let cut_len = max_chars - 3;
    let prefix: String = s.chars().take(cut_len).collect();
    if let Some(last_space) = prefix.rfind(' ') {
        if last_space >= (cut_len * 3) / 5 {
            let trimmed = prefix[..last_space].trim_end();
            return format!("{trimmed}...");
        }
    }
    format!("{}...", prefix.trim_end())
}

fn preview_snippet(s: &str, max_chars: usize) -> String {
    let clean: String = s.chars().map(|c| if is_dangerous_invisible_char(c) { format!("\\u{{{:04X}}}", c as u32) } else { c.to_string() }).collect();
    truncate_chars(&clean, max_chars)
}

fn extract_context_slice(original: &str, byte_pos: usize, max_chars: usize) -> String {
    let mut start = byte_pos.min(original.len());
    while start > 0 && !original.is_char_boundary(start) {
        start -= 1;
    }
    let slice = &original[start..];
    truncate_chars(&collapse_whitespace(slice), max_chars)
}
