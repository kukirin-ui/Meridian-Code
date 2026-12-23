//! What the phone is, and what is already known to be good on it: its core groups, the setup published for its chip, the
//! setups measured here before, and the owner's table of GPU layers by model.

use crate::set::{mask_ids, num, Place, Set};
use serde_json::{Map, Value};

/// the owner's starting points by model (engine/proven-settings), one source for them
const BASELINES: &str = include_str!("../../../engine/proven-settings/conf/baselines.json");
/// what was measured or published for a chip (hardware/cpu-clusters), one source for it
const CHIPS: &str = include_str!("../../../hardware/cpu-clusters/conf/soc-presets.json");

#[derive(Clone, Debug, Default)]
pub struct Phone {
    /// core id and its highest clock (kHz)
    pub cpus: Vec<(u32, u64)>,
    pub sme: bool,
    pub gpu: bool,
    pub opencl: bool,
    pub xclipse: bool,
    pub build: u32,
    pub bins: Vec<String>,
}

impl Phone {
    pub fn read(o: &Map<String, Value>) -> Phone {
        let yes = |k: &str| o.get(k).and_then(Value::as_bool).unwrap_or(false);
        let mut cpus: Vec<(u32, u64)> = o
            .get("cpus")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|c| Some((num(c.get("id"))?, c.get("max")?.as_f64()? as u64)))
            .filter(|c| c.0 < 64)
            .collect();
        cpus.sort_unstable();
        cpus.dedup_by_key(|c| c.0);
        Phone {
            cpus,
            sme: yes("sme"),
            gpu: yes("gpu"),
            opencl: yes("opencl"),
            xclipse: yes("xclipse"),
            build: num(o.get("build")).unwrap_or(0),
            bins: o.get("bins").and_then(Value::as_array).into_iter().flatten().filter_map(|b| b.as_str().map(Into::into)).collect(),
        }
    }
    pub fn all(&self) -> Vec<u32> {
        self.cpus.iter().map(|c| c.0).collect()
    }
    /// the cores of each clock, fastest first
    pub fn clusters(&self) -> Vec<(u64, Vec<u32>)> {
        let mut v: Vec<(u64, Vec<u32>)> = vec![];
        for (id, max) in self.cpus.iter().filter(|c| c.1 > 0) {
            match v.iter_mut().find(|c| c.0 == *max) {
                Some(c) => c.1.push(*id),
                None => v.push((*max, vec![*id])),
            }
        }
        v.sort_by_key(|c| std::cmp::Reverse(c.0));
        v
    }
    /// the cores worth trying together: the fastest clusters added one by one, a middle cluster alone, and all of them.
    /// One core alone is never a group (llama.cpp needs two threads to be worth it).
    pub fn groups(&self) -> Vec<Vec<u32>> {
        let cl = self.clusters();
        let mut out: Vec<Vec<u32>> = vec![];
        let mut add = |mut ids: Vec<u32>| {
            ids.sort_unstable();
            if ids.len() >= 2 && !out.contains(&ids) {
                out.push(ids);
            }
        };
        let mut fast: Vec<u32> = vec![];
        for (i, c) in cl.iter().enumerate() {
            fast.extend(&c.1);
            if i + 1 < cl.len() || cl.len() == 1 {
                add(fast.clone());
            }
            if i > 0 && i + 1 < cl.len() {
                add(c.1.clone());
            }
        }
        add(self.all());
        out
    }
    /// the big cores: the fastest group of at least two
    pub fn big(&self) -> Vec<u32> {
        self.groups().into_iter().next().unwrap_or_default()
    }
}

fn first(v: Option<&Value>) -> Option<&Value> {
    match v? {
        Value::Array(a) => a.first(),
        x => Some(x),
    }
}

/// the entry for a chip: "ro.soc.model ro.hardware ro.board.platform | GPU name", any case
pub fn chip(words: &str) -> Option<Value> {
    let words = words.to_lowercase();
    let v: Value = serde_json::from_str(CHIPS).ok()?;
    v.get("list")?.as_array()?.iter().find(|c| c.get("match").and_then(Value::as_str).is_some_and(|m| m.split('|').any(|p| finds(p, &words)))).cloned()
}

/// the three things a chip's pattern may say: letters as they are, " ?" (a space or none) and ".{0,N}" (up to N of anything)
fn finds(pattern: &str, text: &str) -> bool {
    fn here(p: &str, t: &str) -> bool {
        if p.is_empty() {
            return true;
        }
        if let Some(rest) = p.strip_prefix(" ?") {
            return here(rest, t) || t.strip_prefix(' ').is_some_and(|t| here(rest, t));
        }
        if let Some((n, rest)) = p.strip_prefix(".{0,").and_then(|x| x.split_once('}')) {
            let n = n.parse().unwrap_or(0);
            return t.char_indices().map(|(i, _)| i).chain([t.len()]).take(n + 1).any(|i| here(rest, &t[i..]));
        }
        let (Some(a), Some(b)) = (p.chars().next(), t.chars().next()) else { return false };
        a == b && here(&p[a.len_utf8()..], &t[b.len_utf8()..])
    }
    !pattern.is_empty() && text.char_indices().any(|(i, _)| here(pattern, &text[i..]))
}

/// the setup published for this chip, as far as this build can run it
pub fn published(p: &Value, phone: &Phone, now: &Set) -> Option<Set> {
    let o = p.as_object()?;
    let t = |o: &Map<String, Value>, k: &str| first(o.get(k)).and_then(Value::as_str).map(str::to_string);
    let mut s = Set { ctk: now.ctk.clone(), ..Set::default() };
    let own = o.get("cpu").and_then(Value::as_object);
    s.place = match t(o, "backend").as_deref() {
        // measured with OpenCL: a build without it takes the chip's CPU values
        Some("opencl") if !phone.opencl => Place::Cpu,
        Some("cpu") => Place::Cpu,
        Some(_) if !phone.gpu => Place::Cpu,
        Some("hybrid") => Place::Split,
        _ => Place::Gpu,
    };
    let src = if s.place == Place::Cpu { own.unwrap_or(o) } else { o };
    let n = |o: &Map<String, Value>, k: &str| num(first(o.get(k)));
    s.ngl = if s.place == Place::Cpu { 0 } else { n(o, "ngl").unwrap_or(99) };
    s.threads = n(src, "threads").or_else(|| n(o, "threads")).unwrap_or(4);
    s.cores = t(src, "cpumask").or_else(|| t(o, "cpumask")).map(|m| mask_ids(&m)).unwrap_or_default();
    // a bug worked around until some llama.cpp build is not a setting for later ones
    if num(o.get("ubUntil")).map_or(true, |u| phone.build > 0 && phone.build < u) {
        s.ub = n(o, "ub").unwrap_or(0);
    }
    if !(s.place == Place::Cpu && own.is_some()) {
        s.fa = t(o, "fa").and_then(|f| match f.as_str() {
            "on" => Some(true),
            "off" => Some(false),
            _ => None,
        });
    }
    for (k, v) in o.get("env").and_then(Value::as_object).into_iter().flatten() {
        if let Some(v) = first(Some(v)).and_then(Value::as_str) {
            s.env.insert(k.clone(), v.into());
        }
    }
    Some(s)
}

/// how many layers the owner's table puts on the GPU for this model, when that is a split
pub fn table_layers(file: &str, moe: bool, layers: u32) -> Option<u32> {
    let name = file.rsplit('/').next().unwrap_or(file).to_lowercase();
    // "3b" is a size of its own: not the end of "13b" or of "2.3b"
    let has = |w: &str| {
        name.match_indices(w).any(|(i, _)| {
            let before = name[..i].chars().next_back();
            let after = name[i + w.len()..].chars().next();
            let digit = w.starts_with(|c: char| c.is_ascii_digit());
            !(digit && before.is_some_and(|c| c.is_ascii_digit() || c == '.')) && !after.is_some_and(|c| c.is_ascii_alphanumeric() && w.ends_with('b'))
        })
    };
    let v: Value = serde_json::from_str(BASELINES).ok()?;
    let row = v.get("rows")?.as_array()?.iter().find(|r| {
        let m = r.get("match").and_then(Value::as_str).unwrap_or("");
        if m == "moe" {
            moe
        } else {
            !m.is_empty() && m.split('-').all(has)
        }
    })?;
    num(row.get("NGL")).filter(|n| *n > 0 && *n < layers)
}
