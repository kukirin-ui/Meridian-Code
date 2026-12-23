//! The two pages a person sees at the tunnel's address: plain HTML, no scripts, nothing loaded.

pub const POLICY: (&str, &str) =
    ("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
pub const FRAME: (&str, &str) = ("X-Frame-Options", "DENY");

pub fn escape(s: &str) -> String {
    s.chars().fold(String::with_capacity(s.len()), |mut o, c| {
        match c {
            '&' => o.push_str("&amp;"),
            '<' => o.push_str("&lt;"),
            '>' => o.push_str("&gt;"),
            '"' => o.push_str("&quot;"),
            '\'' => o.push_str("&#39;"),
            c => o.push(c),
        }
        o
    })
}

fn html(title: &str, refresh: &str, body: &str) -> String {
    format!(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">{refresh}<title>{title}</title>\
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0c14;color:#efefef;font:18px/1.5 system-ui,sans-serif}}main{{max-width:420px;padding:32px 24px}}\
h1{{font-size:26px;line-height:1.2;margin:0 0 12px}}p{{color:#b4b4c2;margin:0 0 14px}}b{{color:#fff}}.n{{font-size:72px;font-weight:700;letter-spacing:.06em;margin:22px 0;color:#b9adff}}</style></head><body><main>{body}</main></body></html>"
    )
}

pub fn front(base: &str) -> String {
    html("Meridian", "", &format!("<h1>Meridian's tools on a phone</h1><p>An AI agent can use them at this address:</p><p><b>{}/mcp</b></p><p>Nobody comes in without the owner's yes on the phone.</p>", escape(base)))
}

pub fn number(n: i64, name: &str, host: &str, next: &str) -> String {
    html(
        "Allow on the phone",
        &format!("<meta http-equiv=\"refresh\" content=\"2;url={}\">", escape(next)),
        &format!("<h1>Allow it on the phone</h1><p><b>{}</b> wants to use Meridian's tools and answers go to <b>{}</b>.</p><p>Meridian on the phone asks now. Allow it only when it shows this number:</p><div class=\"n\">{n}</div><p>This page goes on by itself.</p>", escape(name), escape(host)),
    )
}

pub fn stopped(why: &str) -> String {
    html("Not allowed", "", &format!("<h1>Not allowed</h1><p>{}</p>", escape(why)))
}
