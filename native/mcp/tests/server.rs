use serde_json::{json, Value};

// ============================================================================
// BIDIRECTIONAL ROUND-TRIP 1: CLIENT request -> SERVER serve_read
// ============================================================================

#[test]
fn roundtrip_client_request_to_server_serve_read_all_methods() {
    // 1. tools/list
    let req1 = mcp::run(&json!({
        "op": "request",
        "method": "tools/list",
        "id": 1,
        "client_info": { "name": "Meridian", "version": "4.0.5" }
    }));
    assert_eq!(req1["ok"], true);
    let srv1 = mcp::run(&json!({
        "op": "serve_read",
        "method": req1["http_method"],
        "headers": req1["headers"],
        "body": req1["body_json"]
    }));
    assert_eq!(srv1["valid"], true);
    assert_eq!(srv1["kind"], "request");
    assert_eq!(srv1["request"]["id"], 1);
    assert_eq!(srv1["request"]["method"], "tools/list");
    assert_eq!(srv1["request"]["protocol_version"], "2026-07-28");
    assert_eq!(srv1["request"]["accepts_json"], true);
    assert_eq!(srv1["request"]["accepts_sse"], true);

    // 2. tools/call with ASCII + UTF-8/whitespace x-mcp-header Base64 sentinel encoding!
    let tool = json!({
        "name": "query_notes",
        "inputSchema": {
            "type": "object",
            "properties": {
                "region": { "type": "string", "x-mcp-header": "Region" },
                "label": { "type": "string", "x-mcp-header": "Label" },
                "limit": { "type": "integer", "x-mcp-header": "Limit" }
            },
            "required": ["region", "label", "limit"]
        }
    });
    let req2 = mcp::run(&json!({
        "op": "request",
        "method": "tools/call",
        "id": "call-42",
        "tool": tool,
        "params": {
            "name": "query_notes",
            "arguments": {
                "region": "eu-central",
                "label": " Zagreb čćžšđ ",
                "limit": 25
            }
        }
    }));
    assert_eq!(req2["ok"], true);
    assert!(req2["headers"]["Mcp-Param-Label"].as_str().unwrap().starts_with("=?base64?"));

    let srv2 = mcp::run(&json!({
        "op": "serve_read",
        "method": req2["http_method"],
        "headers": req2["headers"],
        "body": req2["body_json"],
        "tool": tool
    }));
    assert_eq!(srv2["valid"], true, "got: {srv2}");
    assert_eq!(srv2["request"]["mcp_name"], "query_notes");
    assert_eq!(srv2["request"]["custom_headers"]["Region"], "eu-central");
    assert_eq!(srv2["request"]["custom_headers"]["Label"], " Zagreb čćžšđ ");
    assert_eq!(srv2["request"]["custom_headers"]["Limit"], "25");

    // 3. resources/read with non-ASCII URI (Base64 sentinel in Mcp-Name)
    let req3 = mcp::run(&json!({
        "op": "request",
        "method": "resources/read",
        "id": 3,
        "params": { "uri": "file:///docs/bilješke.md" }
    }));
    let srv3 = mcp::run(&json!({
        "op": "serve_read",
        "method": req3["http_method"],
        "headers": req3["headers"],
        "body": req3["body_json"]
    }));
    assert_eq!(srv3["valid"], true, "got: {srv3}");
    assert_eq!(srv3["request"]["mcp_name"], "file:///docs/bilješke.md");

    // 4. prompts/get
    let req4 = mcp::run(&json!({
        "op": "request",
        "method": "prompts/get",
        "id": 4,
        "params": { "name": "code_review" }
    }));
    let srv4 = mcp::run(&json!({
        "op": "serve_read",
        "method": req4["http_method"],
        "headers": req4["headers"],
        "body": req4["body_json"]
    }));
    assert_eq!(srv4["valid"], true);
    assert_eq!(srv4["request"]["mcp_name"], "code_review");

    // 5. JSON-RPC notification (no id)
    let req5 = mcp::run(&json!({
        "op": "request",
        "method": "notifications/initialized"
    }));
    let srv5 = mcp::run(&json!({
        "op": "serve_read",
        "method": req5["http_method"],
        "headers": req5["headers"],
        "body": req5["body_json"]
    }));
    assert_eq!(srv5["valid"], true);
    assert_eq!(srv5["kind"], "notification");
    assert_eq!(srv5["request"]["id"], Value::Null);
}

// ============================================================================
// BIDIRECTIONAL ROUND-TRIP 2: SERVER serve_write -> CLIENT read
// ============================================================================

#[test]
fn roundtrip_server_serve_write_to_client_read_all_modes() {
    // 1. Plain JSON complete result
    let w1 = mcp::run(&json!({
        "op": "serve_write",
        "id": 10,
        "result": {
            "content": [{ "type": "text", "text": "hello from server" }],
            "isError": false
        }
    }));
    assert_eq!(w1["ok"], true);
    assert_eq!(w1["status"], 200);
    let r1 = mcp::run(&json!({
        "op": "read",
        "status": w1["status"],
        "headers": w1["headers"],
        "body": w1["body"],
        "expected_id": 10
    }));
    assert_eq!(r1["kind"], "result");
    assert_eq!(r1["result_type"], "complete");
    assert_eq!(r1["result"]["content"][0]["text"], "hello from server");

    // 2. Plain JSON input_required (MRTR InputRequiredResult)
    let w2 = mcp::run(&json!({
        "op": "serve_write",
        "id": 11,
        "input_required": {
            "inputRequests": {
                "confirm_delete": {
                    "method": "elicitation/create",
                    "params": { "mode": "form", "message": "Confirm?" }
                }
            },
            "requestState": "state-tok-1"
        }
    }));
    assert_eq!(w2["ok"], true);
    let r2 = mcp::run(&json!({
        "op": "read",
        "status": w2["status"],
        "headers": w2["headers"],
        "body": w2["body"],
        "expected_id": 11
    }));
    assert_eq!(r2["kind"], "input_required");
    assert_eq!(r2["request_state"], "state-tok-1");
    assert_eq!(r2["input_requests"]["confirm_delete"]["method"], "elicitation/create");

    // 3. Plain JSON error (-32601 -> 404 Not Found, and -32602 -> 200 OK)
    let w3a = mcp::run(&json!({
        "op": "serve_write",
        "id": 12,
        "error": { "code": -32601, "message": "Method not found" }
    }));
    assert_eq!(w3a["status"], 404);
    let r3a = mcp::run(&json!({
        "op": "read",
        "status": w3a["status"],
        "headers": w3a["headers"],
        "body": w3a["body"]
    }));
    assert_eq!(r3a["kind"], "error");
    assert_eq!(r3a["code"], "method_not_found");
    assert_eq!(r3a["rpc_code"], -32601);

    let w3b = mcp::run(&json!({
        "op": "serve_write",
        "id": 13,
        "error": { "code": -32602, "message": "Invalid params" }
    }));
    assert_eq!(w3b["status"], 200);
    let r3b = mcp::run(&json!({
        "op": "read",
        "status": w3b["status"],
        "headers": w3b["headers"],
        "body": w3b["body"],
        "expected_id": 13
    }));
    assert_eq!(r3b["kind"], "error");
    assert_eq!(r3b["code"], -32602);

    // 4. 202 Accepted notification ack
    let w4 = mcp::run(&json!({
        "op": "serve_write",
        "kind": "accepted"
    }));
    assert_eq!(w4["status"], 202);
    assert_eq!(w4["body"], "");
    let r4 = mcp::run(&json!({
        "op": "read",
        "status": w4["status"],
        "headers": w4["headers"],
        "body": w4["body"]
    }));
    assert_eq!(r4["kind"], "result");
    assert_eq!(r4["accepted"], true);

    // 5. SSE stream with notifications + terminal result
    let w5 = mcp::run(&json!({
        "op": "serve_write",
        "mode": "sse",
        "id": 14,
        "notifications": [
            { "method": "notifications/progress", "params": { "progress": 1, "total": 2 } },
            { "method": "notifications/progress", "params": { "progress": 2, "total": 2 } }
        ],
        "result": { "content": [{ "type": "text", "text": "streamed ok" }] }
    }));
    assert_eq!(w5["status"], 200);
    assert_eq!(w5["headers"]["Content-Type"], "text/event-stream");
    assert_eq!(w5["headers"]["X-Accel-Buffering"], "no");
    let r5 = mcp::run(&json!({
        "op": "read",
        "status": w5["status"],
        "headers": w5["headers"],
        "body": w5["body"],
        "expected_id": 14
    }));
    assert_eq!(r5["kind"], "result");
    assert_eq!(r5["notifications"].as_array().unwrap().len(), 2);
    assert_eq!(r5["result"]["content"][0]["text"], "streamed ok");

    // 6. SSE stream with input_required
    let w6 = mcp::run(&json!({
        "op": "serve_write",
        "mode": "sse",
        "id": 15,
        "notifications": [{ "method": "notifications/message", "params": { "data": "need auth" } }],
        "input_required": {
            "inputRequests": { "tok": { "method": "elicitation/create", "params": {} } }
        }
    }));
    let r6 = mcp::run(&json!({
        "op": "read",
        "status": w6["status"],
        "headers": w6["headers"],
        "body": w6["body"],
        "expected_id": 15
    }));
    assert_eq!(r6["kind"], "input_required");
    assert_eq!(r6["notifications"].as_array().unwrap().len(), 1);

    // 7. SSE stream with terminal error
    let w7 = mcp::run(&json!({
        "op": "serve_write",
        "mode": "sse",
        "id": 16,
        "error": { "code": -32603, "message": "boom" }
    }));
    let r7 = mcp::run(&json!({
        "op": "read",
        "status": w7["status"],
        "headers": w7["headers"],
        "body": w7["body"],
        "expected_id": 16
    }));
    assert_eq!(r7["kind"], "error");
    assert_eq!(r7["code"], -32603);
}

// ============================================================================
// SERVER VALIDATION RULES & TAMPERING CHECKS (+ FEEDING ERRORS TO CLIENT read)
// ============================================================================

#[test]
fn serve_read_origin_security_and_dns_rebinding_checks() {
    let base_req = mcp::run(&json!({
        "op": "request",
        "method": "tools/list",
        "id": 1
    }));

    for good in ["http://localhost", "http://localhost:3000", "http://127.0.0.1:8080", "http://[::1]:9000"] {
        let mut hdrs = base_req["headers"].as_object().unwrap().clone();
        hdrs.insert("Origin".to_string(), json!(good));
        let srv = mcp::run(&json!({
            "op": "serve_read",
            "method": "POST",
            "headers": Value::Object(hdrs),
            "body": base_req["body_json"]
        }));
        assert_eq!(srv["valid"], true, "expected origin '{good}' allowed: {srv}");
    }

    for bad in [
        "http://localhost.evil.com",
        "http://127.0.0.1.attacker.test",
        "https://attacker.example",
        "null",
        "file:///etc/passwd",
        "http://localhost/extra-path",
        "http://user@localhost",
        "javascript:alert(1)",
        "",
    ] {
        let mut hdrs = base_req["headers"].as_object().unwrap().clone();
        hdrs.insert("origin".to_string(), json!(bad));
        let srv = mcp::run(&json!({
            "op": "serve_read",
            "method": "POST",
            "headers": Value::Object(hdrs),
            "body": base_req["body_json"]
        }));
        assert_eq!(srv["valid"], false, "origin '{bad}' MUST be rejected");
        assert_eq!(srv["response"]["status"], 403);

        let client = mcp::run(&json!({
            "op": "read",
            "status": srv["response"]["status"],
            "headers": srv["response"]["headers"],
            "body": srv["response"]["body"]
        }));
        assert_eq!(client["kind"], "error");
        assert_eq!(client["code"], "http_forbidden");
    }
}

#[test]
fn serve_read_rejects_mismatched_headers_and_wrong_version_and_feeds_client_read() {
    let base_req = mcp::run(&json!({
        "op": "request",
        "method": "tools/call",
        "id": 9,
        "params": { "name": "get_weather", "arguments": { "location": "Zagreb" } }
    }));

    // 1. MCP-Protocol-Version mismatch vs _meta -> 400 / -32020 HeaderMismatch
    let mut h1 = base_req["headers"].as_object().unwrap().clone();
    h1.insert("MCP-Protocol-Version".to_string(), json!("2025-11-25"));
    let s1 = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": Value::Object(h1),
        "body": base_req["body_json"]
    }));
    assert_eq!(s1["valid"], false);
    assert_eq!(s1["response"]["status"], 400);
    assert_eq!(s1["response"]["body_json"]["error"]["code"], -32020);
    let c1 = mcp::run(&json!({
        "op": "read",
        "status": s1["response"]["status"],
        "headers": s1["response"]["headers"],
        "body": s1["response"]["body"]
    }));
    assert_eq!(c1["kind"], "error");
    assert_eq!(c1["code"], "HeaderMismatch");

    // 2. Unsupported protocol version -> 400 / -32022
    let old_req = mcp::run(&json!({
        "op": "request",
        "method": "tools/list",
        "id": 10,
        "protocol_version": "2024-11-05"
    }));
    let s2 = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": old_req["headers"],
        "body": old_req["body_json"]
    }));
    assert_eq!(s2["valid"], false);
    assert_eq!(s2["response"]["status"], 400);
    assert_eq!(s2["response"]["body_json"]["error"]["code"], -32022);
    let c2 = mcp::run(&json!({
        "op": "read",
        "status": s2["response"]["status"],
        "headers": s2["response"]["headers"],
        "body": s2["response"]["body"]
    }));
    assert_eq!(c2["kind"], "error");
    assert_eq!(c2["code"], "UnsupportedProtocolVersion");

    // 3. Mcp-Method mismatch -> 400 / -32020
    let mut h3 = base_req["headers"].as_object().unwrap().clone();
    h3.insert("Mcp-Method".to_string(), json!("tools/list"));
    let s3 = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": Value::Object(h3),
        "body": base_req["body_json"]
    }));
    assert_eq!(s3["valid"], false);
    assert_eq!(s3["response"]["status"], 400);
    assert_eq!(s3["response"]["body_json"]["error"]["code"], -32020);

    // 4. Mcp-Name mismatch -> 400 / -32020
    let mut h4 = base_req["headers"].as_object().unwrap().clone();
    h4.insert("Mcp-Name".to_string(), json!("delete_everything"));
    let s4 = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": Value::Object(h4),
        "body": base_req["body_json"]
    }));
    assert_eq!(s4["valid"], false);
    assert_eq!(s4["response"]["status"], 400);
    assert_eq!(s4["response"]["body_json"]["error"]["code"], -32020);
}

#[test]
fn serve_read_http_status_and_size_limits() {
    let base_req = mcp::run(&json!({
        "op": "request",
        "method": "tools/list",
        "id": 1
    }));

    // 405 Method Not Allowed on GET with Allow: POST
    let s_get = mcp::run(&json!({
        "op": "serve_read",
        "method": "GET",
        "headers": base_req["headers"],
        "body": ""
    }));
    assert_eq!(s_get["valid"], false);
    assert_eq!(s_get["response"]["status"], 405);
    assert_eq!(s_get["response"]["headers"]["Allow"], "POST");

    // 415 Unsupported Media Type
    let mut h_ct = base_req["headers"].as_object().unwrap().clone();
    h_ct.insert("Content-Type".to_string(), json!("text/plain"));
    let s_ct = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": Value::Object(h_ct),
        "body": base_req["body_json"]
    }));
    assert_eq!(s_ct["response"]["status"], 415);

    // 406 Not Acceptable
    let mut h_acc = base_req["headers"].as_object().unwrap().clone();
    h_acc.insert("Accept".to_string(), json!("application/xml"));
    let s_acc = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": Value::Object(h_acc),
        "body": base_req["body_json"]
    }));
    assert_eq!(s_acc["response"]["status"], 406);

    // 413 Payload Too Large
    let s_big = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": base_req["headers"],
        "body": "x".repeat(512),
        "max_body_bytes": 128
    }));
    assert_eq!(s_big["response"]["status"], 413);

    // 431 Request Header Fields Too Large
    let mut many_hdrs = serde_json::Map::new();
    for i in 0..10 {
        many_hdrs.insert(format!("X-H-{i}"), json!("v"));
    }
    let s_many = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": Value::Object(many_hdrs),
        "body": "{}",
        "max_headers": 5
    }));
    assert_eq!(s_many["response"]["status"], 431);

    let s_hdr_bytes = mcp::run(&json!({
        "op": "serve_read",
        "method": "POST",
        "headers": { "X-Huge": "a".repeat(256) },
        "body": "{}",
        "max_header_bytes": 64
    }));
    assert_eq!(s_hdr_bytes["response"]["status"], 431);
}

#[test]
fn serve_damaged_inputs_no_panic() {
    let cases = [
        json!({ "op": "serve_read" }),
        json!({ "op": "serve_read", "method": 123, "headers": [], "body": 456 }),
        json!({ "op": "serve_read", "method": "POST", "headers": { "Content-Type": "application/json" }, "body": "{broken" }),
        json!({ "op": "serve_read", "method": "POST", "headers": { "Content-Type": "application/json" }, "body": r#"{"jsonrpc":"2.0","id":null,"method":"x"}"# }),
        json!({ "op": "serve_read", "method": "POST", "headers": { "Content-Type": "application/json", "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list", "Mcp-Param-Bad": "=?base64?!!!notb64?=" }, "body": r#"{"jsonrpc":"2.0","id":1,"method":"tools/list"}"# }),
        json!({ "op": "serve_write" }),
        json!({ "op": "serve_write", "id": 1, "result": {}, "error": { "code": -1, "message": "both" } }),
        json!({ "op": "serve_write", "id": null, "result": {} }),
        json!({ "op": "serve_write", "id": 1, "result": {}, "headers": { "Bad\r\nName": "v" } }),
        json!({ "op": "serve_write", "id": 1, "mode": "sse", "notifications": [{ "id": 1, "method": "x" }], "result": {} }),
        json!({ "op": "serve_write", "id": 1, "input_required": { "inputRequests": {} } }),
        json!({ "op": "serve_write", "id": 1, "result": {}, "status": 999 }),
    ];

    for (idx, c) in cases.iter().enumerate() {
        let res = std::panic::catch_unwind(|| mcp::run(c));
        assert!(res.is_ok(), "PANIC on server damaged input #{idx}");
        let v = res.unwrap();
        assert!(v.is_object() && v.get("ok").and_then(Value::as_bool).is_some());
    }
}
