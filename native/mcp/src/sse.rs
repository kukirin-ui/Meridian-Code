//! Strict WHATWG Server-Sent Events (SSE) parser for MCP Streamable HTTP.
//!
//! Spec references:
//! - Streamable HTTP > Receiving Messages (2026-07-28)
//! - WHATWG HTML Standard §9.2 Server-sent events
//!
//! Cut or broken streams are explicitly named and NEVER guessed:
//! - An unterminated event buffer at EOF (no trailing blank line) returns `SseParseError::TruncatedEvent`.
//! - NUL bytes in event lines return `SseParseError::MalformedLine`.
//! - Comment lines starting with `:` (keep-alives) are ignored per spec.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SseEvent {
    pub event_type: String,
    pub data: String,
    pub id: Option<String>,
    pub retry_ms: Option<u64>,
    pub start_line: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SseParseOutput {
    pub events: Vec<SseEvent>,
    pub comment_count: usize,
    pub last_event_id: Option<String>,
    pub retry_ms: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SseParseError {
    /// Non-empty event fields remained at EOF without a blank-line terminator.
    TruncatedEvent { start_line: usize, buffered_data_preview: String },
    /// A line contained an illegal NUL byte.
    MalformedLine { line: usize, reason: String },
}

/// Parse an SSE response body strictly.
pub fn parse_sse(raw: &str) -> Result<SseParseOutput, SseParseError> {
    // Strip optional leading UTF-8 BOM (WHATWG SSE spec).
    let input = raw.strip_prefix('\u{FEFF}').unwrap_or(raw);

    let mut events = Vec::new();
    let mut comment_count: usize = 0;
    let mut last_event_id: Option<String> = None;
    let mut retry_ms: Option<u64> = None;

    let mut cur_event: Option<String> = None;
    let mut cur_data: Vec<String> = Vec::new();
    let mut cur_id: Option<String> = None;
    let mut cur_retry: Option<u64> = None;
    let mut has_fields = false;
    let mut event_start_line: usize = 0;

    let lines = split_sse_lines(input);
    for (idx, (line, has_newline)) in lines.iter().enumerate() {
        let line_no = idx + 1;

        if line.contains('\0') {
            return Err(SseParseError::MalformedLine { line: line_no, reason: "SSE stream contains illegal NUL byte".to_string() });
        }

        if line.is_empty() {
            // Blank line dispatches the buffered event if any fields were collected.
            if has_fields {
                if !cur_data.is_empty() {
                    events.push(SseEvent {
                        event_type: cur_event.take().unwrap_or_else(|| "message".to_string()),
                        data: cur_data.join("\n"),
                        id: cur_id.take(),
                        retry_ms: cur_retry.take(),
                        start_line: event_start_line,
                    });
                } else {
                    cur_event = None;
                    cur_id = None;
                    cur_retry = None;
                }
                cur_data.clear();
                has_fields = false;
                event_start_line = 0;
            }
            continue;
        }

        // Comment line (keep-alive): MUST be ignored per Streamable HTTP > Receiving Messages.
        if line.starts_with(':') {
            comment_count += 1;
            continue;
        }

        if !has_fields {
            has_fields = true;
            event_start_line = line_no;
        }

        let (field, value) = match line.split_once(':') {
            Some((f, rest)) => {
                let v = rest.strip_prefix(' ').unwrap_or(rest);
                (f, v)
            }
            None => (*line, ""),
        };

        match field {
            "event" => {
                cur_event = Some(value.to_string());
            }
            "data" => {
                cur_data.push(value.to_string());
            }
            "id" => {
                if !value.contains('\0') {
                    last_event_id = Some(value.to_string());
                    cur_id = Some(value.to_string());
                }
            }
            "retry" => {
                if !value.is_empty() && value.bytes().all(|b| b.is_ascii_digit()) {
                    if let Ok(ms) = value.parse::<u64>() {
                        retry_ms = Some(ms);
                        cur_retry = Some(ms);
                    }
                }
            }
            _ => {
                // Unknown field names are ignored per WHATWG SSE §9.2.6,
                // unless the line was truncated without a newline AND has no colon.
                if !has_newline && !line.contains(':') {
                    let preview: String = line.chars().take(80).collect();
                    return Err(SseParseError::TruncatedEvent { start_line: event_start_line, buffered_data_preview: preview });
                }
            }
        }
    }

    // If any event fields remain buffered at EOF without a terminating blank line,
    // the stream was cut off mid-event. Name it explicitly; NEVER guess!
    if has_fields {
        let preview =
            if !cur_data.is_empty() { cur_data.join("\n").chars().take(80).collect() } else { cur_event.unwrap_or_else(|| "<non-data field>".to_string()) };
        return Err(SseParseError::TruncatedEvent { start_line: event_start_line, buffered_data_preview: preview });
    }

    Ok(SseParseOutput { events, comment_count, last_event_id, retry_ms })
}

/// Split SSE text into (line, ended_with_newline) supporting CRLF, LF, and CR.
fn split_sse_lines(input: &str) -> Vec<(&str, bool)> {
    let mut result = Vec::new();
    let bytes = input.as_bytes();
    let mut start = 0;
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'\r' => {
                result.push((&input[start..i], true));
                if i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
                    i += 2;
                } else {
                    i += 1;
                }
                start = i;
            }
            b'\n' => {
                result.push((&input[start..i], true));
                i += 1;
                start = i;
            }
            _ => {
                i += 1;
            }
        }
    }
    if start < bytes.len() {
        result.push((&input[start..], false));
    }
    result
}
