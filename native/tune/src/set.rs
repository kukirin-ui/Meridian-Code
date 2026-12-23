//! One way to run a model: the settings a model keeps on Chat's page (the same names in and out), and the llama-bench
//! options that measure exactly them.

use serde_json::{json, Map, Value};
use std::collections::BTreeMap;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Place {
    Cpu,
    Gpu,
    /// the last `ngl` layers on the GPU, the first ones on the CPU
    Split,
    /// every layer on the GPU, its feed-forward weights on the CPU
    GpuFfn,
    /// every layer on the GPU, its attention weights on the CPU
    GpuAttn,
}

impl Place {
    fn of(s: &str) -> Place {
        match s {
            "cpu" => Place::Cpu,
            "hybrid" => Place::Split,
            "gpu-ffn" => Place::GpuFfn,
            "gpu-attn" => Place::GpuAttn,
            _ => Place::Gpu,
        }
    }
    pub fn name(self) -> &'static str {
        match self {
            Place::Cpu => "cpu",
            Place::Gpu => "gpu",
            Place::Split => "hybrid",
            Place::GpuFfn => "gpu-ffn",
            Place::GpuAttn => "gpu-attn",
        }
    }
    /// what the CPU's own settings (threads, SME2) change most
    pub fn on_cpu(self) -> bool {
        !matches!(self, Place::Gpu)
    }
}

#[derive(Clone, Debug)]
pub struct Set {
    pub place: Place,
    pub ngl: u32,
    /// writing threads, and reading threads (0: the same)
    pub threads: u32,
    pub tb: u32,
    pub cores: Vec<u32>,
    pub ub: u32,
    pub b: u32,
    pub fa: Option<bool>,
    pub ctk: String,
    pub sme: String,
    pub bin: String,
    pub poll: Option<u32>,
    pub prio: u32,
    pub strict: bool,
    pub ncmoe: Option<u32>,
    pub nommap: bool,
    pub env: BTreeMap<String, String>,
}

impl Default for Set {
    fn default() -> Self {
        Set {
            place: Place::Gpu,
            ngl: 99,
            threads: 4,
            tb: 0,
            cores: vec![],
            ub: 0,
            b: 0,
            fa: None,
            ctk: String::new(),
            sme: String::new(),
            bin: String::new(),
            poll: None,
            prio: 0,
            strict: false,
            ncmoe: None,
            nommap: false,
            env: BTreeMap::new(),
        }
    }
}

/// a number the page keeps as a number or as text
pub fn num(v: Option<&Value>) -> Option<u32> {
    match v? {
        Value::Number(n) => n.as_f64().filter(|x| *x >= 0.0).map(|x| x as u32),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }
}
fn text(o: &Map<String, Value>, k: &str) -> String {
    match o.get(k) {
        Some(Value::String(s)) => s.trim().into(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

/// "6-8", "4,5,6" -> the core ids
pub fn cores_of(s: &str) -> Vec<u32> {
    let mut v: Vec<u32> = vec![];
    for p in s.split(',') {
        let (a, b) = p.trim().split_once('-').unwrap_or((p.trim(), p.trim()));
        if let (Ok(a), Ok(b)) = (a.parse::<u32>(), b.parse::<u32>()) {
            v.extend((a..=b.min(63)).take(64));
        }
    }
    v.sort_unstable();
    v.dedup();
    v
}
/// the core ids as taskset's list: "6-8", "0,2,4"
pub fn cores_text(ids: &[u32]) -> String {
    let mut out: Vec<String> = vec![];
    let mut i = 0;
    while i < ids.len() {
        let mut j = i;
        while j + 1 < ids.len() && ids[j + 1] == ids[j] + 1 {
            j += 1;
        }
        out.push(if j == i { ids[i].to_string() } else { format!("{}-{}", ids[i], ids[j]) });
        i = j + 1;
    }
    out.join(",")
}
pub fn mask(ids: &[u32]) -> u64 {
    ids.iter().filter(|i| **i < 64).fold(0u64, |m, i| m | 1 << i)
}
pub fn bits(hex: &str) -> u64 {
    u64::from_str_radix(hex.trim().trim_start_matches("0x").trim_start_matches("0X"), 16).unwrap_or(0)
}
pub fn mask_ids(hex: &str) -> Vec<u32> {
    let v = bits(hex);
    (0..64).filter(|i| v >> i & 1 == 1).collect()
}

impl Set {
    /// from a model's settings as the page keeps them
    pub fn read(o: &Map<String, Value>) -> Set {
        let on = |k: &str, yes: &str| text(o, k) == yes || (yes == "on" && o.get(k) == Some(&Value::Bool(true)));
        Set {
            place: Place::of(&text(o, "backend")),
            ngl: num(o.get("ngl")).unwrap_or(99),
            threads: num(o.get("threads")).filter(|t| *t > 0).unwrap_or(4),
            tb: num(o.get("tb")).unwrap_or(0),
            cores: cores_of(&text(o, "cores")),
            ub: num(o.get("ub")).unwrap_or(0),
            b: num(o.get("b")).unwrap_or(0),
            fa: match text(o, "fa").as_str() {
                "on" => Some(true),
                "off" => Some(false),
                _ => None,
            },
            ctk: Some(text(o, "ctk")).filter(|k| matches!(k.as_str(), "q8_0" | "q4_0" | "f16")).unwrap_or_default(),
            sme: Some(text(o, "sme")).filter(|k| k == "off" || (k.len() == 1 && ("1"..="8").contains(&k.as_str()))).unwrap_or_default(),
            bin: Some(text(o, "bin")).filter(|k| k == "build" || k == "package").unwrap_or_default(),
            poll: num(o.get("poll")).filter(|p| *p <= 100),
            prio: num(o.get("prio")).unwrap_or(0).min(3),
            strict: on("cpustrict", "on"),
            ncmoe: num(o.get("ncmoe")),
            nommap: on("mmap", "off"),
            env: BTreeMap::new(),
        }
    }

    pub fn quantized(&self) -> bool {
        !self.ctk.is_empty() && self.ctk != "f16"
    }
    /// flash attention as it really runs: a quantized V cache needs it
    pub fn flash(&self) -> Option<bool> {
        if self.quantized() {
            Some(true)
        } else {
            self.fa
        }
    }
    pub fn read_threads(&self) -> u32 {
        if self.tb > 0 {
            self.tb
        } else {
            self.threads
        }
    }
    pub fn layers(&self) -> u32 {
        match self.place {
            Place::Cpu => 0,
            Place::Split => self.ngl,
            _ => {
                if self.ngl > 0 {
                    self.ngl
                } else {
                    99
                }
            }
        }
    }

    /// what the page writes to the model's settings: only what this setup has, so nothing of the owner's is cleared
    pub fn write(&self) -> Value {
        let mut o = Map::new();
        let mut put = |k: &str, v: Value| {
            o.insert(k.into(), v);
        };
        put("backend", json!(self.place.name()));
        if self.place != Place::Cpu {
            put("ngl", json!(self.layers()));
        }
        put("threads", json!(self.threads));
        put("tb", if self.tb > 0 && self.tb != self.threads { json!(self.tb) } else { json!("") });
        put("cores", json!(cores_text(&self.cores)));
        put("ub", if self.ub > 0 { json!(self.ub) } else { json!("") });
        put("fa", json!(self.flash().map_or("auto", |f| if f { "on" } else { "off" })));
        put("bin", json!(self.bin));
        if !self.sme.is_empty() {
            put("sme", json!(self.sme));
        }
        if self.b > 0 {
            put("b", json!(self.b));
        }
        if let Some(p) = self.poll {
            put("poll", json!(p));
        }
        if self.prio > 0 {
            put("prio", json!(self.prio));
        }
        if self.strict {
            put("cpustrict", json!("on"));
        }
        if let Some(n) = self.ncmoe {
            put("ncmoe", json!(n));
        }
        if self.nommap {
            put("mmap", json!("off"));
        }
        Value::Object(o)
    }

    pub fn side(&self) -> &'static str {
        match self.place {
            Place::Cpu => "CPU",
            Place::Gpu => "GPU",
            _ => "CPU+GPU",
        }
    }
    /// where it runs, in words
    pub fn where_text(&self) -> String {
        match self.place {
            Place::Cpu => "CPU".into(),
            Place::Gpu => "GPU, all layers".into(),
            Place::Split => format!("CPU+GPU, {} layers on the GPU", self.ngl),
            Place::GpuFfn => "GPU, feed-forward on the CPU".into(),
            Place::GpuAttn => "GPU, attention on the CPU".into(),
        }
    }
    pub fn label(&self) -> String {
        let mut v = vec![self.where_text()];
        if let Some(n) = self.ncmoe {
            v.push(format!("experts of {n} layers on the CPU"));
        }
        if self.nommap {
            v.push("held in memory".into());
        }
        if !self.bin.is_empty() {
            v.push(bin_name(&self.bin).into());
        }
        v.push(if self.tb > 0 && self.tb != self.threads {
            format!("{} threads writing, {} reading", self.threads, self.tb)
        } else {
            format!("{} threads", self.threads)
        });
        if !self.cores.is_empty() {
            v.push(format!("cores {}", cores_text(&self.cores)));
        }
        if self.b > 0 {
            v.push(format!("batch {}", self.b));
        }
        if self.ub > 0 {
            v.push(format!("ubatch {}", self.ub));
        }
        if let Some(f) = self.flash() {
            v.push(format!("flash attention {}", if f { "on" } else { "off" }));
        }
        if self.quantized() {
            v.push(format!("KV {}", self.ctk));
        }
        if self.sme == "off" {
            v.push("SME2 off".into());
        }
        if let Some(p) = self.poll {
            v.push(format!("polling {p}"));
        }
        if self.prio > 0 {
            v.push(format!("priority {}", self.prio));
        }
        if self.strict {
            v.push("strict cores".into());
        }
        v.join(" · ")
    }

    /// llama-bench options that stay the same through one run (the model is loaded once for them)
    pub fn fixed_args(&self) -> Vec<String> {
        let mut a = vec![format!("-ngl {}", self.layers())];
        if self.quantized() {
            a.push(format!("-ctk {0} -ctv {0}", self.ctk));
        }
        if self.prio > 0 {
            a.push(format!("--prio {}", self.prio));
        }
        if self.strict {
            a.push("--cpu-strict 1".into());
        }
        match self.place {
            Place::GpuFfn => a.push("-ot ffn_=CPU".into()),
            Place::GpuAttn => a.push("-ot attn_=CPU".into()),
            _ => {}
        }
        if let Some(n) = self.ncmoe {
            a.push(format!("--n-cpu-moe {n}"));
        }
        if self.nommap {
            a.push("-lm none".into());
        }
        a
    }
    /// every option this setup is measured with, as text (a build card keeps it)
    pub fn args(&self) -> String {
        let mut a = self.fixed_args();
        if !self.cores.is_empty() {
            a.push(format!("-C 0x{:X}", mask(&self.cores)));
        }
        a.push(format!("-t {}", self.threads));
        if self.read_threads() != self.threads {
            a.push(format!("-tb {}", self.tb));
        }
        for (k, v) in [("-b", self.b), ("-ub", self.ub)] {
            if v > 0 {
                a.push(format!("{k} {v}"));
            }
        }
        if let Some(f) = self.flash() {
            a.push(format!("-fa {}", f as u32));
        }
        if let Some(p) = self.poll {
            a.push(format!("--poll {p}"));
        }
        a.join(" ")
    }
    /// two setups that would run the same way have the same key
    pub fn key(&self) -> String {
        format!(
            "{}|c{}|t{}/{}|ub{}|b{}|fa{:?}|poll{:?}|{}|{}|{:?}",
            self.fixed_args().join(" "),
            mask(&self.cores),
            self.threads,
            self.read_threads(),
            self.ub,
            self.b,
            self.flash(),
            self.poll,
            self.sme,
            self.bin,
            self.env
        )
    }
}

pub fn bin_name(b: &str) -> &'static str {
    match b {
        "build" => "your build",
        "package" => "Termux's package",
        _ => "",
    }
}
