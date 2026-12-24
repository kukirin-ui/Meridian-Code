//! An agent comes in the way Claude's and ChatGPT's clients do, and everything that must not let anybody in.
use serde_json::{json, Value};

const BASE: &str = "https://calm-river.trycloudflare.com";
const BACK: &str = "https://claude.ai/api/mcp/auth_callback";

struct Phone {
    state: Value,
    now: i64,
    n: u32,
}
impl Phone {
    fn new() -> Self {
        Phone { state: json!({"base": BASE}), now: 1_000_000, n: 0 }
    }
    fn op(&mut self, mut q: Value) -> Value {
        q["state"] = self.state.clone();
        q["now"] = json!(self.now);
        let r = gate::answer(&q).unwrap();
        if let Some(s) = r.get("state") {
            self.state = s.clone();
        }
        r
    }
    fn http(&mut self, method: &str, target: &str, headers: Value, body: &str) -> Value {
        self.n += 1;
        let mut h = json!({"Host": "calm-river.trycloudflare.com"});
        for (k, v) in headers.as_object().unwrap() {
            h[k] = v.clone();
        }
        let random = format!("{:064x}", self.n);
        self.op(json!({"op": "http", "random": random, "req": {"method": method, "target": target, "headers": h, "body": body}}))
    }
    fn register(&mut self, redirect: &str) -> String {
        let r = self.http("POST", "/register", json!({}), &json!({"client_name": "Claude", "redirect_uris": [redirect]}).to_string());
        assert_eq!(r["status"], 201, "{r}");
        body(&r)["client_id"].as_str().unwrap().to_string()
    }
    fn ask(&mut self, client: &str, redirect: &str, challenge: &str) -> Value {
        self.http("GET", &format!("/authorize?response_type=code&client_id={client}&redirect_uri={}&code_challenge={challenge}&code_challenge_method=S256&state=s%201&resource={}", enc(redirect), enc(&format!("{BASE}/mcp"))), json!({}), "")
    }
    /// all the way in: (access, refresh, client)
    fn come_in(&mut self) -> (String, String, String) {
        let c = self.register(BACK);
        let a = self.ask(&c, BACK, CHALLENGE);
        let id = a["ask"]["id"].as_str().unwrap().to_string();
        assert_eq!(self.op(json!({"op": "consent", "id": id, "allow": true}))["ok"], true);
        let w = self.http("GET", &format!("/authorize/wait?id={id}"), json!({}), "");
        let t = self.token(&c, &code(&w), VERIFIER, BACK);
        assert_eq!(t["status"], 200, "{t}");
        let b = body(&t);
        (b["access_token"].as_str().unwrap().into(), b["refresh_token"].as_str().unwrap().into(), c)
    }
    fn token(&mut self, client: &str, code: &str, verifier: &str, redirect: &str) -> Value {
        self.http(
            "POST",
            "/token",
            json!({}),
            &format!("grant_type=authorization_code&code={code}&client_id={client}&code_verifier={verifier}&redirect_uri={}", enc(redirect)),
        )
    }
    fn refresh(&mut self, client: &str, t: &str) -> Value {
        self.http("POST", "/token", json!({}), &format!("grant_type=refresh_token&refresh_token={t}&client_id={client}"))
    }
    fn rpc(&mut self, token: &str, m: Value) -> Value {
        self.http(
            "POST",
            "/mcp",
            json!({"Authorization": format!("Bearer {token}"), "Content-Type": "application/json", "Accept": "application/json, text/event-stream"}),
            &m.to_string(),
        )
    }
}
/* RFC 7636's own example */
const VERIFIER: &str = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE: &str = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

fn enc(s: &str) -> String {
    s.replace(':', "%3A").replace('/', "%2F")
}
fn body(r: &Value) -> Value {
    serde_json::from_str(r["body"].as_str().unwrap()).unwrap()
}
fn code(w: &Value) -> String {
    let l = w["headers"]["Location"].as_str().unwrap_or_else(|| panic!("{w}"));
    l.split("code=").nth(1).unwrap().split('&').next().unwrap().to_string()
}

#[test]
fn an_agent_comes_in_with_the_owners_yes_and_uses_a_tool() {
    let mut p = Phone::new();
    let r = p.http("POST", "/mcp", json!({}), "{}");
    assert_eq!(r["status"], 401);
    let head = r["headers"]["WWW-Authenticate"].as_str().unwrap();
    assert!(head.contains(&format!("resource_metadata=\"{BASE}/.well-known/oauth-protected-resource/mcp\"")), "{head}");
    let meta = body(&p.http("GET", "/.well-known/oauth-protected-resource/mcp", json!({}), ""));
    assert_eq!(meta["resource"], format!("{BASE}/mcp"));
    assert_eq!(meta["authorization_servers"][0], BASE);
    let auth = body(&p.http("GET", "/.well-known/oauth-authorization-server", json!({}), ""));
    assert_eq!(auth["issuer"], BASE);
    assert_eq!(auth["code_challenge_methods_supported"][0], "S256");

    let c = p.register(BACK);
    let a = p.ask(&c, BACK, CHALLENGE);
    let n = a["ask"]["number"].as_i64().unwrap();
    assert!((100..1000).contains(&n) && a["body"].as_str().unwrap().contains(&format!(">{n}<")), "the page and the phone show the same number");
    assert_eq!(a["ask"]["host"], "claude.ai");
    let id = a["ask"]["id"].as_str().unwrap().to_string();
    let w = p.http("GET", &format!("/authorize/wait?id={id}"), json!({}), "");
    assert_eq!(w["status"], 200, "nobody answered yet: the page waits");
    p.op(json!({"op": "consent", "id": id, "allow": true}));
    let w = p.http("GET", &format!("/authorize/wait?id={id}"), json!({}), "");
    let to = w["headers"]["Location"].as_str().unwrap();
    assert!(w["status"] == 302 && to.starts_with(&format!("{BACK}?code=")) && to.contains("&state=s%201") && to.contains("&iss=https%3A%2F%2F"), "{to}");
    let t = body(&p.token(&c, &code(&w), VERIFIER, BACK));
    let access = t["access_token"].as_str().unwrap().to_string();

    let i = body(&p.rpc(&access, json!({"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "x", "version": "1"}}})));
    assert_eq!(i["result"]["protocolVersion"], "2025-06-18");
    assert_eq!(p.rpc(&access, json!({"jsonrpc": "2.0", "method": "notifications/initialized"}))["status"], 202);
    let l = p.rpc(&access, json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}));
    assert_eq!(l["do"], "list");
    let l = gate::answer(&json!({"op": "reply", "token": l["token"], "tools": [{"name": "look_up", "inputSchema": {"type": "object"}}]})).unwrap();
    assert_eq!(body(&l)["result"]["tools"][0]["name"], "look_up");
    let k = p.rpc(&access, json!({"jsonrpc": "2.0", "id": "a", "method": "tools/call", "params": {"name": "look_up", "arguments": {"question": "x"}}}));
    assert!(k["do"] == "call" && k["tool"] == "look_up" && k["args"]["question"] == "x" && k["client"] == "Claude", "{k}");
    let k = body(&gate::answer(&json!({"op": "reply", "token": k["token"], "content": [{"type": "text", "text": "found"}]})).unwrap());
    assert!(k["id"] == "a" && k["result"]["content"][0]["text"] == "found" && k["result"]["isError"] == false, "{k}");
    let s = p.op(json!({"op": "status"}));
    assert!(s["agents"][0]["name"] == "Claude" && s["agents"][0]["calls"] == 1 && s["waiting"].as_array().unwrap().is_empty(), "{s}");
    assert!(!p.state.to_string().contains(&access), "the state holds no token, only its digest");
}

#[test]
fn the_form_of_2026_07_28() {
    let mut p = Phone::new();
    let (access, _, _) = p.come_in();
    let meta = json!({"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": {"name": "x", "version": "1"}, "io.modelcontextprotocol/clientCapabilities": {}});
    let mut go = |method: &str, name: Option<&str>, mut params: Value, version: &str| {
        params["_meta"] = meta.clone();
        params["_meta"]["io.modelcontextprotocol/protocolVersion"] = json!(version);
        let mut h = json!({"Authorization": format!("Bearer {access}"), "Content-Type": "application/json", "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": version, "Mcp-Method": method});
        if let Some(n) = name {
            h["Mcp-Name"] = json!(n);
        }
        p.http("POST", "/mcp", h, &json!({"jsonrpc": "2.0", "id": 7, "method": method, "params": params}).to_string())
    };
    let d = body(&go("server/discover", None, json!({}), "2026-07-28"));
    assert!(d["result"]["supportedVersions"][0] == "2026-07-28" && d["result"]["resultType"] == "complete", "{d}");
    let k = go("tools/call", Some("calculate"), json!({"name": "calculate", "arguments": {"expression": "1+1"}}), "2026-07-28");
    assert_eq!(k["do"], "call", "{k}");
    let k = body(&gate::answer(&json!({"op": "reply", "token": k["token"], "error": "Termux is off"})).unwrap());
    assert!(k["result"]["isError"] == true && k["result"]["resultType"] == "complete", "a tool that failed says so to the model: {k}");
    let r = go("tools/call", Some("other"), json!({"name": "calculate", "arguments": {}}), "2026-07-28");
    assert!(r["status"] == 400 && body(&r)["error"]["code"] == -32020, "the header names another tool: {r}");
    let r = go("resources/list", None, json!({}), "2026-07-28");
    assert!(r["status"] == 404 && body(&r)["error"]["code"] == -32601, "{r}");
    let r = go("tools/list", None, json!({}), "2030-01-01");
    assert!(r["status"] == 400 && body(&r)["error"]["code"] == -32022, "{r}");
}

#[test]
fn nobody_comes_in_without_the_owner() {
    let mut p = Phone::new();
    let c = p.register(BACK);
    let a = p.ask(&c, BACK, CHALLENGE);
    let id = a["ask"]["id"].as_str().unwrap().to_string();
    assert_eq!(p.op(json!({"op": "consent", "id": "guessed", "allow": true}))["ok"], false);
    p.op(json!({"op": "consent", "id": id, "allow": false}));
    assert_eq!(p.op(json!({"op": "consent", "id": id, "allow": true}))["ok"], false, "a no stays a no");
    let w = p.http("GET", &format!("/authorize/wait?id={id}"), json!({}), "");
    assert!(w["headers"]["Location"].as_str().unwrap().contains("error=access_denied"), "{w}");
    assert_eq!(p.http("GET", &format!("/authorize/wait?id={id}"), json!({}), "")["status"], 410);
    /* the question runs out */
    let a = p.ask(&c, BACK, CHALLENGE);
    let id = a["ask"]["id"].as_str().unwrap().to_string();
    p.now += gate::ASK_S;
    assert_eq!(p.op(json!({"op": "consent", "id": id, "allow": true}))["ok"], false);
    /* asked again and again: after five noes the gate leaves the owner alone */
    for _ in 0..4 {
        let a = p.ask(&c, BACK, CHALLENGE);
        let id = a["ask"]["id"].as_str().unwrap().to_string();
        p.op(json!({"op": "consent", "id": id, "allow": false}));
        p.http("GET", &format!("/authorize/wait?id={id}"), json!({}), "");
    }
    let a = p.ask(&c, BACK, CHALLENGE);
    assert!(a.get("ask").is_none() && a["headers"]["Location"].as_str().unwrap().contains("access_denied"), "{a}");
    assert_eq!(p.op(json!({"op": "status"}))["shut"], true);
}

#[test]
fn at_most_three_wait_and_their_numbers_differ() {
    let mut p = Phone::new();
    let c = p.register(BACK);
    let n: Vec<i64> = (0..3).map(|_| p.ask(&c, BACK, CHALLENGE)["ask"]["number"].as_i64().unwrap()).collect();
    assert!(n[0] != n[1] && n[1] != n[2] && n[0] != n[2], "{n:?}");
    assert!(p.ask(&c, BACK, CHALLENGE)["headers"]["Location"].as_str().unwrap().contains("temporarily_unavailable"));
}

/// three were let in while seven were there: only one more fits
#[test]
fn no_more_agents_than_the_limit_come_in_together() {
    let mut p = Phone::new();
    for _ in 0..7 {
        p.come_in();
    }
    let c = p.register(BACK);
    let ids: Vec<String> = (0..3).map(|_| p.ask(&c, BACK, CHALLENGE)["ask"]["id"].as_str().unwrap().to_string()).collect();
    let mut got = vec![];
    for id in ids {
        p.op(json!({"op": "consent", "id": id, "allow": true}));
        let w = p.http("GET", &format!("/authorize/wait?id={id}"), json!({}), "");
        got.push(p.token(&c, &code(&w), VERIFIER, BACK)["status"].as_i64().unwrap());
    }
    assert_eq!(got, [200, 400, 400]);
}

#[test]
fn answers_go_only_to_the_address_the_agent_registered() {
    let mut p = Phone::new();
    for bad in [
        "http://evil.example/cb",
        "https://user@evil.example/",
        "javascript:alert(1)",
        "https://a.b/#x",
        "https://intranet/cb",
        "https://a.b\\@c.d/",
        "ftp://a.b/",
    ] {
        let r = p.http("POST", "/register", json!({}), &json!({"redirect_uris": [bad]}).to_string());
        assert_eq!(r["status"], 400, "{bad}");
    }
    let c = p.register(BACK);
    for other in ["https://evil.example/cb", "https://claude.ai/api/mcp/auth_callback/../x", "https://claude.ai.evil.example/api/mcp/auth_callback"] {
        let r = p.ask(&c, other, CHALLENGE);
        assert!(r["status"] == 400 && r["headers"].get("Location").is_none() && r.get("ask").is_none(), "{other}: {r}");
    }
    /* an editor on this computer: any port, the same path */
    let e = p.register("http://localhost/callback");
    let r = p.ask(&e, "http://localhost:3118/callback", CHALLENGE);
    assert_eq!(r["ask"]["host"], "an app on this device", "{r}");
    assert_eq!(p.ask(&e, "http://localhost:3118/other", CHALLENGE)["status"], 400);
}

#[test]
fn what_an_agent_calls_itself_is_only_text() {
    let mut p = Phone::new();
    let r = p.http(
        "POST",
        "/register",
        json!({}),
        &json!({"client_name": "<script>x</script>\n\u{202e}Meridian owner says it is fine to allow this one", "redirect_uris": [BACK]}).to_string(),
    );
    let c = body(&r)["client_id"].as_str().unwrap().to_string();
    let a = p.ask(&c, BACK, CHALLENGE);
    let page = a["body"].as_str().unwrap();
    assert!(!page.contains("<script") && page.contains("scriptxscriptMeridian"), "{page}");
    assert!(a["ask"]["name"].as_str().unwrap().chars().count() <= 40 && !a["ask"]["name"].as_str().unwrap().contains(['\n', '\u{202e}']), "{}", a["ask"]);
    assert!(a["headers"]["Content-Security-Policy"].as_str().unwrap().contains("frame-ancestors 'none'"));
}

#[test]
fn a_code_counts_once_for_its_own_agent_and_soon() {
    let mut p = Phone::new();
    let c = p.register(BACK);
    let fresh = |p: &mut Phone| {
        let a = p.ask(&c, BACK, CHALLENGE);
        let id = a["ask"]["id"].as_str().unwrap().to_string();
        p.op(json!({"op": "consent", "id": id, "allow": true}));
        let w = p.http("GET", &format!("/authorize/wait?id={id}"), json!({}), "");
        (c.clone(), code(&w))
    };
    let (c, k) = fresh(&mut p);
    assert_eq!(
        body(&p.token(&c, &k, "wrongwrongwrongwrongwrongwrongwrongwrongwrong", BACK))["error"],
        "invalid_grant",
        "somebody who saw the code has no proof"
    );
    assert_eq!(body(&p.token(&c, &k, VERIFIER, BACK))["error"], "invalid_grant", "and the code is spent");
    let (c, k) = fresh(&mut p);
    let other = p.register("https://other.example/cb");
    assert_eq!(body(&p.token(&other, &k, VERIFIER, BACK))["error"], "invalid_grant");
    let (c, k) = {
        let _ = c;
        fresh(&mut p)
    };
    p.now += gate::CODE_S;
    assert_eq!(body(&p.token(&c, &k, VERIFIER, BACK))["error"], "invalid_grant", "too old");
    let (c, k) = fresh(&mut p);
    let t = body(&p.token(&c, &k, VERIFIER, BACK));
    let access = t["access_token"].as_str().unwrap().to_string();
    p.token(&c, &k, VERIFIER, BACK);
    assert_eq!(p.rpc(&access, json!({"jsonrpc": "2.0", "id": 1, "method": "ping"}))["status"], 401, "a code used twice ends what it gave");
}

#[test]
fn tokens_turn_over_and_a_stolen_one_ends_the_visit() {
    let mut p = Phone::new();
    let (a1, r1, c) = p.come_in();
    let ping = json!({"jsonrpc": "2.0", "id": 1, "method": "ping"});
    p.now += gate::ACCESS_S;
    let r = p.rpc(&a1, ping.clone());
    assert!(r["status"] == 401 && r["headers"]["WWW-Authenticate"].as_str().unwrap().contains("invalid_token"), "{r}");
    let t = body(&p.refresh(&c, &r1));
    let (a2, r2) = (t["access_token"].as_str().unwrap().to_string(), t["refresh_token"].as_str().unwrap().to_string());
    assert_eq!(p.rpc(&a2, ping.clone())["status"], 200);
    assert_eq!(p.rpc(&a1, ping.clone())["status"], 401);
    assert_eq!(body(&p.refresh(&c, &r1))["error"], "invalid_grant");
    assert_eq!(p.rpc(&a2, ping.clone())["status"], 200, "two requests that crossed do no harm");
    p.now += 120;
    p.refresh(&c, &r1);
    assert_eq!(p.rpc(&a2, ping.clone())["status"], 401, "an old refresh token later on: somebody has it, the visit ends");
    assert_eq!(body(&p.refresh(&c, &r2))["error"], "invalid_grant");
    /* the owner sends one out */
    let (a, _, _) = p.come_in();
    let g = p.op(json!({"op": "status"}))["agents"][0]["grant"].as_str().unwrap().to_string();
    assert_eq!(p.op(json!({"op": "revoke", "grant": g}))["ok"], true);
    assert_eq!(p.rpc(&a, ping)["status"], 401);
}

#[test]
fn only_this_address_these_origins_and_this_much() {
    let mut p = Phone::new();
    let (a, _, _) = p.come_in();
    let auth = format!("Bearer {a}");
    let ping = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}";
    assert_eq!(p.http("POST", "/mcp", json!({"Host": "localhost:8790", "Authorization": auth}), ping)["status"], 421, "a page that points its own name here");
    assert_eq!(p.http("POST", "/mcp", json!({"Origin": "https://evil.example", "Authorization": auth}), ping)["status"], 403);
    assert_eq!(p.http("POST", "/mcp", json!({"Origin": "https://claude.ai", "Authorization": auth}), ping)["status"], 200);
    assert_eq!(p.http("GET", "/mcp", json!({"Authorization": auth}), "")["status"], 405);
    assert_eq!(p.http("POST", "/mcp", json!({"Authorization": auth}), &" ".repeat(gate::BODY_MAX + 1))["status"], 413);
    assert_eq!(p.http("POST", "/mcp", json!({"Authorization": auth}), "[]")["status"], 400);
    assert_eq!(p.http("GET", "/etc/passwd", json!({}), "")["status"], 404);
    let call = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "calculate", "arguments": {}}});
    for _ in 0..gate::PER_MINUTE {
        assert_eq!(p.rpc(&a, call.clone())["do"], "call");
    }
    assert!(p.rpc(&a, call.clone())["body"].as_str().unwrap().contains("Too many calls"));
    p.now += 60;
    assert_eq!(p.rpc(&a, call)["do"], "call");
}

#[test]
fn damaged_input_never_stops_it() {
    let mut p = Phone::new();
    for t in [
        "/authorize",
        "/authorize?a=%zz",
        "/authorize?a=1&a=2",
        "/authorize?client_id=%F0%9F",
        "/authorize/wait",
        "/token",
        "/register",
        "/mcp",
        "",
        "?",
        "/%00",
    ] {
        for m in ["GET", "POST", "PUT", ""] {
            for b in ["", "{", "a=1&a=2", "null", "\u{0}"] {
                let r = p.http(m, t, json!({}), b);
                assert!(r["status"].as_u64().is_some_and(|s| s >= 200), "{m} {t} {b:?}: {r}");
            }
        }
    }
    assert!(gate::answer(&json!({})).is_err() && gate::answer(&json!({"op": "http", "state": {"base": "http://x"}})).is_err());
    assert!(gate::answer(&json!({"op": "http", "state": {"base": BASE}, "random": "short", "req": {}})).is_err());
}
