//! The plan: which run comes next, given everything measured so far, and the decision when nothing is missing.
//!
//! The planner is replayed from the start every time. It asks for a run by its content; a run that is already measured
//! answers at once, the first one that is not stops the replay and is handed out. So the caller keeps nothing but the
//! results, a stopped search goes on where it was, and the same results always give the same decision.
//!
//! Method:
//! 1. where: every placement (GPU, CPU core groups, a split, what is known for this chip and what was measured here
//!    before) with one short run. A placement far behind the best one stops there (a race, as in Hyperband and irace).
//! 2. how, for what is left, one setting after the other: flash attention with a long chat (it decides between 10 times
//!    slower and not), then threads, then ubatch. llama.cpp takes writing threads and reading threads apart (-t, -tb), so
//!    one run over the thread counts finds both. One llama-bench run measures many values of these with the model
//!    loaded once: it loads the model again only when a model option changes (llama-bench.cpp, equal_mparams).
//! 3. sure: the best ones and the owner's own settings again, three times each. A setup wins when it is at least 3 %
//!    faster and the difference is three times its own error; when that is not clear, the two are measured again.
//!
//! Between values that measure the same, the one with fewer threads or a smaller batch is taken: less heat and memory.

use crate::bench::{Row, Speed};
use crate::phone::{chip, published, table_layers, Phone};
use crate::set::{bin_name, cores_text, mask, Place, Set};
use serde_json::{json, Map, Value};
use std::collections::HashMap;

/// a placement slower than this many times the best one is not looked at further
const RACE: f64 = 1.6;
/// closer than this is the same speed
const SAME: f64 = 0.02;
/// what a change of the owner's settings has to gain
const WORTH: f64 = 0.03;
/// how many times its own error a difference has to be
const SURE: f64 = 3.0;
const DEPTH: u32 = 2048;

/// how much one run reads and writes, with how much chat already in the context, how many times
#[derive(Clone, Copy)]
struct Shape {
    p: u32,
    n: u32,
    empty: bool,
    deep: bool,
    reps: u32,
}
const PROBE: Shape = Shape { p: 128, n: 32, empty: true, deep: false, reps: 1 };
const FULL: Shape = Shape { p: 512, n: 64, empty: true, deep: true, reps: 1 };
const THREADS: Shape = Shape { p: 256, n: 48, empty: true, deep: false, reps: 2 };

#[derive(Clone, Default)]
struct Vary {
    cores: Vec<Vec<u32>>,
    t: Vec<u32>,
    ub: Vec<u32>,
    b: Vec<u32>,
    fa: Vec<bool>,
    poll: Vec<u32>,
}

#[derive(Clone)]
pub struct Run {
    pub id: String,
    step: u8,
    what: String,
    set: Set,
    args: String,
    combos: Vec<Set>,
    shape: Shape,
}

#[derive(Clone, Default)]
struct Got {
    rows: Vec<Row>,
    err: String,
    hot: bool,
    temp: f64,
}

/// one setup and what it measured
#[derive(Clone)]
pub struct Cell {
    pub set: Set,
    pub speed: Speed,
    err: String,
    what: String,
    step: u8,
}

pub struct Done {
    pub verdict: &'static str,
    pub why: String,
    pub gain: f64,
    pub best: Option<Cell>,
    pub now: Option<Cell>,
    pub choices: Vec<Cell>,
}
type Step<T> = Result<T, Box<Run>>;

pub struct Planner {
    goal: String,
    full: bool,
    more: bool,
    phone: Phone,
    layers: u32,
    moe: bool,
    file: String,
    now: Set,
    published: Option<(String, Set)>,
    known: Vec<(String, Set)>,
    got: HashMap<String, Got>,
    pub table: Vec<Cell>,
    asked: usize,
}

fn list(v: &[u32]) -> String {
    v.iter().map(u32::to_string).collect::<Vec<_>>().join(",")
}
fn uniq(mut v: Vec<u32>) -> Vec<u32> {
    v.retain(|x| *x > 0);
    v.sort_unstable();
    v.dedup();
    v
}
/// the first of the values (they go up) that is as fast as the fastest
fn least(v: &[(u32, f64)]) -> Option<u32> {
    let top = v.iter().map(|x| x.1).fold(0.0, f64::max);
    v.iter().find(|x| x.1 > 0.0 && x.1 >= top * (1.0 - SAME)).map(|x| x.0)
}

impl Planner {
    pub fn new(a: &Map<String, Value>) -> Planner {
        let empty = Map::new();
        let o = |k: &str| a.get(k).and_then(Value::as_object).unwrap_or(&empty);
        let yes = |k: &str| a.get(k).and_then(Value::as_bool).unwrap_or(false);
        let phone = Phone::read(o("phone"));
        let now = Set::read(o("now"));
        let model = o("model");
        let got = o("runs")
            .iter()
            .map(|(id, r)| {
                let g = Got {
                    rows: r.get("rows").and_then(Value::as_array).into_iter().flatten().filter_map(Row::of).collect(),
                    err: r.get("err").and_then(Value::as_str).unwrap_or("").into(),
                    hot: r.get("hot").and_then(Value::as_bool).unwrap_or(false),
                    temp: r.get("temp").and_then(Value::as_f64).unwrap_or(0.0),
                };
                (id.clone(), g)
            })
            .collect();
        let named = |v: &Value| v.get("name").and_then(Value::as_str).unwrap_or("").to_string();
        Planner {
            goal: a.get("goal").and_then(Value::as_str).unwrap_or("all").into(),
            full: yes("full"),
            more: yes("more"),
            layers: crate::set::num(model.get("layers")).filter(|l| *l > 0).unwrap_or(32),
            moe: crate::set::num(model.get("experts")).unwrap_or(0) > 1,
            file: model.get("file").and_then(Value::as_str).unwrap_or("").into(),
            published: a.get("chip").and_then(Value::as_str).and_then(chip).and_then(|p| Some((named(&p), published(&p, &phone, &now)?))),
            known: a
                .get("known")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|k| Some((named(k), Set::read(k.get("set")?.as_object()?))))
                .collect(),
            phone,
            now,
            got,
            table: vec![],
            asked: 0,
        }
    }

    fn make(&self, step: u8, what: &str, base: &Set, vary: &Vary, shape: Shape, again: u32) -> Run {
        let mut combos = vec![base.clone()];
        fn each<T: Clone>(c: &mut Vec<Set>, vals: &[T], put: impl Fn(&mut Set, T)) {
            if !vals.is_empty() {
                *c = c
                    .iter()
                    .flat_map(|s| {
                        vals.iter().map(|v| {
                            let mut s = s.clone();
                            put(&mut s, v.clone());
                            s
                        })
                    })
                    .collect();
            }
        }
        each(&mut combos, &vary.fa, |s, v| s.fa = Some(v));
        each(&mut combos, &vary.b, |s, v| s.b = v);
        each(&mut combos, &vary.ub, |s, v| s.ub = v);
        each(&mut combos, &vary.poll, |s, v| s.poll = Some(v));
        each(&mut combos, &vary.t, |s, v| {
            s.threads = v;
            s.tb = 0;
        });
        each(&mut combos, &vary.cores, |s, v| s.cores = v);
        // more threads than cores only wait for each other
        combos.retain(|s| vary.cores.is_empty() || s.threads as usize <= s.cores.len());
        let mut a = base.fixed_args();
        let held: Vec<&Vec<u32>> = if vary.cores.is_empty() { vec![&base.cores] } else { vary.cores.iter().collect() };
        if held.iter().any(|c| !c.is_empty()) {
            a.push(format!("-C {}", held.iter().map(|c| format!("0x{:X}", mask(c))).collect::<Vec<_>>().join(",")));
        }
        a.push(format!("-t {}", list(&if vary.t.is_empty() { uniq(vec![base.threads, base.read_threads()]) } else { vary.t.clone() })));
        let mut opt = |flag: &str, vals: &[u32], own: u32| {
            if !vals.is_empty() {
                a.push(format!("{flag} {}", list(vals)));
            } else if own > 0 {
                a.push(format!("{flag} {own}"));
            }
        };
        opt("-b", &vary.b, base.b);
        opt("-ub", &vary.ub, base.ub);
        if !vary.poll.is_empty() {
            a.push(format!("--poll {}", list(&vary.poll)));
        } else if let Some(p) = base.poll {
            a.push(format!("--poll {p}"));
        }
        if !vary.fa.is_empty() {
            a.push(format!("-fa {}", list(&vary.fa.iter().map(|f| *f as u32).collect::<Vec<_>>())));
        } else if let Some(f) = base.flash() {
            a.push(format!("-fa {}", f as u32));
        }
        if self.goal == "read" {
            a.push("-embd 1".into());
        }
        let d = [(shape.empty, 0), (shape.deep, DEPTH)].iter().filter(|x| x.0).map(|x| x.1).collect::<Vec<_>>();
        a.push(format!("-p {} -n {} -d {} -r {}", shape.p, shape.n, list(&d), shape.reps));
        let args = a.join(" ");
        let mut id = args.clone();
        for (k, v) in [("sme", &base.sme), ("bin", &base.bin)] {
            if !v.is_empty() {
                id += &format!(" {k}={v}");
            }
        }
        for (k, v) in &base.env {
            id += &format!(" {k}={v}");
        }
        if again > 1 {
            id += &format!(" #{again}");
        }
        Run { id, step, what: what.into(), set: base.clone(), args, combos, shape }
    }

    /// what one combination measured, from the rows of its run; empty when its rows are not there
    fn pick(s: &Set, g: &Got, shape: Shape) -> Speed {
        let row = |t: u32, reads: bool, depth: u32| {
            g.rows.iter().find(|r| {
                r.reads == reads
                    && r.depth == depth
                    && r.t == t
                    && (r.mask == 0 || s.cores.is_empty() || r.mask == mask(&s.cores))
                    && (s.ub == 0 || r.ub == s.ub)
                    && (s.b == 0 || r.b == s.b)
                    && (s.poll.is_none() || s.poll == Some(r.poll))
                    && (s.flash().is_none() || r.fa.is_none() || r.fa == s.flash())
            })
        };
        let mut have: Vec<(&Row, bool)> = vec![];
        for (on, depth) in [(shape.empty, 0), (shape.deep, DEPTH)] {
            if on && shape.p > 0 {
                have.extend(row(s.read_threads(), true, depth).map(|r| (r, depth > 0)));
            }
            if on && shape.n > 0 {
                have.extend(row(s.threads, false, depth).map(|r| (r, depth > 0)));
            }
        }
        let mut v = Speed::from(&have);
        // half a measurement is not one
        let want = (shape.empty as usize + shape.deep as usize) * ((shape.p > 0) as usize + (shape.n > 0) as usize);
        if have.len() < want {
            v = Speed::default();
        }
        v.hot = g.hot;
        v.temp = g.temp;
        v
    }

    fn ask(&mut self, r: Run) -> Step<(Run, Got)> {
        match self.got.get(&r.id) {
            Some(g) => {
                self.asked += 1;
                Ok((r, g.clone()))
            }
            None => Err(Box::new(r)),
        }
    }

    fn measure(&mut self, step: u8, what: &str, base: &Set, vary: &Vary, shape: Shape, again: u32) -> Step<Vec<Cell>> {
        let (r, g) = self.ask(self.make(step, what, base, vary, shape, again))?;
        let mut out = vec![];
        for s in &r.combos {
            let (mut speed, mut err) = (Self::pick(s, &g, shape), g.err.clone());
            let bad = |v: &Speed| (shape.p > 0 && v.pp <= 0.0) || (shape.n > 0 && v.tg <= 0.0);
            // llama-bench stops at the first value it cannot run: the ones behind it get a run of their own
            if bad(&speed) && r.combos.len() > 1 && !g.rows.is_empty() {
                let (_, own) = self.ask(self.make(step, what, s, &Vary::default(), shape, again))?;
                speed = Self::pick(s, &own, shape);
                err = own.err;
            }
            if bad(&speed) {
                if err.is_empty() {
                    err = "no result: this setup did not run on this build".into();
                }
            } else {
                err = String::new();
            }
            let c = Cell { set: s.clone(), speed, err, what: what.into(), step };
            self.table.push(c.clone());
            out.push(c);
        }
        Ok(out)
    }

    /// a placement: what the settings tuned after it do not change
    fn spot(s: &Set) -> String {
        {
            // on the GPU the cores are tuned after it too
            let cores = if s.place == Place::Gpu { 0 } else { mask(&s.cores) };
            format!("{} {cores} {} {:?}", s.fixed_args().join(" "), s.bin, s.env)
        }
    }
    fn places(&self) -> Vec<(String, Set)> {
        let mut v = vec![("Your settings now".to_string(), self.now.clone())];
        if let Some((n, s)) = &self.published {
            v.push((format!("Published for {n}"), s.clone()));
        }
        v.extend(self.known.iter().map(|(n, s)| (if n.is_empty() { "Measured here before".into() } else { n.clone() }, s.clone())));
        let keep = Set { ctk: self.now.ctk.clone(), ..Set::default() };
        let groups = self.phone.groups();
        for g in &groups {
            // the same cores without a mask, for all of them: the scheduler may move the threads
            let cores = if g.len() == self.phone.cpus.len() { vec![] } else { g.clone() };
            v.push(("CPU".into(), Set { place: Place::Cpu, ngl: 0, threads: g.len() as u32, cores, ..keep.clone() }));
        }
        if self.phone.cpus.is_empty() {
            v.push(("CPU".into(), Set { place: Place::Cpu, ngl: 0, ..keep.clone() }));
        }
        if self.phone.gpu {
            let big = groups.first().cloned().unwrap_or_default();
            let threads = if big.is_empty() { 4 } else { big.len().min(4) as u32 };
            v.push(("GPU".into(), Set { threads, cores: big.clone(), ..keep.clone() }));
            if self.layers > 1 {
                let ngl = table_layers(&self.file, self.moe, self.layers).unwrap_or((self.layers / 2).max(1));
                v.push(("CPU+GPU".into(), Set { place: Place::Split, ngl, threads: if big.is_empty() { 4 } else { big.len() as u32 }, cores: big, ..keep }));
            }
        }
        let mut seen: Vec<String> = vec![];
        v.retain(|(_, s)| {
            let k = Self::spot(s);
            !seen.contains(&k) && {
                seen.push(k);
                true
            }
        });
        v
    }

    fn cores_in(&self, s: &Set) -> u32 {
        (if s.cores.is_empty() { self.phone.cpus.len() } else { s.cores.len() }) as u32
    }
    fn ladder(&self, s: &Set) -> Vec<u32> {
        let n = self.cores_in(s);
        if n == 0 {
            return uniq(vec![2, 4, s.threads]);
        }
        let v = if !s.place.on_cpu() {
            (1..=n.min(4)).collect()
        } else if n <= 4 {
            (2..=n.max(2)).collect()
        } else {
            vec![n / 2, n * 3 / 4, n - 1, n]
        };
        uniq(v)
    }
    fn ubs(&self) -> Vec<u32> {
        let mut u = vec![128, 256, 512];
        if self.phone.xclipse {
            u.insert(0, 64);
        }
        u
    }

    /// writing and reading threads, from one run over the counts
    fn threads(&mut self, step: u8, s: &Set, counts: Vec<u32>) -> Step<Option<(u32, u32)>> {
        let c = self.measure(step, "Threads", s, &Vary { t: counts, ..Vary::default() }, THREADS, 1)?;
        let by = |f: fn(&Speed) -> f64| c.iter().filter(|x| x.err.is_empty()).map(|x| (x.set.threads, f(&x.speed))).collect::<Vec<_>>();
        Ok(least(&by(|v| v.tg)).zip(least(&by(|v| v.pp))))
    }

    /// the CPU's part of a GPU run: which cores hold its threads, and how many
    fn helpers(&mut self, s: &mut Set) -> Step<()> {
        let mut cores: Vec<Vec<u32>> = self.phone.groups().into_iter().filter(|g| g.len() <= 4).collect();
        if !s.cores.is_empty() && !cores.contains(&s.cores) {
            cores.push(s.cores.clone());
        }
        let t = if cores.is_empty() { self.ladder(s) } else { (1..=cores.iter().map(Vec::len).max().unwrap_or(4).min(4) as u32).collect() };
        let c = self.measure(2, "Threads and cores", s, &Vary { t, cores, ..Vary::default() }, THREADS, 1)?;
        // reading and writing share the cores, so a core group is worth its best of both
        let turn = |x: &Cell| x.speed.turn();
        let best = c.iter().map(turn).fold(f64::INFINITY, f64::min);
        // between equals: the cores published for this chip (measured with more care than one run here), then the fewest
        let chip = self.published.as_ref().map(|p| (p.1.cores.clone(), p.1.threads));
        let ok = c
            .iter()
            .filter(|x| x.speed.ran() && turn(x) <= best * (1.0 + SAME))
            .min_by_key(|x| (chip.as_ref() != Some(&(x.set.cores.clone(), x.set.threads)), x.set.threads, x.set.cores.len()));
        if let Some(x) = ok {
            s.threads = x.set.threads;
            s.cores = x.set.cores.clone();
            s.tb = 0;
        }
        Ok(())
    }

    /// one placement's own best: flash attention (and SME2), threads, ubatch
    fn tune(&mut self, base: &Set) -> Step<Option<Cell>> {
        let mut base = base.clone();
        base.tb = 0;
        let smes = if self.phone.sme && base.place.on_cpu() && base.sme.is_empty() { vec![String::new(), "off".into()] } else { vec![base.sme.clone()] };
        let fa = if base.quantized() { vec![] } else { vec![false, true] };
        let mut cells = vec![];
        for sme in smes {
            cells.extend(self.measure(2, "Flash attention", &Set { sme, fa: None, ..base.clone() }, &Vary { fa: fa.clone(), ..Vary::default() }, FULL, 1)?);
        }
        rank(&mut cells);
        let Some(mut best) = cells.into_iter().next().filter(|c| c.speed.ran()) else { return Ok(None) };
        if best.set.place == Place::Gpu {
            self.helpers(&mut best.set)?;
        } else {
            let counts = self.ladder(&best.set);
            if counts.len() > 1 {
                if let Some((w, r)) = self.threads(2, &best.set.clone(), counts)? {
                    best.set.threads = w;
                    best.set.tb = if r == w { 0 } else { r };
                }
            }
        }
        // ubatch changes only the reading; with a long chat in it on the GPU, where that is quick and where it matters
        let shape = Shape { n: 0, deep: best.set.place == Place::Gpu, ..FULL };
        let ubs = self.ubs();
        let reader = Set { threads: best.set.read_threads(), tb: 0, ..best.set.clone() };
        let c = self.measure(2, "Ubatch", &reader, &Vary { ub: ubs, ..Vary::default() }, shape, 1)?;
        let reads = c
            .iter()
            .filter(|x| x.err.is_empty())
            .map(|x| (x.set.ub, 2.0 / (1.0 / x.speed.pp + 1.0 / if x.speed.pp2 > 0.0 { x.speed.pp2 } else { x.speed.pp })))
            .collect::<Vec<_>>();
        if let Some(u) = least(&reads) {
            best.set.ub = u;
        }
        Ok(Some(best))
    }

    /// the owner's "More options": batch and polling, priority, strict cores, and the splits of the best placement
    fn extras(&mut self, best: &mut Cell) -> Step<Vec<Cell>> {
        let c = self.measure(
            2,
            "Batch and polling",
            &best.set.clone(),
            &Vary { b: vec![1024, 2048], poll: vec![0, 50, 100], ..Vary::default() },
            Shape { deep: false, ..FULL },
            1,
        )?;
        let turn = |c: &[Cell], b: u32, p: u32| c.iter().find(|x| x.set.b == b && x.set.poll == Some(p)).map_or(f64::INFINITY, |x| x.speed.turn());
        let usual = turn(&c, 2048, 50);
        if let Some(x) = c.iter().filter(|x| x.speed.ran()).min_by(|a, b| a.speed.turn().total_cmp(&b.speed.turn())) {
            if x.speed.turn() < usual * (1.0 - WORTH) {
                best.set.b = x.set.b;
                best.set.poll = x.set.poll;
            }
        }
        let mut other: Vec<Set> = vec![Set { prio: 2, ..best.set.clone() }];
        if best.set.place.on_cpu() && !best.set.cores.is_empty() {
            other.push(Set { strict: true, ..best.set.clone() });
        }
        let l = self.layers;
        if best.set.place == Place::Gpu {
            other.push(Set { place: Place::GpuFfn, ..best.set.clone() });
            other.push(Set { place: Place::GpuAttn, ..best.set.clone() });
        }
        if best.set.place == Place::Split {
            other.extend([l / 4, l / 2, l * 3 / 4].into_iter().filter(|n| *n > 0 && *n != best.set.ngl).map(|ngl| Set { ngl, ..best.set.clone() }));
        }
        if self.moe && best.set.place != Place::Cpu {
            other.extend([l, l * 3 / 4, l / 2].into_iter().filter(|n| *n > 0).map(|n| Set { ncmoe: Some(n), ..best.set.clone() }));
            other.push(Set { ncmoe: Some(l), nommap: true, ..best.set.clone() });
        }
        let mut out = vec![];
        for s in other {
            out.extend(self.measure(2, "More options", &s, &Vary::default(), FULL, 1)?);
        }
        out.retain(|c| c.speed.ran());
        Ok(out)
    }

    fn all(&mut self) -> Step<Done> {
        let mut found: Vec<Cell> = vec![];
        for (name, s) in self.places() {
            let both = s.place != Place::Cpu && !s.quantized();
            let s = if both { Set { fa: None, ..s } } else { s };
            let mut c = self.measure(1, &name, &s, &Vary { fa: if both { vec![false, true] } else { vec![] }, ..Vary::default() }, PROBE, 1)?;
            rank(&mut c);
            found.extend(c.into_iter().next().filter(|c| c.speed.ran()));
        }
        rank(&mut found);
        let Some(top) = found.first().map(|c| c.speed.turn()) else {
            let why = self.table.iter().find(|c| !c.err.is_empty()).map_or(String::new(), |c| c.err.clone());
            return Ok(Done { verdict: "none", why, gain: 0.0, best: None, now: None, choices: vec![] });
        };
        if !self.full {
            found.retain(|c| c.speed.turn() <= top * RACE);
            found.truncate(2);
        }
        let mut last: Vec<Cell> = vec![];
        for c in found {
            last.extend(self.tune(&c.set)?);
        }
        rank(&mut last);
        if self.more && !last.is_empty() {
            let mut best = last.remove(0);
            let more = self.extras(&mut best)?;
            last.insert(0, best);
            last.extend(more);
            rank(&mut last);
        }
        // the page's settings and each good one, on both llama.cpps when there are two: neither is faster everywhere
        let both = self.phone.bins.len() > 1;
        last.truncate(if both { 2 } else { 3 });
        let sure = Shape { reps: 3, ..FULL };
        let own = self.now.clone();
        let mut now = self.measure(3, "Your settings now", &own, &Vary::default(), sure, 1)?.remove(0);
        let mut end: Vec<Cell> = vec![];
        let mut seen = vec![own.key()];
        for c in last {
            for bin in if both { vec!["build", "package"] } else { vec![""] } {
                let s = Set { bin: if bin.is_empty() { c.set.bin.clone() } else { bin.into() }, ..c.set.clone() };
                if seen.contains(&s.key()) {
                    continue;
                }
                seen.push(s.key());
                end.extend(self.measure(3, "Confirm", &s, &Vary::default(), sure, 1)?);
            }
        }
        rank(&mut end);
        if now.speed.ran() && end.first().is_some_and(|b| b.speed.ran()) {
            // not clear yet: the two again, one after the other, so both meet the same phone
            for round in 2..=3 {
                if !unclear(&now.speed, &end[0].speed) {
                    break;
                }
                let s = end[0].set.clone();
                let b = self.measure(3, "Confirm again", &s, &Vary::default(), sure, round)?.remove(0);
                let n = self.measure(3, "Your settings again", &own, &Vary::default(), sure, round)?.remove(0);
                if b.speed.ran() {
                    end[0].speed = end[0].speed.with(&b.speed);
                }
                if n.speed.ran() {
                    now.speed = now.speed.with(&n.speed);
                }
                rank(&mut end);
            }
        }
        Ok(self.decide(now, end))
    }

    fn decide(&self, now: Cell, end: Vec<Cell>) -> Done {
        let ran = now.speed.ran();
        let best = end.iter().find(|c| c.speed.ran()).cloned();
        let mut choices: Vec<Cell> = end.into_iter().filter(|c| c.speed.ran()).collect();
        let mut seen: Vec<String> = choices.iter().map(|c| Set { bin: String::new(), ..c.set.clone() }.key()).collect();
        let mut rest: Vec<Cell> = self.table.iter().filter(|c| c.step == 2 && c.speed.ran() && c.speed.pp2 > 0.0).cloned().collect();
        rank(&mut rest);
        for c in rest {
            let k = Set { bin: String::new(), ..c.set.clone() }.key();
            if !seen.contains(&k) {
                seen.push(k);
                choices.push(c);
            }
        }
        choices.truncate(12);
        let Some(b) = best else {
            let why = if ran { "Nothing else that ran is a different setup from yours.".into() } else { now.err.clone() };
            return Done { verdict: if ran { "kept" } else { "none" }, why, gain: 0.0, best: None, now: ran.then_some(now), choices };
        };
        if !ran {
            let why = format!("Your settings now did not run: {}", now.err);
            return Done { verdict: "faster", why, gain: 0.0, best: Some(b), now: None, choices };
        }
        let gain = now.speed.turn() / b.speed.turn() - 1.0;
        let (verdict, why) = if gain < WORTH {
            ("kept", "Your settings are already as fast as anything tried.".to_string())
        } else if unclear(&now.speed, &b.speed) {
            ("kept", format!("The best one measured {:.0} % faster, but the runs differ by as much: not sure enough to change anything.", gain * 100.0))
        } else {
            ("faster", format!("A typical turn is {:.0} % faster.", gain * 100.0))
        };
        Done { verdict, why, gain, best: Some(b), now: Some(now), choices }
    }

    /// only the thread counts of the settings now
    fn only_threads(&mut self) -> Step<Done> {
        let n = self.cores_in(&self.now).max(1);
        let counts: Vec<u32> = [1, 2, 3, 4, 6, 8, 10, 12].into_iter().filter(|t| *t <= if n == 1 { 8 } else { n }).collect();
        let s = self.now.clone();
        let t = self.threads(1, &s, counts)?;
        let pick = |t: u32| self.table.iter().find(|c| c.set.threads == t).map(|c| c.speed).unwrap_or_default();
        Ok(match t {
            Some((w, r)) => {
                let speed = Speed { pp: pick(r).pp, tg: pick(w).tg, ..pick(w) };
                let set = Set { threads: w, tb: if r == w { 0 } else { r }, ..s };
                let best = Cell { set, speed, err: String::new(), what: "Threads".into(), step: 1 };
                Done {
                    verdict: "faster",
                    why: format!("Writing is fastest with {w} threads, reading with {r}."),
                    gain: 0.0,
                    choices: vec![best.clone()],
                    best: Some(best),
                    now: None,
                }
            }
            None => self.nothing(),
        })
    }
    fn nothing(&self) -> Done {
        let why = self.table.iter().find(|c| !c.err.is_empty()).map_or("No test ran.".into(), |c| c.err.clone());
        Done { verdict: "none", why, gain: 0.0, best: None, now: None, choices: vec![] }
    }
    /// the settings now, measured once
    fn speed(&mut self) -> Step<Done> {
        let s = self.now.clone();
        let c = self.measure(1, "Speed test", &s, &Vary::default(), Shape { reps: 2, ..FULL }, 1)?.remove(0);
        Ok(if c.speed.ran() { Done { verdict: "measured", why: String::new(), gain: 0.0, choices: vec![], best: None, now: Some(c) } } else { self.nothing() })
    }
    /// a model that only reads (embeddings): where, then ubatch
    fn read(&mut self) -> Step<Done> {
        const READ: Shape = Shape { p: 512, n: 0, empty: true, deep: false, reps: 2 };
        let base = Set { b: 2048, ub: 2048, ..Set::default() };
        let mut places = vec![];
        for (_, ids) in self.phone.clusters().into_iter().rev().chain([(0, self.phone.big())]) {
            for t in uniq(vec![ids.len() as u32, ids.len() as u32 / 2]).into_iter().rev() {
                places.push(Set { place: Place::Cpu, ngl: 0, threads: t, cores: ids.clone(), ..base.clone() });
            }
        }
        if places.is_empty() {
            places.push(Set { place: Place::Cpu, ngl: 0, ..base.clone() });
        }
        if self.phone.gpu {
            places.push(Set { threads: 2, cores: self.phone.clusters().pop().map(|c| c.1).unwrap_or_default(), ..base });
        }
        let mut seen = vec![];
        places.retain(|s| {
            !seen.contains(&s.key()) && {
                seen.push(s.key());
                true
            }
        });
        let mut c = vec![];
        for s in places {
            c.extend(self.measure(1, "Search model", &s, &Vary::default(), READ, 1)?);
        }
        c.retain(|x| x.speed.pp > 0.0);
        c.sort_by(|a, b| b.speed.pp.total_cmp(&a.speed.pp));
        let Some(top) = c.first().cloned() else { return Ok(self.nothing()) };
        c.extend(
            self.measure(2, "Search model", &top.set, &Vary { ub: vec![512, 1024], ..Vary::default() }, READ, 1)?.into_iter().filter(|x| x.speed.pp > 0.0),
        );
        c.sort_by(|a, b| b.speed.pp.total_cmp(&a.speed.pp));
        Ok(Done { verdict: "faster", why: String::new(), gain: 0.0, best: c.first().cloned(), now: None, choices: c })
    }

    pub fn go(&mut self) -> Step<Done> {
        self.table.clear();
        self.asked = 0;
        match self.goal.as_str() {
            "threads" => self.only_threads(),
            "speed" => self.speed(),
            "read" => self.read(),
            _ => self.all(),
        }
    }

    /// seconds a run takes, from the speeds seen so far on its side
    fn secs(&self, r: &Run, pp: f64, tg: f64) -> f64 {
        let s = r.shape;
        let depth = if s.deep { DEPTH as f64 } else { 0.0 };
        let times = s.empty as u32 as f64 + s.deep as u32 as f64;
        let one = s.reps as f64 * times * (s.p as f64 / pp + s.n as f64 / tg) + depth / pp;
        6.0 + one * r.combos.len() as f64
    }
    fn usual(&self, cpu: bool) -> (f64, f64) {
        let avg = |reads: bool, or: f64| {
            let v: Vec<f64> = self
                .table
                .iter()
                .filter(|c| (c.set.place == Place::Cpu) == cpu)
                .map(|c| if reads { c.speed.pp } else { c.speed.tg })
                .filter(|x| *x > 0.0)
                .collect();
            if v.is_empty() {
                or
            } else {
                v.iter().sum::<f64>() / v.len() as f64
            }
        };
        (avg(true, if cpu { 60.0 } else { 200.0 }), avg(false, 12.0))
    }
    /// how many runs are left and how long they take: the plan played to its end with the speeds seen so far
    fn left(&self) -> (usize, f64) {
        let mut p = Planner {
            got: self.got.clone(),
            known: self.known.clone(),
            published: self.published.clone(),
            file: self.file.clone(),
            goal: self.goal.clone(),
            phone: self.phone.clone(),
            now: self.now.clone(),
            table: vec![],
            ..*self
        };
        let (mut n, mut t) = (0, 0.0);
        while let Err(r) = p.go() {
            let (pp, tg) = self.usual(r.set.place == Place::Cpu);
            n += 1;
            t += self.secs(&r, pp, tg);
            if n > 300 {
                break;
            }
            let mut rows = vec![];
            for s in &r.combos {
                for (on, depth) in [(r.shape.empty, 0), (r.shape.deep, DEPTH)] {
                    for (reads, t, tps, has) in [(true, s.read_threads(), pp, r.shape.p > 0), (false, s.threads, tg, r.shape.n > 0)] {
                        if on && has {
                            rows.push(Row {
                                t,
                                mask: mask(&s.cores),
                                ub: s.ub,
                                b: s.b,
                                fa: s.flash(),
                                poll: s.poll.unwrap_or(0),
                                depth,
                                reads,
                                tps,
                                spread: 0.0,
                                reps: r.shape.reps,
                            });
                        }
                    }
                }
            }
            p.got.insert(r.id.clone(), Got { rows, ..Got::default() });
        }
        (n, t)
    }

    pub fn answer(&mut self) -> Value {
        let steps = match self.goal.as_str() {
            "all" => 3,
            "read" => 2,
            _ => 1,
        };
        let out = self.go();
        let table: Vec<Value> = self.table.iter().map(Cell::json).collect();
        match out {
            Err(r) => {
                let (n, t) = self.left();
                let (pp, tg) = self.usual(r.set.place == Place::Cpu);
                let limit = (120.0 + 4.0 * self.secs(&r, pp, tg)).clamp(180.0, 900.0).round();
                let env: Map<String, Value> = r.set.env.iter().map(|(k, v)| (k.clone(), json!(v))).collect();
                json!({"ok": true, "do": "run", "done": self.asked, "left": n, "secs": t.round(), "table": table, "chip": self.published.as_ref().map(|p| p.0.as_str()),
                    "run": {"id": r.id, "step": r.step, "steps": steps, "what": r.what, "label": r.label(), "side": r.set.side(), "tests": r.combos.len(),
                        "bin": r.set.bin, "binName": bin_name(&r.set.bin), "sme": r.set.sme, "env": env, "args": r.args, "limit": limit}})
            }
            Ok(d) => {
                let c = |c: &Option<Cell>| c.as_ref().map_or(Value::Null, Cell::json);
                json!({"ok": true, "do": "done", "done": self.asked, "left": 0, "secs": 0, "table": table, "chip": self.published.as_ref().map(|p| p.0.as_str()), "verdict": d.verdict, "why": d.why,
                    "gain": (d.gain * 100.0).round(), "best": c(&d.best), "now": c(&d.now), "choices": d.choices.iter().map(Cell::json).collect::<Vec<_>>()})
            }
        }
    }
}

impl Run {
    fn label(&self) -> String {
        let n = self.combos.len();
        if n == 1 {
            return self.combos[0].label();
        }
        // what the values of this run have in common
        let mut s = self.set.where_text();
        if !self.set.cores.is_empty() {
            s += &format!(" · cores {}", cores_text(&self.set.cores));
        }
        format!("{} · {s} · {n} settings", self.what)
    }
}

impl Cell {
    pub fn json(&self) -> Value {
        json!({"label": self.set.label(), "what": self.what, "step": self.step, "side": self.set.side(), "bin": self.set.bin, "set": self.set.write(), "env": self.set.env,
            "args": self.set.args(), "speed": self.speed.json(), "err": self.err})
    }
}

/// faster first; what ran while the phone held its clocks down comes after what did not
fn rank(v: &mut [Cell]) {
    v.sort_by(|a, b| b.speed.ran().cmp(&a.speed.ran()).then(a.speed.hot.cmp(&b.speed.hot)).then(a.speed.turn().total_cmp(&b.speed.turn())));
}
/// a difference worth having that is not yet clear of its own error
fn unclear(now: &Speed, best: &Speed) -> bool {
    let d = (now.turn() / best.turn()).ln();
    d >= (1.0 + WORTH).ln() && d < SURE * now.error.hypot(best.error)
}
