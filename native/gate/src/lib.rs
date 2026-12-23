#![deny(unsafe_code)]
//! The online gate: who may use Meridian's tools from outside, and the protocol they are used with.
//!
//! The owner switches a tunnel on; any agent that speaks MCP (Claude, ChatGPT, an editor) can then ask to come in. It signs in the
//! standard way (OAuth 2.1 with a code, PKCE and dynamic registration), but there is no password to steal: the sign-in page shows
//! a number, the same number stands in a question on the phone, and only the owner's yes there lets the agent in.
//!
//! No network, no files, no clock, no randomness in here: Core moves the bytes and gives the time and random bytes, so every
//! step can be tried in a test. The state is one JSON value that Core holds in memory while the tunnel is on. When it goes off the
//! state is dropped, and with it every access. Tokens are kept only as SHA-256.
//!
//! ops (each: one JSON in, one out, with the new state):
//!   http    { state, now, random, req: { method, target, headers, body } }
//!             -> { state, do: "respond", status, headers, body, ask? }      ask: a question for the owner { id, name, host, number }
//!              | { state, do: "list", token }                               Core gets the tools and calls reply
//!              | { state, do: "call", token, tool, args, client, grant }    Core runs the tool and calls reply
//!   reply   { token, tools: [..] | content: [..], failed | error: "why" }   -> { do: "respond", .. }
//!   consent { state, now, id, allow }                                       the owner's answer
//!   status  { state, now }                                                  who is in, who waits (for the page)
//!   revoke  { state, grant }                                                one agent out

mod oauth;
mod page;
mod rpc;

use serde_json::{json, Map, Value};

/// How long things live, in seconds.
pub const ASK_S: i64 = 300;
pub const CODE_S: i64 = 60;
pub const ACCESS_S: i64 = 3600;
/// Agents that may register, wait and be in at a time.
pub const CLIENTS: usize = 20;
pub const WAITING: usize = 3;
pub const GRANTS: usize = 8;
/// After this many noes the gate asks the owner nothing more until the tunnel is switched on anew.
pub const NOES: u64 = 5;
/// Tool calls one agent may make in a minute.
pub const PER_MINUTE: u64 = 60;
pub const BODY_MAX: usize = 1 << 20;

pub(crate) struct Req<'a> {
    pub method: &'a str,
    pub path: String,
    pub query: String,
    pub headers: Map<String, Value>,
    pub body: &'a str,
}
impl Req<'_> {
    pub fn header(&self, name: &str) -> &str {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).and_then(|(_, v)| v.as_str()).unwrap_or("")
    }
}

pub(crate) fn respond(status: u16, headers: &[(&str, &str)], body: String) -> Value {
    let mut h = Map::new();
    for (k, v) in headers {
        h.insert((*k).into(), json!(v));
    }
    h.entry("Cache-Control").or_insert(json!("no-store"));
    h.entry("X-Content-Type-Options").or_insert(json!("nosniff"));
    h.entry("Referrer-Policy").or_insert(json!("no-referrer"));
    json!({"do": "respond", "status": status, "headers": h, "body": body})
}
pub(crate) fn respond_json(status: u16, v: &Value) -> Value {
    respond(status, &[("Content-Type", "application/json")], v.to_string())
}

pub(crate) fn text<'a>(v: &'a Value, k: &str) -> &'a str {
    v.get(k).and_then(Value::as_str).unwrap_or("")
}
pub(crate) fn num(v: &Value, k: &str) -> i64 {
    v.get(k).and_then(Value::as_i64).unwrap_or(0)
}
/// A part of the state that is a map; made when missing.
pub(crate) fn part<'a>(state: &'a mut Value, k: &str) -> &'a mut Map<String, Value> {
    if !state.is_object() {
        *state = json!({});
    }
    let slot = &mut state[k];
    if !slot.is_object() {
        *slot = json!({});
    }
    match slot {
        Value::Object(m) => m,
        _ => unreachable!("made an object just above"),
    }
}

/// Two secrets compared in the same time whatever they hold.
pub(crate) fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

/// Secrets made from Core's random bytes (at least 32, new for every request): one bytestring, a different use each.
pub(crate) fn secret(random: &str, what: &str) -> String {
    sha::sha256_hex(format!("{what}\u{0}{random}").as_bytes())
}

/// Runs out what is old. Called on every request.
fn tidy(state: &mut Value, now: i64) {
    part(state, "waiting").retain(|_, w| now - num(w, "at") < ASK_S);
    part(state, "codes").retain(|_, c| now - num(c, "at") < CODE_S);
}

pub fn answer(a: &Value) -> Result<Value, String> {
    let now = num(a, "now");
    let mut state = a.get("state").cloned().unwrap_or(json!({}));
    let out = match text(a, "op") {
        "http" => {
            let base = text(&state, "base").to_string();
            if !base.starts_with("https://") || base.ends_with('/') {
                return Err("the state has no address (base: https://..)".into());
            }
            let random = text(a, "random");
            if random.len() < 32 {
                return Err("random bytes are missing".into());
            }
            let r = a.get("req").ok_or("req is missing")?;
            let target = text(r, "target");
            let (path, query) = target.split_once('?').unwrap_or((target, ""));
            let req = Req {
                method: text(r, "method"),
                path: path.to_string(),
                query: query.to_string(),
                headers: r.get("headers").and_then(Value::as_object).cloned().unwrap_or_default(),
                body: text(r, "body"),
            };
            tidy(&mut state, now);
            http(&mut state, &req, now, random, &base)
        }
        "reply" => return rpc::reply(a),
        "consent" => {
            tidy(&mut state, now);
            oauth::consent(&mut state, text(a, "id"), a.get("allow").and_then(Value::as_bool).unwrap_or(false))
        }
        "status" => {
            tidy(&mut state, now);
            status(&mut state)
        }
        "revoke" => {
            let was = part(&mut state, "grants").remove(text(a, "grant")).is_some();
            json!({"ok": was})
        }
        other => return Err(format!("the gate has no {other}")),
    };
    let mut out = out;
    out["state"] = state;
    Ok(out)
}

fn http(state: &mut Value, req: &Req, now: i64, random: &str, base: &str) -> Value {
    /* only the tunnel's own name: a page that points another name at this port gets nothing (DNS rebinding) */
    let host = base.trim_start_matches("https://");
    if !req.header("host").eq_ignore_ascii_case(host) {
        return respond(421, &[("Content-Type", "text/plain")], "This address is not served here.".into());
    }
    if req.body.len() > BODY_MAX {
        return respond(413, &[("Content-Type", "text/plain")], "Too long.".into());
    }
    let resource_meta = format!("{base}/.well-known/oauth-protected-resource/mcp");
    match (req.method, req.path.as_str()) {
        ("GET", "/.well-known/oauth-protected-resource" | "/.well-known/oauth-protected-resource/mcp") => respond_json(
            200,
            &json!({"resource": format!("{base}/mcp"), "authorization_servers": [base], "scopes_supported": ["tools"],
                    "bearer_methods_supported": ["header"], "resource_name": "Meridian"}),
        ),
        ("GET", "/.well-known/oauth-authorization-server" | "/.well-known/oauth-authorization-server/mcp") => respond_json(
            200,
            &json!({"issuer": base, "authorization_endpoint": format!("{base}/authorize"), "token_endpoint": format!("{base}/token"),
                    "registration_endpoint": format!("{base}/register"), "response_types_supported": ["code"],
                    "grant_types_supported": ["authorization_code", "refresh_token"], "code_challenge_methods_supported": ["S256"],
                    "token_endpoint_auth_methods_supported": ["none"], "scopes_supported": ["tools"],
                    "authorization_response_iss_parameter_supported": true}),
        ),
        ("POST", "/register") => oauth::register(state, req, now, random),
        ("GET", "/authorize") => oauth::authorize(state, req, now, random, base),
        ("GET", "/authorize/wait") => oauth::wait(state, req, now, random, base),
        ("POST", "/token") => oauth::token(state, req, now, random, base),
        (_, "/mcp") => match oauth::bearer(state, req, now) {
            Ok(grant) => rpc::request(state, req, now, &grant, base),
            Err(why) => {
                let head = format!("Bearer resource_metadata=\"{resource_meta}\", scope=\"tools\"{why}");
                respond(401, &[("WWW-Authenticate", &head), ("Content-Type", "application/json")], json!({"error": "unauthorized"}).to_string())
            }
        },
        ("GET", "/") => respond(200, &[("Content-Type", "text/html; charset=utf-8"), page::POLICY, page::FRAME], page::front(base)),
        _ => respond(404, &[("Content-Type", "text/plain")], "Nothing here.".into()),
    }
}

fn status(state: &mut Value) -> Value {
    let noes = state.get("noes").and_then(Value::as_u64).unwrap_or(0);
    let agents: Vec<Value> = part(state, "grants")
        .iter()
        .map(|(id, g)| json!({"grant": id, "name": text(g, "name"), "host": text(g, "host"), "since": num(g, "at"), "last": num(g, "last"), "calls": num(g, "calls")}))
        .collect();
    let waiting: Vec<Value> = part(state, "waiting")
        .iter()
        .filter(|(_, w)| w.get("allowed").is_none())
        .map(|(id, w)| json!({"id": id, "name": text(w, "name"), "host": text(w, "host"), "number": num(w, "number"), "at": num(w, "at")}))
        .collect();
    json!({"ok": true, "agents": agents, "waiting": waiting, "shut": noes >= NOES})
}
