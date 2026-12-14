//! kernel/bandit: a Beta(alpha, beta) belief per action and context, forgetting at lambda; Thompson sampling chooses, the
//! mean ranks. Mind.rank: the system's one Thompson sampling over the arms mind.outcome teaches.

use javacompat::{compare_f64, max_f64, min_f64, JavaRandom};
use std::collections::HashMap;

/// Arm: Beta(alpha, beta), lambda in (0, 1].
#[derive(Clone, Debug, PartialEq)]
pub struct Arm {
    pub alpha: f64,
    pub beta: f64,
    pub lambda: f64,
    pub n: i64,
}

impl Arm {
    /// new Arm(alpha, beta, lambda); an error unless lambda is in (0, 1].
    pub fn new(alpha: f64, beta: f64, lambda: f64) -> Result<Arm, String> {
        if !(lambda > 0.0 && lambda <= 1.0) {
            return Err("lambda must be in (0,1]".into());
        }
        Ok(Arm { alpha, beta, lambda, n: 0 })
    }
    /// reward in [0, 1]; the belief never becomes more certain than knowing nothing (floor 1e-3).
    pub fn update(&mut self, reward: f64) {
        let r = max_f64(0.0, min_f64(1.0, reward));
        self.alpha = self.lambda * self.alpha + r;
        self.beta = self.lambda * self.beta + (1.0 - r);
        if self.alpha < 1e-3 {
            self.alpha = 1e-3;
        }
        if self.beta < 1e-3 {
            self.beta = 1e-3;
        }
        self.n += 1;
    }
    pub fn mean(&self) -> f64 {
        self.alpha / (self.alpha + self.beta)
    }
    pub fn sample(&self, rnd: &mut JavaRandom) -> f64 {
        let x = gamma(self.alpha, rnd);
        let y = gamma(self.beta, rnd);
        if x + y == 0.0 {
            0.5
        } else {
            x / (x + y)
        }
    }
}

/// Arm.gamma: Marsaglia-Tsang; a shape below 1 uses the boost x * U^(1/shape).
pub fn gamma(shape: f64, rnd: &mut JavaRandom) -> f64 {
    if shape < 1.0 {
        return gamma(shape + 1.0, rnd) * rnd.next_double().powf(1.0 / shape);
    }
    let d = shape - 1.0 / 3.0;
    let c = 1.0 / (9.0 * d).sqrt();
    loop {
        let (mut x, mut v);
        loop {
            x = rnd.next_gaussian();
            v = 1.0 + c * x;
            if v > 0.0 {
                break;
            }
        }
        v = v * v * v;
        let u = rnd.next_double();
        if u < 1.0 - 0.0331 * x * x * x * x {
            return d * v;
        }
        if u.ln() < 0.5 * x * x + d * (1.0 - v + v.ln()) {
            return d * v;
        }
    }
}

/// Ranker: one Arm per action and context bucket.
#[derive(Clone, Debug)]
pub struct Ranker {
    arms: HashMap<String, Arm>,
    lambda: f64,
}

impl Ranker {
    pub fn new(lambda: f64) -> Result<Ranker, String> {
        Arm::new(1.0, 1.0, lambda)?;
        Ok(Ranker { arms: HashMap::new(), lambda })
    }
    pub fn key(action: &str, ctx: Option<&str>) -> String {
        format!("{action}|{}", ctx.unwrap_or(""))
    }
    /// The arm for action and ctx, made from the prior Beta(1, 1) when new.
    pub fn arm(&mut self, action: &str, ctx: Option<&str>) -> &mut Arm {
        let lambda = self.lambda;
        self.arms.entry(Self::key(action, ctx)).or_insert(Arm { alpha: 1.0, beta: 1.0, lambda, n: 0 })
    }
    pub fn update(&mut self, action: &str, ctx: Option<&str>, reward: f64) {
        self.arm(action, ctx).update(reward);
    }
    /// Thompson sampling: the candidate whose sampled success is highest (None when there is none).
    pub fn choose(&mut self, candidates: &[String], ctx: Option<&str>, rnd: &mut JavaRandom) -> Option<String> {
        let mut best = None;
        let mut top = -1.0;
        for a in candidates {
            let s = self.arm(a, ctx).sample(rnd);
            if s > top {
                top = s;
                best = Some(a.clone());
            }
        }
        best
    }
    /// Candidates by believed success, best first (stable, like List.sort).
    pub fn rank(&mut self, candidates: &[String], ctx: Option<&str>) -> Vec<String> {
        let means: Vec<f64> = candidates.iter().map(|a| self.arm(a, ctx).mean()).collect();
        let mut idx: Vec<usize> = (0..candidates.len()).collect();
        idx.sort_by(|&a, &b| compare_f64(means[b], means[a]));
        idx.into_iter().map(|i| candidates[i].clone()).collect()
    }
    pub fn arms(&self) -> &HashMap<String, Arm> {
        &self.arms
    }
}

/// Mind.LAMBDA.
pub const MIND_LAMBDA: f64 = 0.98;

/// A stored arm row: alpha, beta, n.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct StoredArm {
    pub alpha: f64,
    pub beta: f64,
    pub n: i64,
}

/// One ranked action of mind.rank: the sampled p, the rounded mean, and how many outcomes taught it.
#[derive(Clone, Debug, PartialEq)]
pub struct Ranked {
    pub action: String,
    pub p: f64,
    pub mean: f64,
    pub n: i64,
}

/// Mind.rank: {learner?, actions (1..32), ctx?, prior?} for caller. actions are already String.valueOf'd; prior is the
/// two numbers given, if any. stored looks up the arm "learner:action|ctx". The highest sample first.
pub fn mind_rank(
    learner: Option<&str>,
    caller: &str,
    actions: &[String],
    ctx: Option<&str>,
    prior: Option<(f64, f64)>,
    mut stored: impl FnMut(&str) -> Option<StoredArm>,
    rnd: &mut JavaRandom,
) -> Result<Vec<Ranked>, String> {
    let learner = learner.unwrap_or(caller);
    let c = javacompat::clip_utf16(ctx.unwrap_or(""), 64);
    if learner != caller && caller != "core" {
        return Err("a learner ranks only its own arms".into());
    }
    if actions.is_empty() || actions.len() > 32 {
        return Err("actions: 1 to 32 names".into());
    }
    let (pa, pb) = prior.map_or((1.0, 1.0), |(a, b)| (max_f64(1e-3, a), max_f64(1e-3, b)));
    let mut out = Vec::new();
    for a in actions {
        let action = javacompat::clip_utf16(a, 120);
        if action.is_empty() {
            continue;
        }
        let row = stored(&format!("{learner}:{action}|{c}"));
        let arm = match row {
            Some(s) => Arm { alpha: s.alpha, beta: s.beta, lambda: MIND_LAMBDA, n: 0 },
            None => Arm { alpha: pa, beta: pb, lambda: MIND_LAMBDA, n: 0 },
        };
        let p = arm.sample(rnd);
        out.push(Ranked { action: action.to_string(), p, mean: javacompat::round_f64(arm.mean() * 1000.0) as f64 / 1000.0, n: row.map_or(0, |s| s.n) });
    }
    out.sort_by(|x, y| compare_f64(y.p, x.p));
    Ok(out)
}

/// Mind.updateArm's arithmetic: the stored arm (or the prior) after one reward, and its mean.
pub fn mind_update(row: Option<StoredArm>, reward: f64) -> (StoredArm, f64) {
    let mut arm = match row {
        Some(s) => Arm { alpha: s.alpha, beta: s.beta, lambda: MIND_LAMBDA, n: 0 },
        None => Arm { alpha: 1.0, beta: 1.0, lambda: MIND_LAMBDA, n: 0 },
    };
    arm.update(reward);
    let n = row.map_or(1, |s| s.n + 1);
    (StoredArm { alpha: arm.alpha, beta: arm.beta, n }, arm.mean())
}
