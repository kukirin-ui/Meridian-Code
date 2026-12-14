//! kernel/trust Trust and Env, library/card CardKnowledge's labels and library/mind Mind.afterOutcome.

/// Evidence labels, weakest first (Trust).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Trust {
    Unverified,
    Inferred,
    Source,
    Observed,
    Verified,
}

impl Trust {
    pub const ALL: [Trust; 5] = [Trust::Unverified, Trust::Inferred, Trust::Source, Trust::Observed, Trust::Verified];
    /// Trust.name().
    pub fn name(self) -> &'static str {
        ["UNVERIFIED", "INFERRED", "SOURCE", "OBSERVED", "VERIFIED"][self as usize]
    }
    pub fn ordinal(self) -> i32 {
        self as i32
    }
    /// Trust.of: the label, trimmed and upper-cased; anything else (or none) is UNVERIFIED.
    pub fn of(s: Option<&str>) -> Trust {
        let Some(s) = s else { return Trust::Unverified };
        let u = upper_root(java_trim(s));
        Trust::ALL.into_iter().find(|t| t.name() == u).unwrap_or(Trust::Unverified)
    }
    /// Trust.after(evidence).
    pub fn after(self, evidence: Option<&str>) -> Trust {
        use Trust::*;
        match evidence {
            Some("verify-pass") => Verified,
            Some("verify-fail") => {
                if self == Verified || self == Observed {
                    Inferred
                } else {
                    Unverified
                }
            }
            Some("measured") => self.max(Observed),
            Some("source") => self.max(Source),
            Some("inferred") => self.max(Inferred),
            Some("confirm") => match self {
                Unverified => Inferred,
                Inferred | Source => Observed,
                t => t,
            },
            _ => self,
        }
    }
}

/// String.trim(): drops leading and trailing chars at or below U+0020.
pub fn java_trim(s: &str) -> &str {
    s.trim_matches(|c: char| c <= ' ')
}
/// toUpperCase(Locale.ROOT); only ASCII can match a label, others pass through Rust's full upper-casing.
fn upper_root(s: &str) -> String {
    s.to_uppercase()
}

fn part<'a>(env: Option<&'a str>, key: &str) -> &'a str {
    let Some(env) = env else { return "" };
    for p in java_split(env, ';') {
        if let Some(v) = p.strip_prefix(key).and_then(|r| r.strip_prefix('=')) {
            return v;
        }
    }
    ""
}
/// String.split(";"): trailing empty strings removed.
fn java_split(s: &str, sep: char) -> Vec<&str> {
    let mut v: Vec<&str> = s.split(sep).collect();
    while v.len() > 1 && v.last() == Some(&"") {
        v.pop();
    }
    if v.len() == 1 && v[0].is_empty() && !s.is_empty() {
        v.clear();
    }
    v
}

/// Env.scoped: evidence from another phone or Android version counts as INFERRED at most.
pub fn scoped(t: Trust, record_env: Option<&str>, now: Option<&str>) -> Trust {
    if record_env.map_or(true, str::is_empty) || t <= Trust::Inferred {
        return t;
    }
    let same = part(record_env, "sdk") == part(now, "sdk") && part(record_env, "dev") == part(now, "dev");
    if same {
        t
    } else {
        Trust::Inferred
    }
}

/// Env.scopeNote: "" when in scope, else where the evidence came from.
pub fn scope_note(t: Trust, record_env: Option<&str>, now: Option<&str>) -> String {
    if t <= Trust::Inferred {
        return String::new();
    }
    if record_env.map_or(true, str::is_empty) {
        return "environment not recorded".into();
    }
    if scoped(t, record_env, now) == t {
        return String::new();
    }
    let (sdk, dev) = (part(record_env, "sdk"), part(record_env, "dev"));
    format!(
        "{} on {}{}; not re-tested here",
        t.name().to_lowercase(),
        if dev.is_empty() { "another phone" } else { dev },
        if sdk.is_empty() { String::new() } else { format!(", Android API {sdk}") }
    )
}

/// CardKnowledge.retrievalTrust.
pub fn retrieval_trust(kind: &str, tier: &str, source: &str) -> &'static str {
    if kind != "fix" {
        return "OBSERVED";
    }
    if tier == "verified" && (source == "diagnose" || source == "user") {
        return "VERIFIED";
    }
    "OBSERVED"
}
fn trust_rank(s: Option<&str>) -> i32 {
    let Some(s) = s else { return -1 };
    let n = upper_root(java_trim(s));
    Trust::ALL.iter().position(|t| t.name() == n).map_or(-1, |i| i as i32)
}
/// CardKnowledge.keepTrust.
pub fn keep_trust(existing: Option<&str>, incoming: &str) -> String {
    let (a, b) = (trust_rank(existing), trust_rank(Some(incoming)));
    if a < 0 && b < 0 {
        return "OBSERVED".into();
    }
    if a >= b {
        upper_root(java_trim(existing.unwrap_or("")))
    } else {
        upper_root(java_trim(incoming))
    }
}
/// CardKnowledge.shownTrust.
pub fn shown_trust(card_trust: Option<&str>, kind: &str, tier: &str, source: &str) -> String {
    let base = retrieval_trust(kind, tier, source);
    match card_trust {
        Some(c) if !java_trim(c).is_empty() => keep_trust(Some(c), base),
        _ => base.to_string(),
    }
}

/// Mind.afterOutcome: what one outcome does to a record's trust.
pub fn after_outcome(was: Trust, reward: f64, evidence: bool, scope: &str, other_app: bool) -> Trust {
    if evidence && reward >= 0.999 {
        return if scope == "sandbox" || scope == "measured" { was.after(Some("measured")) } else { was.after(Some("verify-pass")) };
    }
    if evidence && reward <= 0.001 {
        return was.after(Some("verify-fail"));
    }
    if reward >= 0.5 && other_app {
        return was.after(Some("confirm"));
    }
    was
}
