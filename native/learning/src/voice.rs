//! voice/aurora Learning: learning how you speak, in layers, never from one sample. A turn is measured and accepted, held
//! or rejected; a session is the medians of its accepted turns; identity is promoted only when sessions agree, with a
//! revision you can go back to. Float arithmetic follows the Java exactly (f32 where Java uses float).

use javacompat::{compare_f32, format_fixed, max_f32, min_f32};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Decision {
    Accept,
    Hold,
    Reject,
}
impl Decision {
    pub fn name(self) -> &'static str {
        match self {
            Decision::Accept => "ACCEPT",
            Decision::Hold => "HOLD",
            Decision::Reject => "REJECT",
        }
    }
    pub fn of(s: &str) -> Option<Decision> {
        match s {
            "ACCEPT" => Some(Decision::Accept),
            "HOLD" => Some(Decision::Hold),
            "REJECT" => Some(Decision::Reject),
            _ => None,
        }
    }
}

/// The measurements of one turn (Learning.TurnSummary).
#[derive(Clone, Debug, PartialEq)]
pub struct TurnSummary {
    pub at_ms: i64,
    pub ms: i32,
    pub voiced_ratio: f32,
    pub pitch_st: Option<f32>,
    pub pitch_range_st: Option<f32>,
    pub level_db: f32,
    pub snr_db: f32,
    pub clipped: f32,
    pub syllables_per_s: Option<f32>,
    pub centroid_hz: Option<f32>,
    pub pauses_ms: Vec<i32>,
    pub decision: Decision,
    pub reasons: Vec<String>,
}

/// One analysis frame (Dsp.Frame): the fields summarise reads.
#[derive(Clone, Debug, PartialEq)]
pub struct Frame {
    pub at_ms: i64,
    pub rms: f32,
    pub clipped: f32,
    pub pitch_hz: Option<f32>,
    pub pitch_conf: f32,
    pub centroid_hz: Option<f32>,
}

/// Learning.quantile: linear between the two nearest of the sorted values (Float order).
pub fn quantile(xs: &[f32], q: f32) -> Option<f32> {
    if xs.is_empty() {
        return None;
    }
    let mut s = xs.to_vec();
    s.sort_by(|a, b| compare_f32(*a, *b));
    let p = q * (s.len() - 1) as f32;
    let lo = p as i32 as usize;
    let hi = (lo + 1).min(s.len() - 1);
    Some(s[lo] + (s[hi] - s[lo]) * (p - lo as f32))
}
pub fn median(xs: &[f32]) -> Option<f32> {
    quantile(xs, 0.5)
}
pub fn mad(xs: &[f32]) -> Option<f32> {
    let m = median(xs)?;
    median(&xs.iter().map(|x| (x - m).abs()).collect::<Vec<_>>())
}
fn db(x: f32) -> f32 {
    (20.0 * (max_f32(x, 1e-6) as f64).log10()) as f32
}
/// Dsp.semitones: relative to 100 Hz.
pub fn semitones(hz: f32) -> f32 {
    (12.0 * (hz as f64 / 100.0).ln() / 2.0f64.ln()) as f32
}

/// Learning.summarise: what one turn (start..end, its frames and pauses) says; the gate decides whether it counts.
pub fn summarise(start_ms: i64, end_ms: i64, fr: &[Frame], pauses_ms: &[i32], floor: f32, echo: bool, route_changed: bool) -> TurnSummary {
    let ms = (end_ms - start_ms) as i32;
    let voiced: Vec<&Frame> = fr.iter().filter(|f| f.pitch_hz.is_some() && f.pitch_conf > 0.5).collect();
    let vr = if fr.is_empty() { 0.0 } else { voiced.len() as f32 / fr.len() as f32 };
    let st: Vec<f32> = voiced.iter().map(|f| semitones(f.pitch_hz.unwrap_or(0.0))).collect();
    let (p10, p90) = (quantile(&st, 0.1), quantile(&st, 0.9));
    let lv: Vec<f32> = fr.iter().filter(|f| f.rms > floor * 2.0).map(|f| db(f.rms)).collect();
    let level = median(&lv).unwrap_or_else(|| db(0.0));
    let snr = level - db(floor);
    let cl = fr.iter().filter(|f| f.clipped > 0.002).count();
    let clip = if fr.is_empty() { 0.0 } else { cl as f32 / fr.len() as f32 };
    let mut peaks = 0i32;
    let mut last = -10_000i64;
    for i in 1..fr.len().saturating_sub(1) {
        let (a, b, c) = (fr[i - 1].rms, fr[i].rms, fr[i + 1].rms);
        if b > a && b >= c && b > floor * 4.0 && fr[i].pitch_hz.is_some() && fr[i].at_ms - last >= 100 {
            peaks += 1;
            last = fr[i].at_ms;
        }
    }
    let voiced_s = voiced.len() as f32 * 0.02;
    let rate = if voiced_s > 0.4 { Some(peaks as f32 / (ms as f32 / 1000.0)) } else { None };
    let mut reasons: Vec<String> = Vec::new();
    if ms < 600 {
        reasons.push("TOO_SHORT".into());
    }
    if snr < 12.0 {
        reasons.push("LOW_SNR".into());
    }
    if clip > 0.01 {
        reasons.push("CLIPPED".into());
    }
    if vr < 0.15 {
        reasons.push("LOW_VOICED_RATIO".into());
    }
    if let (Some(a), Some(b)) = (p10, p90) {
        if b - a > 14.0 {
            reasons.push("PITCH_UNSTABLE".into());
        }
    }
    if echo {
        reasons.push("ECHO_CONTAMINATED".into());
    }
    if route_changed {
        reasons.push("ROUTE_CHANGED".into());
    }
    let has = |r: &str| reasons.iter().any(|x| x == r);
    let d = if has("CLIPPED") || has("ECHO_CONTAMINATED") || has("ROUTE_CHANGED") {
        Decision::Reject
    } else if !reasons.is_empty() {
        Decision::Hold
    } else {
        Decision::Accept
    };
    let cen: Vec<f32> = fr.iter().filter_map(|f| f.centroid_hz).collect();
    TurnSummary {
        at_ms: start_ms,
        ms,
        voiced_ratio: vr,
        pitch_st: median(&st),
        pitch_range_st: match (p10, p90) {
            (Some(a), Some(b)) => Some(b - a),
            _ => None,
        },
        level_db: level,
        snr_db: snr,
        clipped: clip,
        syllables_per_s: rate,
        centroid_hz: median(&cen),
        pauses_ms: pauses_ms.to_vec(),
        decision: d,
        reasons,
    }
}

/// The features learning keeps, in Learning.Feature's order, each with its unit and scale.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Feature {
    PitchSt,
    PitchRangeSt,
    LevelDb,
    SnrDb,
    Rate,
    PauseP85Ms,
    CentroidHz,
}
impl Feature {
    pub const ALL: [Feature; 7] =
        [Feature::PitchSt, Feature::PitchRangeSt, Feature::LevelDb, Feature::SnrDb, Feature::Rate, Feature::PauseP85Ms, Feature::CentroidHz];
    pub fn name(self) -> &'static str {
        ["PITCH_ST", "PITCH_RANGE_ST", "LEVEL_DB", "SNR_DB", "RATE", "PAUSE_P85_MS", "CENTROID_HZ"][self as usize]
    }
    pub fn of(s: &str) -> Option<Feature> {
        Feature::ALL.into_iter().find(|f| f.name() == s)
    }
    pub fn unit(self) -> &'static str {
        ["semitones from 100 Hz", "semitones", "dBFS", "dB", "syllables per second", "ms", "Hz"][self as usize]
    }
    pub fn scale(self) -> f32 {
        [2.0, 3.0, 4.0, 6.0, 1.0, 120.0, 300.0][self as usize]
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FeatureStat {
    pub median: f32,
    pub mad: f32,
    pub n: i32,
    pub confidence: f32,
}

pub type Features = BTreeMap<Feature, FeatureStat>;

#[derive(Clone, Debug, PartialEq)]
pub struct SessionSummary {
    pub at_ms: i64,
    pub turns: i32,
    pub voiced_min: f32,
    pub features: Features,
}

#[derive(Clone, Debug, PartialEq)]
pub struct LedgerEvent {
    pub at_ms: i64,
    pub kind: String,
    pub detail: String,
    pub revision: i32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Proposal {
    pub key: String,
    pub value: i32,
    pub why: String,
}

/// A snapshot of what Auralis knows; applied keeps insertion order like the LinkedHashMap it replaces.
#[derive(Clone, Debug, PartialEq, Default)]
pub struct Profile {
    pub revision: i32,
    pub identity: Features,
    pub sessions: Vec<SessionSummary>,
    pub applied: Vec<(String, i32)>,
}
impl Profile {
    pub fn applied(&self, key: &str) -> Option<i32> {
        self.applied.iter().find(|(k, _)| k == key).map(|(_, v)| *v)
    }
}

/// The learner's thresholds (Learner's constructor arguments).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Config {
    pub min_turns: i32,
    pub min_sessions: i32,
    pub min_voiced_min: f32,
    pub min_agreement: f32,
    pub keep_sessions: i32,
}
impl Default for Config {
    fn default() -> Self {
        Config { min_turns: 4, min_sessions: 3, min_voiced_min: 1.5, min_agreement: 0.6, keep_sessions: 20 }
    }
}

/// Learning.Learner.
#[derive(Clone, Debug)]
pub struct Learner {
    cfg: Config,
    turns: Vec<TurnSummary>,
    profile: Profile,
    pub history: Vec<Profile>,
    pub ledger: Vec<LedgerEvent>,
}

fn stat(xs: &[f32], scale: f32) -> Option<FeatureStat> {
    let m = median(xs)?;
    let d = mad(xs)?;
    let conf = max_f32(0.0, min_f32(1.0, min_f32(1.0, xs.len() as f32 / 12.0) * (1.0 / (1.0 + d / scale))));
    Some(FeatureStat { median: m, mad: d, n: xs.len() as i32, confidence: conf })
}

impl Learner {
    pub fn new(cfg: Config) -> Learner {
        Learner { cfg, turns: Vec::new(), profile: Profile::default(), history: Vec::new(), ledger: Vec::new() }
    }
    pub fn config(&self) -> Config {
        self.cfg
    }
    pub fn profile(&self) -> &Profile {
        &self.profile
    }
    pub fn pending_turns(&self) -> usize {
        self.turns.len()
    }

    pub fn restore(&mut self, p: Profile, h: Vec<Profile>, l: Vec<LedgerEvent>) {
        self.profile = p;
        self.history = h;
        self.ledger = l;
    }
    fn log(&mut self, at: i64, kind: &str, detail: String) {
        self.ledger.push(LedgerEvent { at_ms: at, kind: kind.into(), detail, revision: self.profile.revision });
        if self.ledger.len() > 500 {
            let cut = self.ledger.len() - 500;
            self.ledger.drain(..cut);
        }
    }
    fn keep_history(&mut self) {
        self.history.push(self.profile.clone());
        if self.history.len() > 30 {
            self.history.remove(0);
        }
    }

    pub fn observe(&mut self, t: TurnSummary) -> Decision {
        let what = format!(
            "{} s, voiced {}%, {} dB above the room",
            format_fixed((t.ms as f32 / 1000.0) as f64, 1),
            (t.voiced_ratio * 100.0) as i32,
            format_fixed(t.snr_db as f64, 0)
        );
        let d = t.decision;
        match d {
            Decision::Accept => {
                let at = t.at_ms;
                self.turns.push(t);
                self.log(at, "SAMPLE_ACCEPTED", what);
            }
            Decision::Hold => self.log(t.at_ms, "SAMPLE_HELD", format!("{what}; {}", t.reasons.join(", "))),
            Decision::Reject => self.log(t.at_ms, "SAMPLE_REJECTED", format!("{what}; {}", t.reasons.join(", "))),
        }
        d
    }

    /// The sitting is over: summarise it; promote to identity only when enough sessions agree.
    pub fn finish_session(&mut self, at_ms: i64) -> Option<SessionSummary> {
        if (self.turns.len() as i32) < self.cfg.min_turns {
            let n = self.turns.len();
            self.log(at_ms, "SESSION_FINISHED", format!("{n} usable turns: too few to learn from"));
            self.turns.clear();
            return None;
        }
        let (mut pitch, mut range, mut level, mut snr, mut rate, mut pauses, mut cen) = (vec![], vec![], vec![], vec![], vec![], vec![], vec![]);
        let mut voiced_ms = 0f64;
        for t in &self.turns {
            if let Some(v) = t.pitch_st {
                pitch.push(v);
            }
            if let Some(v) = t.pitch_range_st {
                range.push(v);
            }
            level.push(t.level_db);
            snr.push(t.snr_db);
            if let Some(v) = t.syllables_per_s {
                rate.push(v);
            }
            if let Some(v) = t.centroid_hz {
                cen.push(v);
            }
            for &p in &t.pauses_ms {
                pauses.push(p as f32);
            }
            voiced_ms += t.ms as f64 * t.voiced_ratio as f64;
        }
        let mut f = Features::new();
        let mut put = |k: Feature, s: Option<FeatureStat>| {
            if let Some(s) = s {
                f.insert(k, s);
            }
        };
        put(Feature::PitchSt, stat(&pitch, 2.0));
        put(Feature::PitchRangeSt, stat(&range, 3.0));
        put(Feature::LevelDb, stat(&level, 4.0));
        put(Feature::SnrDb, stat(&snr, 6.0));
        put(Feature::Rate, stat(&rate, 1.0));
        if let Some(p85) = quantile(&pauses, 0.85) {
            put(
                Feature::PauseP85Ms,
                Some(FeatureStat {
                    median: p85,
                    mad: mad(&pauses).unwrap_or(0.0),
                    n: pauses.len() as i32,
                    confidence: min_f32(1.0, pauses.len() as f32 / 10.0),
                }),
            );
        }
        put(Feature::CentroidHz, stat(&cen, 300.0));
        let s = SessionSummary { at_ms, turns: self.turns.len() as i32, voiced_min: voiced_ms as f32 / 60000.0, features: f };
        self.turns.clear();
        self.profile.sessions.push(s.clone());
        let keep = self.cfg.keep_sessions.max(0) as usize;
        if self.profile.sessions.len() > keep {
            let cut = self.profile.sessions.len() - keep;
            self.profile.sessions.drain(..cut);
        }
        self.log(at_ms, "SESSION_FINISHED", format!("{} turns, {} voiced minutes", s.turns, format_fixed(s.voiced_min as f64, 1)));
        self.drift(&s, at_ms);
        self.promote(at_ms);
        Some(s)
    }

    /// How much the sessions agree on a feature: the share within two spreads of their median.
    fn agreement(k: Feature, ss: &[SessionSummary]) -> f32 {
        let xs: Vec<f32> = ss.iter().filter_map(|s| s.features.get(&k).map(|x| x.median)).collect();
        if xs.len() < 2 {
            return 0.0;
        }
        let (m, d) = (median(&xs).unwrap_or(0.0), mad(&xs).unwrap_or(0.0));
        let spread = max_f32(d, k.scale() * 0.25);
        let c = xs.iter().filter(|&&x| (x - m).abs() <= 2.0 * spread).count();
        c as f32 / xs.len() as f32
    }

    fn promote(&mut self, at_ms: i64) {
        let all = &self.profile.sessions;
        let ss: Vec<SessionSummary> = all[all.len().saturating_sub(8)..].to_vec();
        let voiced: f64 = ss.iter().map(|s| s.voiced_min as f64).sum();
        let mut why: Vec<String> = Vec::new();
        if (ss.len() as i32) < self.cfg.min_sessions {
            why.push(format!("{} of {} sessions", ss.len(), self.cfg.min_sessions));
        }
        if voiced < self.cfg.min_voiced_min as f64 {
            why.push(format!("{} of {} voiced minutes", format_fixed(voiced, 1), format_fixed(self.cfg.min_voiced_min as f64, 1)));
        }
        let keys: Vec<Feature> = Feature::ALL
            .into_iter()
            .filter(|k| {
                let n = ss.iter().filter(|s| s.features.contains_key(k)).count() as i32;
                n >= self.cfg.min_sessions && Self::agreement(*k, &ss) >= self.cfg.min_agreement
            })
            .collect();
        if keys.is_empty() && why.is_empty() {
            why.push("the sessions do not agree yet".into());
        }
        if !why.is_empty() {
            self.log(at_ms, "PROMOTION_CANDIDATE", format!("not yet: {}", why.join(", ")));
            return;
        }
        let mut id = self.profile.identity.clone();
        let mut names = Vec::new();
        for k in keys {
            let xs: Vec<f32> = ss.iter().filter_map(|s| s.features.get(&k).map(|x| x.median)).collect();
            let conf = max_f32(0.0, min_f32(1.0, Self::agreement(k, &ss) * min_f32(1.0, xs.len() as f32 / 6.0)));
            id.insert(k, FeatureStat { median: median(&xs).unwrap_or(0.0), mad: mad(&xs).unwrap_or(0.0), n: xs.len() as i32, confidence: conf });
            names.push(k.name().to_lowercase());
        }
        self.keep_history();
        self.profile.revision += 1;
        self.profile.identity = id;
        let rev = self.profile.revision;
        self.log(at_ms, "IDENTITY_PROMOTED", format!("revision {rev}: {}", names.join(", ")));
    }

    /// A session far from identity is noted, never written over it.
    fn drift(&mut self, s: &SessionSummary, at_ms: i64) {
        let off: Vec<String> = self
            .profile
            .identity
            .iter()
            .filter(|(k, v)| s.features.get(k).is_some_and(|now| (now.median - v.median).abs() > 3.0 * max_f32(v.mad, k.scale() * 0.5)))
            .map(|(k, _)| k.name().to_lowercase())
            .collect();
        if !off.is_empty() {
            self.log(at_ms, "DRIFT_DETECTED", format!("{} differ from what was learned (a new room, a cold, another microphone?)", off.join(", ")));
        }
    }

    /// What learning suggests for taking turns with you; nothing applies until you approve it.
    pub fn proposals(&self) -> Vec<Proposal> {
        let mut out = Vec::new();
        if let Some(p) = self.profile.identity.get(&Feature::PauseP85Ms) {
            if p.confidence >= 0.5 {
                let v = 450.max(1400.min((p.median + 250.0) as i32)) / 10 * 10;
                if self.profile.applied("endSilenceMs") != Some(v) {
                    out.push(Proposal {
                        key: "endSilenceMs".into(),
                        value: v,
                        why: format!(
                            "Your pauses inside a sentence are up to about {} ms: she waits {v} ms before she answers, so she does not cut you off",
                            p.median as i32
                        ),
                    });
                }
            }
        }
        if let Some(s) = self.profile.identity.get(&Feature::SnrDb) {
            if s.confidence >= 0.5 {
                let v = 6.max(18.min((s.median * 0.5) as i32));
                if self.profile.applied("riseDb") != Some(v) {
                    out.push(Proposal {
                        key: "riseDb".into(),
                        value: v,
                        why: format!("You speak about {} dB above your room: she hears you start at {v} dB", s.median as i32),
                    });
                }
            }
        }
        out
    }

    pub fn approve(&mut self, key: &str, value: i32, at_ms: i64) {
        self.keep_history();
        match self.profile.applied.iter_mut().find(|(k, _)| k == key) {
            Some(e) => e.1 = value,
            None => self.profile.applied.push((key.to_string(), value)),
        }
        self.profile.revision += 1;
        self.log(at_ms, "PARAMETER_APPLIED", format!("{key} = {value} (approved)"));
    }

    pub fn rollback(&mut self, to_revision: i32, at_ms: i64) -> bool {
        let Some(i) = self.history.iter().rposition(|h| h.revision == to_revision) else { return false };
        let from = self.profile.revision;
        let mut p = self.history[i].clone();
        p.revision = from + 1;
        self.profile = p;
        self.history.truncate(i);
        let rev = self.profile.revision;
        self.log(at_ms, "ROLLBACK", format!("back to what revision {to_revision} knew (now revision {rev})"));
        true
    }

    pub fn reset(&mut self, at_ms: i64) {
        self.history.clear();
        self.turns.clear();
        self.profile = Profile { revision: self.profile.revision + 1, ..Profile::default() };
        self.log(at_ms, "RESET", "everything learned was removed".into());
    }
}
