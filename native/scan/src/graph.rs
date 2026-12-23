//! Dependency graph, noise-free Personalized PageRank, and transitive impact analysis.

use std::collections::{HashMap, HashSet, VecDeque};

use crate::cache::{FileEntry, ProjectIndex};
use crate::path::{folder_of, is_test_or_mock_path};

pub struct ImpactResult {
    /// (dependent_idx, why: "import" | "<SymbolName>", reasons)
    pub direct: Vec<(usize, String, Vec<String>)>,
    /// (dependent_idx, via_idx, depth, why: "import" | "<SymbolName>")
    pub transitive: Vec<(usize, usize, usize, String)>,
}

pub struct UseGraph {
    /// Outgoing edges: from_file -> Vec<(to_file, weight)>
    pub out_edges: Vec<Vec<(usize, f64)>>,
    /// Incoming edges: to_file -> Vec<(from_file, primary_why, reasons)>
    pub in_edges: Vec<Vec<(usize, String, Vec<String>)>>,
    /// How many *other* files use each symbol name
    pub symbol_file_uses: HashMap<String, usize>,
    /// How many files define each symbol name (for IDF rarity weighting)
    pub symbol_def_files: HashMap<String, usize>,
    /// Resolved direct import targets per file
    pub import_targets: Vec<HashSet<usize>>,
}

/// Rarity weight for a symbol defined in `def_file_count` files.
/// A name defined in 1 file gets 1.0; names defined in many files (`get`, `add`, `run`, `ok`) decay sharply.
pub fn symbol_rarity(def_file_count: usize) -> f64 {
    if def_file_count <= 1 {
        1.0
    } else {
        1.0 / (def_file_count as f64).powf(1.5)
    }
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

        let symbol_def_files: HashMap<String, usize> = def_to_files
            .iter()
            .map(|(k, v)| ((*k).to_string(), v.len()))
            .collect();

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

        let mut import_targets: Vec<HashSet<usize>> = vec![HashSet::new(); n];
        let mut out_edges: Vec<Vec<(usize, f64)>> = vec![Vec::new(); n];
        type InEdgeInfo = (String, f64, Vec<String>);
        let mut in_edges_map: Vec<HashMap<usize, InEdgeInfo>> = vec![HashMap::new(); n];

        for (src_idx, f) in index.files.iter().enumerate() {
            let mut weights: HashMap<usize, f64> = HashMap::new();
            let mut reasons: HashMap<usize, Vec<String>> = HashMap::new();
            let mut primary_why: HashMap<usize, (String, f64)> = HashMap::new();
            let src_folder = folder_of(&f.path);

            // 1. Import edges
            let mut imported_set = HashSet::new();
            for imp in &f.imports {
                for target in resolve_import(f, imp, &path_to_idx, &stem_to_idxs, &index.files) {
                    if target == src_idx {
                        continue;
                    }
                    imported_set.insert(target);
                    *weights.entry(target).or_insert(0.0) += 3.0;
                    let r = reasons.entry(target).or_default();
                    let label = format!("imports {imp}");
                    if !r.contains(&label) && r.len() < 4 {
                        r.push(label);
                    }
                    primary_why.insert(target, ("import".to_string(), 100.0));
                }
            }

            // 2. Noise-free symbol-use edges:
            //    Weigh by symbol rarity, spread across all candidate definitions, and prefer:
            //    same file (8.0) > imported file (4.0) > same folder (2.0) > other file (0.5).
            for sp in &f.use_spans {
                let sym = index.sym_name(sp.sym_id);
                let Some(def_files) = def_to_files.get(sym) else {
                    continue;
                };
                let rarity = symbol_rarity(def_files.len());
                if rarity < 0.01 {
                    continue;
                }

                let mut cands: Vec<(usize, f64)> = Vec::new();
                let mut loc_sum = 0.0f64;
                for &target in def_files {
                    if target != src_idx
                        && !langs_compatible(f.lang.as_deref(), index.files[target].lang.as_deref())
                    {
                        continue;
                    }
                    let loc = if target == src_idx {
                        8.0
                    } else if imported_set.contains(&target) {
                        4.0
                    } else if folder_of(&index.files[target].path) == src_folder {
                        2.0
                    } else {
                        0.5
                    };
                    loc_sum += loc;
                    cands.push((target, loc));
                }
                if loc_sum <= 0.0 {
                    continue;
                }

                let base_w = rarity * (1.0 + sp.len as f64).ln();
                for (target, loc) in cands {
                    if target == src_idx {
                        continue;
                    }
                    let edge_w = base_w * (loc / loc_sum);
                    if edge_w < 0.005 {
                        continue;
                    }
                    *weights.entry(target).or_insert(0.0) += edge_w;
                    let r = reasons.entry(target).or_default();
                    let label = format!("uses {sym}");
                    if !r.contains(&label) && r.len() < 4 {
                        r.push(label);
                    }
                    let entry_why = primary_why.entry(target).or_insert_with(|| (sym.to_string(), -1.0));
                    if edge_w > entry_why.1 {
                        *entry_why = (sym.to_string(), edge_w);
                    }
                }
            }

            import_targets[src_idx] = imported_set;
            let mut edges: Vec<(usize, f64)> = weights.into_iter().collect();
            edges.sort_by_key(|&(t, _)| t);
            out_edges[src_idx] = edges;

            for (target, r) in reasons {
                let (why, sc) = primary_why
                    .remove(&target)
                    .unwrap_or_else(|| ("import".to_string(), 0.0));
                in_edges_map[target].insert(src_idx, (why, sc, r));
            }
        }

        let in_edges = in_edges_map
            .into_iter()
            .map(|m| {
                let mut v: Vec<(usize, String, Vec<String>)> = m
                    .into_iter()
                    .map(|(s, (why, _sc, r))| (s, why, r))
                    .collect();
                v.sort_by_key(|(s, _, _)| *s);
                v
            })
            .collect();

        UseGraph {
            out_edges,
            in_edges,
            symbol_file_uses,
            symbol_def_files,
            import_targets,
        }
    }

    /// Computes rarity-weighted score for a definition inside `map`.
    pub fn def_rank_score(&self, name: &str, sure: bool) -> f64 {
        let def_files = self.symbol_def_files.get(name).copied().unwrap_or(1);
        let uses = self.symbol_file_uses.get(name).copied().unwrap_or(0);
        let rarity = symbol_rarity(def_files);
        let mut s = rarity * (1.0 + (1.0 + uses as f64).ln());
        if !sure {
            s *= 0.6;
        }
        s
    }

    /// Computes Personalized PageRank scores over all files.
    /// Tests and mocks are demoted below production code unless the focus itself is a test/mock.
    pub fn pagerank(&self, index: &ProjectIndex, focus: &[String]) -> Vec<f64> {
        let n = index.files.len();
        if n == 0 {
            return Vec::new();
        }

        let mut pers = vec![0.0f64; n];
        let mut focus_hits = 0usize;
        let mut focus_is_test = false;

        if !focus.is_empty() {
            for term in focus {
                let q = term.trim().trim_start_matches("./");
                if q.is_empty() {
                    continue;
                }
                if is_test_or_mock_path(q) {
                    focus_is_test = true;
                }
                let q_lower = q.to_ascii_lowercase();
                let q_sym = index.sym_id(q);
                for (i, f) in index.files.iter().enumerate() {
                    let p_lower = f.path.to_ascii_lowercase();
                    if p_lower == q_lower {
                        pers[i] += 10.0;
                        focus_hits += 1;
                        if is_test_or_mock_path(&f.path) {
                            focus_is_test = true;
                        }
                    } else if p_lower.ends_with(&format!("/{q_lower}")) || p_lower.contains(&q_lower) {
                        pers[i] += 4.0;
                        focus_hits += 1;
                    }
                    if f.defs.iter().any(|d| d.name == q) {
                        pers[i] += 8.0;
                        focus_hits += 1;
                    } else if q_sym.is_some_and(|id| f.has_use(id)) {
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

        if focus_hits > 0 {
            for i in 0..n {
                rank[i] += 0.25 * pers[i];
            }
        }

        // Demote tests and mocks below production code unless the focus itself is a test/mock
        if !focus_is_test {
            for (i, f) in index.files.iter().enumerate() {
                if is_test_or_mock_path(&f.path) {
                    rank[i] *= 0.20;
                }
            }
        }

        rank
    }

    /// Computes direct and transitive dependents of `seeds` via BFS on incoming edges (imports + uses).
    pub fn impact(&self, seeds: &[usize]) -> ImpactResult {
        let mut visited: HashSet<usize> = seeds.iter().copied().collect();
        let mut direct = Vec::new();
        let mut transitive = Vec::new();
        let mut queue: VecDeque<(usize, usize)> = VecDeque::new();

        let mut direct_map: HashMap<usize, (String, Vec<String>)> = HashMap::new();
        for &seed in seeds {
            for (dep, why, reasons) in &self.in_edges[seed] {
                if visited.contains(dep) {
                    continue;
                }
                let entry = direct_map
                    .entry(*dep)
                    .or_insert_with(|| (why.clone(), Vec::new()));
                if entry.0 != "import" && why == "import" {
                    entry.0 = "import".to_string();
                }
                for r in reasons {
                    if !entry.1.contains(r) && entry.1.len() < 4 {
                        entry.1.push(r.clone());
                    }
                }
            }
        }
        let mut direct_ids: Vec<usize> = direct_map.keys().copied().collect();
        direct_ids.sort_unstable();
        for dep in direct_ids {
            visited.insert(dep);
            let (why, reasons) = direct_map.remove(&dep).unwrap_or_default();
            direct.push((dep, why, reasons));
            queue.push_back((dep, 1));
        }

        while let Some((curr, depth)) = queue.pop_front() {
            for (dep, why, _) in &self.in_edges[curr] {
                if visited.insert(*dep) {
                    transitive.push((*dep, curr, depth + 1, why.clone()));
                    queue.push_back((*dep, depth + 1));
                }
            }
        }

        transitive.sort_by_key(|&(dep, _, d, _)| (d, dep));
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

    if let Some(&idx) = path_to_idx.get(clean) {
        return vec![idx];
    }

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

pub fn langs_compatible(a: Option<&str>, b: Option<&str>) -> bool {
    match (a, b) {
        (Some(x), Some(y)) if x == y => true,
        (Some("javascript"), Some("typescript")) | (Some("typescript"), Some("javascript")) => true,
        (Some("c"), Some("cpp")) | (Some("cpp"), Some("c")) => true,
        (Some("java"), Some("kotlin")) | (Some("kotlin"), Some("java")) => true,
        _ => false,
    }
}
