//! Dependency graph, Personalized PageRank, and transitive impact analysis.

use std::collections::{HashMap, HashSet, VecDeque};

use crate::cache::{FileEntry, ProjectIndex};

pub struct ImpactResult {
    pub direct: Vec<(usize, Vec<String>)>,
    pub transitive: Vec<(usize, usize, usize)>,
}

pub struct UseGraph {
    /// Outgoing edges: from_file -> Vec<(to_file, weight)>
    pub out_edges: Vec<Vec<(usize, f64)>>,
    /// Incoming edges: to_file -> Vec<(from_file, reasons)>
    pub in_edges: Vec<Vec<(usize, Vec<String>)>>,
    /// How many *other* files use each symbol name
    pub symbol_file_uses: HashMap<String, usize>,
}

impl UseGraph {
    pub fn build(index: &ProjectIndex) -> Self {
        let n = index.files.len();
        let mut path_to_idx: HashMap<&str, usize> = HashMap::with_capacity(n);
        let mut stem_to_idxs: HashMap<String, Vec<usize>> = HashMap::new();
        let mut def_to_files: HashMap<&str, Vec<usize>> = HashMap::new();

        for (i, f) in index.files.iter().enumerate() {
            path_to_idx.insert(f.path.as_str(), i);
            let stem = file_stem_key(&f.path);
            stem_to_idxs.entry(stem).or_default().push(i);
            let mut seen_defs = HashSet::new();
            for d in &f.defs {
                if seen_defs.insert(d.name.as_str()) {
                    def_to_files.entry(d.name.as_str()).or_default().push(i);
                }
            }
        }

        let mut symbol_file_uses: HashMap<String, usize> = HashMap::new();
        for f in &index.files {
            let own_defs: HashSet<&str> = f.defs.iter().map(|d| d.name.as_str()).collect();
            for sp in &f.use_spans {
                let name = index.sym_name(sp.sym_id);
                if !own_defs.contains(name) && def_to_files.contains_key(name) {
                    *symbol_file_uses.entry(name.to_string()).or_insert(0) += 1;
                }
            }
        }

        let mut out_edges: Vec<Vec<(usize, f64)>> = vec![Vec::new(); n];
        let mut in_edges_map: Vec<HashMap<usize, Vec<String>>> = vec![HashMap::new(); n];

        for (src_idx, f) in index.files.iter().enumerate() {
            let mut weights: HashMap<usize, f64> = HashMap::new();
            let mut reasons: HashMap<usize, Vec<String>> = HashMap::new();

            // 1. Import edges
            for imp in &f.imports {
                for target in resolve_import(f, imp, &path_to_idx, &stem_to_idxs, &index.files) {
                    if target == src_idx {
                        continue;
                    }
                    *weights.entry(target).or_insert(0.0) += 3.0;
                    let r = reasons.entry(target).or_default();
                    let label = format!("imports {imp}");
                    if !r.contains(&label) && r.len() < 4 {
                        r.push(label);
                    }
                }
            }

            // 2. Symbol-use edges
            let own_defs: HashSet<&str> = f.defs.iter().map(|d| d.name.as_str()).collect();
            for sp in &f.use_spans {
                let sym = index.sym_name(sp.sym_id);
                if own_defs.contains(sym) {
                    continue;
                }
                let Some(def_files) = def_to_files.get(sym) else {
                    continue;
                };
                // Skip ultra-common names defined in > 12 files (e.g. "init", "run", "main")
                if def_files.len() > 12 {
                    continue;
                }
                let w = (1.0 + sp.len as f64).ln() / (def_files.len() as f64);
                for &target in def_files {
                    if target == src_idx || !langs_compatible(f.lang.as_deref(), index.files[target].lang.as_deref()) {
                        continue;
                    }
                    *weights.entry(target).or_insert(0.0) += w;
                    let r = reasons.entry(target).or_default();
                    let label = format!("uses {sym}");
                    if !r.contains(&label) && r.len() < 4 {
                        r.push(label);
                    }
                }
            }

            let mut edges: Vec<(usize, f64)> = weights.into_iter().collect();
            edges.sort_by_key(|&(t, _)| t);
            out_edges[src_idx] = edges;

            for (target, r) in reasons {
                in_edges_map[target].insert(src_idx, r);
            }
        }

        let in_edges = in_edges_map
            .into_iter()
            .map(|m| {
                let mut v: Vec<(usize, Vec<String>)> = m.into_iter().collect();
                v.sort_by_key(|&(s, _)| s);
                v
            })
            .collect();

        UseGraph {
            out_edges,
            in_edges,
            symbol_file_uses,
        }
    }

    /// Computes Personalized PageRank scores over all files.
    pub fn pagerank(&self, index: &ProjectIndex, focus: &[String]) -> Vec<f64> {
        let n = index.files.len();
        if n == 0 {
            return Vec::new();
        }

        // Build personalization vector
        let mut pers = vec![0.0f64; n];
        let mut focus_hits = 0usize;

        if !focus.is_empty() {
            for term in focus {
                let q = term.trim().trim_start_matches("./");
                if q.is_empty() {
                    continue;
                }
                let q_lower = q.to_ascii_lowercase();
                for (i, f) in index.files.iter().enumerate() {
                    let p_lower = f.path.to_ascii_lowercase();
                    if p_lower == q_lower {
                        pers[i] += 10.0;
                        focus_hits += 1;
                    } else if p_lower.ends_with(&format!("/{q_lower}")) || p_lower.contains(&q_lower) {
                        pers[i] += 4.0;
                        focus_hits += 1;
                    }
                    if f.defs.iter().any(|d| d.name == q) {
                        pers[i] += 8.0;
                        focus_hits += 1;
                    } else if index.sym_id(q).is_some_and(|id| f.has_use(id)) {
                        pers[i] += 1.5;
                        focus_hits += 1;
                    }
                }
            }
        }

        if focus_hits == 0 {
            let u = 1.0 / (n as f64);
            pers.fill(u);
        } else {
            let sum: f64 = pers.iter().sum();
            let base = 0.15 / (n as f64);
            for p in &mut pers {
                *p = base + 0.85 * (*p / sum);
            }
        }

        // Precompute outgoing weight sums
        let out_sums: Vec<f64> = self
            .out_edges
            .iter()
            .map(|e| e.iter().map(|&(_, w)| w).sum())
            .collect();

        let damping = 0.85;
        let mut rank = pers.clone();
        let mut next = vec![0.0f64; n];

        for _ in 0..30 {
            next.fill(0.0);
            let mut dangling = 0.0f64;
            for (u, &r) in rank.iter().enumerate() {
                let s = out_sums[u];
                if s <= 0.0 {
                    dangling += r;
                } else {
                    for &(v, w) in &self.out_edges[u] {
                        next[v] += damping * r * (w / s);
                    }
                }
            }
            for i in 0..n {
                next[i] += (1.0 - damping + damping * dangling) * pers[i];
            }
            std::mem::swap(&mut rank, &mut next);
        }

        // If focus files were named, boost direct neighbors slightly so focus stays at the very top
        if focus_hits > 0 {
            for i in 0..n {
                rank[i] += 0.25 * pers[i];
            }
        }

        rank
    }

    /// Computes direct and transitive dependents of `seeds` via BFS on incoming edges.
    pub fn impact(&self, seeds: &[usize]) -> ImpactResult {
        let mut visited: HashSet<usize> = seeds.iter().copied().collect();
        let mut direct = Vec::new();
        let mut transitive = Vec::new();
        let mut queue: VecDeque<(usize, usize)> = VecDeque::new();

        // Depth 1: direct dependents
        let mut direct_map: HashMap<usize, Vec<String>> = HashMap::new();
        for &seed in seeds {
            for (dep, reasons) in &self.in_edges[seed] {
                if visited.contains(dep) {
                    continue;
                }
                let entry = direct_map.entry(*dep).or_default();
                for r in reasons {
                    if !entry.contains(r) && entry.len() < 4 {
                        entry.push(r.clone());
                    }
                }
            }
        }
        let mut direct_ids: Vec<usize> = direct_map.keys().copied().collect();
        direct_ids.sort_unstable();
        for dep in direct_ids {
            visited.insert(dep);
            let reasons = direct_map.remove(&dep).unwrap_or_default();
            direct.push((dep, reasons));
            queue.push_back((dep, 1));
        }

        // Depth >= 2: transitive dependents
        while let Some((curr, depth)) = queue.pop_front() {
            for (dep, _) in &self.in_edges[curr] {
                if visited.insert(*dep) {
                    transitive.push((*dep, curr, depth + 1));
                    queue.push_back((*dep, depth + 1));
                }
            }
        }

        transitive.sort_by_key(|&(dep, _, d)| (d, dep));
        ImpactResult { direct, transitive }
    }
}

fn file_stem_key(path: &str) -> String {
    let fname = path.rsplit('/').next().unwrap_or(path);
    fname
        .split('.')
        .next()
        .unwrap_or(fname)
        .to_ascii_lowercase()
}

fn resolve_import(
    src: &FileEntry,
    imp: &str,
    path_to_idx: &HashMap<&str, usize>,
    stem_to_idxs: &HashMap<String, Vec<usize>>,
    files: &[FileEntry],
) -> Vec<usize> {
    let clean = imp.trim().trim_matches('"').trim_matches('\'');
    if clean.is_empty() {
        return Vec::new();
    }

    // Direct relative path resolution (./foo, ../bar)
    if clean.starts_with("./") || clean.starts_with("../") {
        let base_dir = src.path.rsplit_once('/').map(|(d, _)| d).unwrap_or("");
        let joined = join_rel(base_dir, clean);
        if let Some(&idx) = path_to_idx.get(joined.as_str()) {
            return vec![idx];
        }
        for ext in [".js", ".ts", ".jsx", ".tsx", ".mjs", ".cjs", ".py", ".rs", ".c", ".h", ".cpp", ".hpp", ".lua", ".rb", ".sh"] {
            let cand = format!("{joined}{ext}");
            if let Some(&idx) = path_to_idx.get(cand.as_str()) {
                return vec![idx];
            }
        }
        for idx_file in ["index.js", "index.ts", "mod.rs", "__init__.py"] {
            let cand = format!("{joined}/{idx_file}");
            if let Some(&idx) = path_to_idx.get(cand.as_str()) {
                return vec![idx];
            }
        }
    }

    // Exact path match
    if let Some(&idx) = path_to_idx.get(clean) {
        return vec![idx];
    }

    // Suffix match (e.g. C/C++ #include "foo/bar.h" or Java com.pkg.Foo -> foo/bar.h or Foo.java)
    let slash_form = clean.replace("::", "/").replace('.', "/");
    let last_seg = slash_form
        .rsplit('/')
        .next()
        .unwrap_or(&slash_form)
        .to_ascii_lowercase();

    if let Some(cands) = stem_to_idxs.get(&last_seg) {
        if cands.len() == 1 {
            return cands.clone();
        }
        let suffix_pat = format!("/{slash_form}").to_ascii_lowercase();
        let narrowed: Vec<usize> = cands
            .iter()
            .copied()
            .filter(|&idx| {
                let p = files[idx].path.to_ascii_lowercase();
                p.contains(&suffix_pat) || p.ends_with(&clean.to_ascii_lowercase())
            })
            .collect();
        if !narrowed.is_empty() {
            return narrowed;
        }
        if cands.len() <= 3 {
            return cands.clone();
        }
    }

    Vec::new()
}

fn join_rel(base_dir: &str, rel: &str) -> String {
    let mut parts: Vec<&str> = if base_dir.is_empty() {
        Vec::new()
    } else {
        base_dir.split('/').collect()
    };
    for seg in rel.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    parts.join("/")
}

fn langs_compatible(a: Option<&str>, b: Option<&str>) -> bool {
    match (a, b) {
        (Some(x), Some(y)) if x == y => true,
        (Some("javascript"), Some("typescript")) | (Some("typescript"), Some("javascript")) => true,
        (Some("c"), Some("cpp")) | (Some("cpp"), Some("c")) => true,
        (Some("java"), Some("kotlin")) | (Some("kotlin"), Some("java")) => true,
        _ => false,
    }
}
