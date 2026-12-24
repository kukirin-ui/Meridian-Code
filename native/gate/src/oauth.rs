//! Sign-in: registration (RFC 7591), the code with PKCE S256 (RFC 7636), tokens that turn over (OAuth 2.1), and the owner's yes.

use crate::{num, page, part, respond, respond_json, same, secret, text, Req, ACCESS_S, CLIENTS, GRANTS, NOES, WAITING};
use serde_json::{json, Map, Value};

fn hex(c: u8) -> Option<u8> {
    (c as char).to_digit(16).map(|d| d as u8)
}
/// application/x-www-form-urlencoded; a name given twice is refused (None), as OAuth wants
pub fn form(s: &str) -> Option<Map<String, Value>> {
    let un = |t: &str| -> Option<String> {
        let b = t.as_bytes();
        let (mut o, mut i) = (Vec::with_capacity(b.len()), 0);
        while i < b.len() {
            match b[i] {
                b'+' => o.push(b' '),
                b'%' => {
                    o.push(hex(*b.get(i + 1)?)? * 16 + hex(*b.get(i + 2)?)?);
                    i += 2;
                }
                c => o.push(c),
            }
            i += 1;
        }
        String::from_utf8(o).ok()
    };
    let mut m = Map::new();
    for p in s.split('&').filter(|p| !p.is_empty()) {
        let (k, v) = p.split_once('=').unwrap_or((p, ""));
        if m.insert(un(k)?, json!(un(v)?)).is_some() {
            return None;
        }
    }
    Some(m)
}
pub fn percent(s: &str) -> String {
    s.bytes().fold(String::new(), |mut o, b| {
        if b.is_ascii_alphanumeric() || b"-._~".contains(&b) {
            o.push(b as char);
        } else {
            o.push_str(&format!("%{b:02X}"));
        }
        o
    })
}
fn base64url(bytes: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut o = String::new();
    for c in bytes.chunks(3) {
        let n = u32::from(c[0]) << 16 | u32::from(*c.get(1).unwrap_or(&0)) << 8 | u32::from(*c.get(2).unwrap_or(&0));
        for i in 0..=c.len() {
            o.push(A[(n >> (18 - 6 * i) & 63) as usize] as char);
        }
    }
    o
}

/// Where an answer may go: https with a plain host, or this computer itself (an editor's own port).
/// Gives the host as the owner sees it, and whether it is this computer.
fn redirect_host(u: &str) -> Option<(String, bool)> {
    if u.len() > 512 || u.contains('#') || u.contains('\\') || u.bytes().any(|b| b <= 32 || b >= 127) {
        return None;
    }
    let (rest, secure) = u.strip_prefix("https://").map(|r| (r, true)).or_else(|| u.strip_prefix("http://").map(|r| (r, false)))?;
    let place = rest.split(['/', '?']).next()?;
    if place.is_empty() || place.contains('@') {
        return None;
    }
    let host = if place.starts_with('[') { place.split(']').next()?.trim_start_matches('[') } else { place.split(':').next()? }.to_ascii_lowercase();
    let own = matches!(host.as_str(), "localhost" | "127.0.0.1" | "::1");
    if host.is_empty() || (!own && (!secure || !host.contains('.'))) {
        return None;
    }
    Some((if own { "an app on this device".into() } else { host }, own))
}
/// The registered address; for an app on this device any port counts (RFC 8252, 7.3).
fn redirect_known(list: &[Value], u: &str) -> bool {
    let bare = |u: &str| -> String {
        let (scheme, rest) = u.split_once("://").unwrap_or(("", u));
        let cut = rest.find('/').unwrap_or(rest.len());
        let (place, path) = rest.split_at(cut);
        let host = if place.starts_with('[') { place.split_inclusive(']').next().unwrap_or(place) } else { place.split(':').next().unwrap_or(place) };
        format!("{scheme}://{host}{path}")
    };
    let own = redirect_host(u).is_some_and(|h| h.1);
    list.iter().filter_map(Value::as_str).any(|r| r == u || (own && bare(r) == bare(u)))
}

fn oauth_error(status: u16, code: &str, why: &str) -> Value {
    respond_json(status, &json!({"error": code, "error_description": why}))
}

pub fn register(state: &mut Value, req: &Req, now: i64, random: &str) -> Value {
    let Ok(b) = serde_json::from_str::<Value>(req.body) else {
        return oauth_error(400, "invalid_client_metadata", "the body is not JSON");
    };
    let list: Vec<Value> = b.get("redirect_uris").and_then(Value::as_array).cloned().unwrap_or_default();
    if list.is_empty() || list.len() > 5 || !list.iter().all(|u| u.as_str().is_some_and(|u| redirect_host(u).is_some())) {
        return oauth_error(400, "invalid_redirect_uri", "redirect_uris: one to five, https or this device");
    }
    if b.get("token_endpoint_auth_method").and_then(Value::as_str).is_some_and(|m| m != "none")
        && b.get("grant_types").is_some_and(|g| g.to_string().contains("client_credentials"))
    {
        return oauth_error(400, "invalid_client_metadata", "only sign-in with the owner's yes");
    }
    /* the name is what a stranger says of itself: short, letters and numbers only (a sign can turn the line around on the screen),
    and the owner sees the host beside it */
    let name: String = text(&b, "client_name").chars().filter(|c| c.is_alphanumeric() || " .-_()+".contains(*c)).take(40).collect();
    let name = if name.trim().is_empty() { "An agent".to_string() } else { name.trim().to_string() };
    let used: Vec<String> =
        ["grants", "waiting"].iter().flat_map(|k| part(state, k).values().map(|x| text(x, "client").to_string()).collect::<Vec<_>>()).collect();
    let clients = part(state, "clients");
    if clients.len() >= CLIENTS {
        /* the oldest that nobody let in makes room */
        let old = clients.iter().filter(|(id, _)| !used.contains(id)).min_by_key(|(_, c)| num(c, "at")).map(|(id, _)| id.clone());
        match old {
            Some(id) => clients.remove(&id),
            None => return oauth_error(429, "temporarily_unavailable", "too many agents"),
        };
    }
    let id = secret(random, "client")[..32].to_string();
    clients.insert(id.clone(), json!({"name": name, "redirects": list, "at": now}));
    respond_json(
        201,
        &json!({"client_id": id, "client_id_issued_at": now, "client_name": name, "redirect_uris": list, "token_endpoint_auth_method": "none",
                "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"], "scope": "tools"}),
    )
}

fn html(status: u16, body: String) -> Value {
    respond(status, &[("Content-Type", "text/html; charset=utf-8"), page::POLICY, page::FRAME], body)
}
fn back(redirect: &str, pairs: &[(&str, &str)]) -> Value {
    let q: Vec<String> = pairs.iter().filter(|p| !p.1.is_empty()).map(|(k, v)| format!("{k}={}", percent(v))).collect();
    let to = format!("{redirect}{}{}", if redirect.contains('?') { "&" } else { "?" }, q.join("&"));
    respond(302, &[("Location", &to)], String::new())
}

pub fn authorize(state: &mut Value, req: &Req, now: i64, random: &str, base: &str) -> Value {
    let Some(q) = form(&req.query) else { return html(400, page::stopped("The request is not readable.")) };
    let q = Value::Object(q);
    let redirect = text(&q, "redirect_uri").to_string();
    let client_id = text(&q, "client_id").to_string();
    let (name, list) = match part(state, "clients").get(&client_id) {
        Some(c) => (text(c, "name").to_string(), c.get("redirects").and_then(Value::as_array).cloned().unwrap_or_default()),
        None => return html(400, page::stopped("Meridian does not know this agent. Add the address in it again.")),
    };
    /* until the address to go back to is known to be the agent's own, nothing is sent there */
    let host = match redirect_host(&redirect) {
        Some((h, _)) if redirect_known(&list, &redirect) => h,
        _ => return html(400, page::stopped("The agent asked for an answer at an address it did not register.")),
    };
    let st = text(&q, "state").to_string();
    let no = |code: &str, why: &str| back(&redirect, &[("error", code), ("error_description", why), ("state", &st), ("iss", base)]);
    let challenge = text(&q, "code_challenge").to_string();
    if text(&q, "response_type") != "code" {
        return no("unsupported_response_type", "only code");
    }
    if text(&q, "code_challenge_method") != "S256" || challenge.len() != 43 {
        return no("invalid_request", "PKCE with S256 is needed");
    }
    let resource = text(&q, "resource").trim_end_matches('/');
    if !resource.is_empty() && resource != format!("{base}/mcp") && resource != base {
        return no("invalid_target", "this gate serves only its own /mcp");
    }
    if state.get("noes").and_then(Value::as_u64).unwrap_or(0) >= NOES {
        return no("access_denied", "the owner said no several times; the gate asks nothing more until it is switched on anew");
    }
    if part(state, "grants").len() >= GRANTS || part(state, "waiting").len() >= WAITING {
        return no("temporarily_unavailable", "too many agents are in or waiting");
    }
    let taken: Vec<i64> = part(state, "waiting").values().map(|w| num(w, "number")).collect();
    let seed = u64::from_str_radix(&secret(random, "number")[..12], 16).unwrap_or(0);
    let number = (0..900).map(|i| 100 + ((seed + i) % 900) as i64).find(|n| !taken.contains(n)).unwrap_or(100);
    let id = secret(random, "waiting")[..40].to_string();
    part(state, "waiting").insert(
        id.clone(),
        json!({"client": client_id, "name": name, "host": host, "redirect": redirect, "challenge": challenge, "oauth_state": st, "number": number, "at": now}),
    );
    let mut out = html(200, page::number(number, &name, &host, &format!("/authorize/wait?id={id}")));
    out["ask"] = json!({"id": id, "name": name, "host": host, "number": number});
    out
}

/// The waiting page asks again every two seconds.
pub fn wait(state: &mut Value, req: &Req, now: i64, random: &str, base: &str) -> Value {
    let q = Value::Object(form(&req.query).unwrap_or_default());
    let id = text(&q, "id").to_string();
    let Some(w) = part(state, "waiting").get(&id).cloned() else {
        return html(410, page::stopped("The question on the phone ran out. Connect again in the agent."));
    };
    let (redirect, st) = (text(&w, "redirect"), text(&w, "oauth_state"));
    match w.get("allowed").and_then(Value::as_bool) {
        None => html(200, page::number(num(&w, "number"), text(&w, "name"), text(&w, "host"), &format!("/authorize/wait?id={id}"))),
        Some(false) => {
            part(state, "waiting").remove(&id);
            back(redirect, &[("error", "access_denied"), ("error_description", "the owner said no"), ("state", st), ("iss", base)])
        }
        Some(true) => {
            part(state, "waiting").remove(&id);
            let code = secret(random, "code");
            part(state, "codes").insert(
                sha::sha256_hex(code.as_bytes()),
                json!({"client": w["client"], "name": w["name"], "host": w["host"], "redirect": redirect, "challenge": w["challenge"], "at": now}),
            );
            back(redirect, &[("code", &code), ("state", st), ("iss", base)])
        }
    }
}

pub fn consent(state: &mut Value, id: &str, allow: bool) -> Value {
    let known = match part(state, "waiting").get_mut(id) {
        Some(w) if w.get("allowed").is_none() => {
            w["allowed"] = json!(allow);
            true
        }
        _ => false,
    };
    if known && !allow {
        state["noes"] = json!(state.get("noes").and_then(Value::as_u64).unwrap_or(0) + 1);
    }
    json!({"ok": known})
}

pub fn token(state: &mut Value, req: &Req, now: i64, random: &str, base: &str) -> Value {
    let Some(f) = form(req.body) else { return oauth_error(400, "invalid_request", "the form is not readable") };
    let f = Value::Object(f);
    let resource = text(&f, "resource").trim_end_matches('/');
    if !resource.is_empty() && resource != format!("{base}/mcp") && resource != base {
        return oauth_error(400, "invalid_target", "this gate serves only its own /mcp");
    }
    let client = text(&f, "client_id");
    let (access, refresh) = (secret(random, "access"), secret(random, "refresh"));
    let given =
        || respond_json(200, &json!({"access_token": access, "token_type": "Bearer", "expires_in": ACCESS_S, "refresh_token": refresh, "scope": "tools"}));
    match text(&f, "grant_type") {
        "authorization_code" => {
            let key = sha::sha256_hex(text(&f, "code").as_bytes());
            let Some(c) = part(state, "codes").remove(&key) else {
                /* a code used twice was stolen by one of the two: what it gave ends */
                part(state, "grants").retain(|_, g| text(g, "code") != key);
                return oauth_error(400, "invalid_grant", "the code is unknown, used or too old");
            };
            let proof = base64url(&sha::sha256(text(&f, "code_verifier").as_bytes()));
            let verifier_fits = (43..=128).contains(&text(&f, "code_verifier").len()) && same(&proof, text(&c, "challenge"));
            if client != text(&c, "client") || text(&f, "redirect_uri") != text(&c, "redirect") || !verifier_fits {
                return oauth_error(400, "invalid_grant", "the code belongs to another request");
            }
            if part(state, "grants").len() >= GRANTS {
                return oauth_error(400, "invalid_grant", "too many agents are in"); /* others came in while this one waited */
            }
            let id = secret(random, "grant")[..16].to_string();
            part(state, "grants").insert(
                id,
                json!({"client": client, "name": c["name"], "host": c["host"], "at": now, "last": now, "calls": 0, "code": key,
                "access": sha::sha256_hex(access.as_bytes()), "until": now + ACCESS_S, "refresh": sha::sha256_hex(refresh.as_bytes())}),
            );
            given()
        }
        "refresh_token" => {
            let key = sha::sha256_hex(text(&f, "refresh_token").as_bytes());
            let grants = part(state, "grants");
            if let Some(g) = grants.values_mut().find(|g| same(text(g, "refresh"), &key) && text(g, "client") == client) {
                g["was"] = json!(key);
                g["turned"] = json!(now);
                g["access"] = json!(sha::sha256_hex(access.as_bytes()));
                g["until"] = json!(now + ACCESS_S);
                g["refresh"] = json!(sha::sha256_hex(refresh.as_bytes()));
                return given();
            }
            /* an old refresh token that comes again: within a minute two requests crossed; later somebody else has it, and the agent is out */
            grants.retain(|_, g| !(same(text(g, "was"), &key) && now - num(g, "turned") > 60));
            oauth_error(400, "invalid_grant", "the refresh token is unknown or used")
        }
        _ => oauth_error(400, "unsupported_grant_type", "authorization_code or refresh_token"),
    }
}

/// The agent behind a request, or the end of the WWW-Authenticate line that says why not.
pub fn bearer(state: &mut Value, req: &Req, now: i64) -> Result<String, String> {
    let h = req.header("authorization");
    if h.is_empty() {
        return Err(String::new());
    }
    let bad = || ", error=\"invalid_token\"".to_string();
    let t = h.get(..7).filter(|b| b.eq_ignore_ascii_case("bearer ")).map(|_| h[7..].trim()).ok_or_else(bad)?;
    let key = sha::sha256_hex(t.as_bytes());
    part(state, "grants").iter().find(|(_, g)| same(text(g, "access"), &key) && now < num(g, "until")).map(|(id, _)| id.clone()).ok_or_else(bad)
}
