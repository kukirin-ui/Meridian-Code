//! Dependency graph, noise-free Personalized PageRank, and transitive impact analysis.

use std::collections::{HashMap, HashSet, VecDeque};

use crate::cache::{FileEntry, ProjectIndex};
use crate::parse::Reach;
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
        let sight = Sight::new(index);

        for (i, f) in index.files.iter().enumerate() {
            path_to_idx.insert(f.path.as_str(), i);
            let stem = file_stem_key(&f.path);
            stem_to_idxs.entry(stem).or_default().push(i);
        }

        let symbol_def_files: HashMap<String, usize> = sight
            .defs
            .iter()
            .map(|(k, v)| ((*k).to_string(), v.len()))
            .collect();

        let mut symbol_file_uses: HashMap<String, usize> = HashMap::new();
        let mut import_targets: Vec<HashSet<usize>> = vec![HashSet::new(); n];
        let mut out_edges: Vec<Vec<(usize, f64)>> = vec![Vec::new(); n];
        type InEdgeInfo = (String, f64, Vec<String>);
        let mut in_edges_map: Vec<HashMap<usize, InEdgeInfo>> = vec![HashMap::new(); n];

        let resolved: Vec<Vec<(usize, &str)>> = index
            .files
            .iter()
            .enumerate()
            .map(|(i, f)| {
                f.imports
                    .iter()
                    .flat_map(|imp| resolve_import(f, imp, &path_to_idx, &stem_to_idxs, &index.files).into_iter().map(move |t| (t, imp.as_str())))
                    .filter(|&(t, _)| t != i)
                    .collect()
            })
            .collect();
        for (i, r) in resolved.iter().enumerate() {
            import_targets[i].extend(r.iter().map(|x| x.0));
        }

        // each file by itself, a few at once; put together below in the files' order, so the answer does not depend on who was first
        struct Out<'a> {
            edges: Vec<(usize, f64)>,
            to: Vec<(usize, InEdgeInfo)>,
            names: Vec<&'a str>,
        }
        let one = |src_idx: usize, f: &FileEntry| -> Out {
            let mut names: Vec<&str> = Vec::new();
            let mut weights: HashMap<usize, f64> = HashMap::new();
            let mut reasons: HashMap<usize, Vec<String>> = HashMap::new();
            let mut primary_why: HashMap<usize, (String, f64)> = HashMap::new();
            let src_folder = folder_of(&f.path);

            // 1. Import edges
            let imported_set = &import_targets[src_idx];
            for &(target, imp) in &resolved[src_idx] {
                *weights.entry(target).or_insert(0.0) += 3.0;
                let r = reasons.entry(target).or_default();
                let label = format!("imports {imp}");
                if !r.contains(&label) && r.len() < 4 {
                    r.push(label);
                }
                primary_why.insert(target, ("import".to_string(), 100.0));
            }

            // 2. Noise-free symbol-use edges:
            //    Weigh by symbol rarity, spread across all candidate definitions, and prefer:
            //    imported file (4.0) > same folder (2.0) > other file (0.5).
            for sp in &f.use_spans {
                let sym = index.sym_name(sp.sym_id);
                let files = sight.meant(&import_targets, src_idx, sp.own, sym);
                if files.is_empty() || files[0] == src_idx {
                    continue;
                }
                let cands: Vec<(usize, f64)> = files
                    .iter()
                    .map(|&target| {
                        let loc = if imported_set.contains(&target) {
                            4.0
                        } else if folder_of(&index.files[target].path) == src_folder {
                            2.0
                        } else {
                            0.5
                        };
                        (target, loc)
                    })
                    .collect();
                let loc_sum: f64 = cands.iter().map(|c| c.1).sum();
                names.push(sym);
                let rarity = symbol_rarity(cands.len());
                if rarity < 0.01 {
                    continue;
                }

                let base_w = rarity * (1.0 + sp.len as f64).ln();
                for (target, loc) in cands {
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

            let mut edges: Vec<(usize, f64)> = weights.into_iter().collect();
            edges.sort_by_key(|&(t, _)| t);
            let to = reasons
                .into_iter()
                .map(|(target, r)| {
                    let (why, sc) = primary_why.remove(&target).unwrap_or_else(|| ("import".to_string(), 0.0));
                    (target, (why, sc, r))
                })
                .collect();
            Out { edges, to, names }
        };
        let next = std::sync::atomic::AtomicUsize::new(0);
        let mut outs: Vec<(usize, Out)> = std::thread::scope(|s| {
            let hands: Vec<_> = (0..crate::affinity::hands().min(n.div_ceil(64)).max(1))
                .map(|_| {
                    s.spawn(|| {
                        let mut mine = Vec::new();
                        loop {
                            let from = next.fetch_add(32, std::sync::atomic::Ordering::Relaxed);
                            if from >= n {
                                return mine;
                            }
                            for (i, f) in index.files.iter().enumerate().skip(from).take(32) {
                                mine.push((i, one(i, f)));
                            }
                        }
                    })
                })
                .collect();
            hands.into_iter().flat_map(|h| h.join().unwrap_or_else(|e| std::panic::resume_unwind(e))).collect()
        });
        outs.sort_unstable_by_key(|o| o.0);
        for (src_idx, o) in outs {
            out_edges[src_idx] = o.edges;
            for (target, e) in o.to {
                in_edges_map[target].insert(src_idx, e);
            }
            for sym in o.names {
                match symbol_file_uses.get_mut(sym) {
                    Some(n) => *n += 1,
                    None => {
                        symbol_file_uses.insert(sym.to_string(), 1);
                    }
                }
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

/// A file that defines a name, and who can see it there.
#[derive(Clone, Copy)]
pub struct DefAt {
    pub file: usize,
    reach: Reach,
    global: bool,
    test: bool,
}

/// Who can mean whose name, by each language's own way of reaching a name in another file.
pub struct Sight<'a> {
    index: &'a ProjectIndex,
    pub defs: HashMap<&'a str, Vec<DefAt>>,
    /// the names a file has to be reached by: a Java or Kotlin file's types, a Rust file's crate
    door: Vec<Vec<u32>>,
}

impl<'a> Sight<'a> {
    pub fn new(index: &'a ProjectIndex) -> Self {
        let ids: HashMap<&str, u32> = index.sym_table.iter().enumerate().map(|(i, s)| (s.as_str(), i as u32)).collect();
        let mut defs: HashMap<&str, Vec<DefAt>> = HashMap::new();
        let mut door = Vec::with_capacity(index.files.len());
        for (file, f) in index.files.iter().enumerate() {
            let test = is_test_or_mock_path(&f.path);
            for d in &f.defs {
                let global = d.kind == "global";
                let at = defs.entry(d.name.as_str()).or_default();
                match at.last_mut() {
                    Some(l) if l.file == file => {
                        l.reach = l.reach.max(d.reach);
                        l.global |= global;
                    }
                    _ => at.push(DefAt { file, reach: d.reach, global, test }),
                }
            }
            let stem = folder_name(&f.path).split('.').next().unwrap_or("");
            door.push(match f.lang.as_deref() {
                Some("java") => ids.get(stem).copied().into_iter().collect(),
                Some("kotlin") => f
                    .defs
                    .iter()
                    .filter(|d| matches!(d.kind.as_str(), "class" | "interface" | "enum" | "object"))
                    .filter_map(|d| ids.get(d.name.as_str()).copied())
                    .collect(),
                Some("rust") => ids.get(folder_name(crate_of(&f.path)).replace('-', "_").as_str()).copied().into_iter().collect(),
                Some("ruby") => f
                    .defs
                    .iter()
                    .filter(|d| matches!(d.kind.as_str(), "class" | "module"))
                    .filter_map(|d| ids.get(d.name.as_str()).copied())
                    .collect(),
                _ => Vec::new(),
            });
        }
        Sight { index, defs, door }
    }

    /// Can `src` mean the name defined at `d`? `own`: in `src` that name is a parameter, a local variable or another
    /// object's member (JavaScript only).
    pub fn sees(&self, imports: &[HashSet<usize>], src: usize, own: bool, name: &str, d: &DefAt) -> bool {
        let (s, t) = (&self.index.files[src], &self.index.files[d.file]);
        if !langs_compatible(s.lang.as_deref(), t.lang.as_deref()) || d.reach == Reach::File {
            return false;
        }
        // Go: same package folder (any name), or imported package + capitalized exported name
        if t.lang.as_deref() == Some("go") {
            if folder_of(&s.path) == folder_of(&t.path) {
                return true;
            }
            return imports[src].contains(&d.file)
                && name.chars().next().is_some_and(|c| c.is_ascii_uppercase());
        }
        if imports[src].contains(&d.file) {
            return true;
        }
        let named = || self.door[d.file].iter().any(|&id| s.has_use(id));
        match t.lang.as_deref() {
            // a method or a field is reached through its type, so the type is named; Kotlin's own functions also by the package
            Some("java") => named(),
            Some("kotlin") => named() || folder_of(&s.path) == folder_of(&t.path),
            // inside one crate, or the other crate is named
            Some("rust") => crate_of(&s.path) == crate_of(&t.path) || named(),
            // an object handed over by a file that imports it; pytest gives conftest.py to everybody
            Some("python") => t.path.ends_with("conftest.py") || imports[src].iter().any(|&m| imports[m].contains(&d.file)),
            // C/C++: non-static definition is visible when an included header declares it
            Some("c" | "cpp") => self.header_declares_included(imports, src, name),
            // Lua: non-local definitions only through require (already checked above)
            Some("lua") => false,
            // Ruby: through require/require_relative (checked above) or when the class/module is named
            Some("ruby") => named(),
            // Shell: only when sourced or run by name (checked above)
            Some("shell") => false,
            _ => d.reach == Reach::All && (d.global || !own),
        }
    }

    /// True when `src` includes a C/C++ header (directly or through an umbrella header) that declares `name`.
    fn header_declares_included(&self, imports: &[HashSet<usize>], src: usize, name: &str) -> bool {
        let Some(all) = self.defs.get(name) else {
            return false;
        };
        for def in all {
            if !is_c_header(&self.index.files[def.file].path) {
                continue;
            }
            if imports[src].contains(&def.file)
                || imports[src].iter().any(|&h| is_c_header(&self.index.files[h].path) && imports[h].contains(&def.file))
            {
                return true;
            }
        }
        false
    }

    /// The files `src` can mean by `name`. A test's stand-in for something counts only when nothing else defines it.
    pub fn meant(&self, imports: &[HashSet<usize>], src: usize, own: bool, name: &str) -> Vec<usize> {
        let Some(all) = self.defs.get(name) else {
            return Vec::new();
        };
        if all.iter().any(|d| d.file == src) {
            return vec![src]; // a name the file defines itself is its own
        }
        let mut hits: Vec<&DefAt> = all.iter().filter(|d| self.sees(imports, src, own, name, d)).collect();
        if hits.iter().any(|d| !d.test) {
            hits.retain(|d| !d.test || imports[src].contains(&d.file));
        }
        hits.iter().map(|d| d.file).collect()
    }
}

/// the folder of the crate a Rust file belongs to: what stands before `src/`, `tests/`, `benches/` or `examples/`
fn crate_of(path: &str) -> &str {
    ["src/", "tests/", "benches/", "examples/"]
        .iter()
        .filter_map(|m| if path.starts_with(m) { Some("") } else { path.find(&format!("/{m}")).map(|i| &path[..i]) })
        .min_by_key(|p| p.len())
        .unwrap_or_else(|| folder_of(path))
}

fn folder_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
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

    // C/C++ relative #include "foo.h" beside the including file
    if matches!(src.lang.as_deref(), Some("c" | "cpp")) {
        let beside = join_rel(folder_of(&src.path), clean);
        if let Some(&idx) = path_to_idx.get(beside.as_str()) {
            return vec![idx];
        }
    }

    // Go: import "mod/pkg/util" resolves to all .go files in the matching package folder
    if src.lang.as_deref() == Some("go") {
        let pkg = clean.trim_start_matches("./").trim_end_matches('/');
        let mut hits = Vec::new();
        for (i, f) in files.iter().enumerate() {
            if f.lang.as_deref() != Some("go") {
                continue;
            }
            let dir = folder_of(&f.path);
            if dir.is_empty() {
                continue;
            }
            if dir == pkg || pkg.ends_with(&format!("/{dir}")) || dir.ends_with(&format!("/{pkg}")) {
                hits.push(i);
            }
        }
        return hits;
    }

    // Lua: require("a.b") -> a/b.lua or a/b/init.lua (relative to src dir or repo root)
    if src.lang.as_deref() == Some("lua") {
        let rel_mod = clean.replace('.', "/");
        for base in [folder_of(&src.path), ""] {
            for end in [".lua", "/init.lua"] {
                let cand = join_rel(base, &format!("{rel_mod}{end}"));
                if let Some(&idx) = path_to_idx.get(cand.as_str()) {
                    return vec![idx];
                }
            }
        }
    }

    // Ruby: require / require_relative "foo" -> foo.rb (relative to src dir or repo root)
    if src.lang.as_deref() == Some("ruby") {
        for base in [folder_of(&src.path), ""] {
            for end in ["", ".rb"] {
                let cand = join_rel(base, &format!("{clean}{end}"));
                if let Some(&idx) = path_to_idx.get(cand.as_str()) {
                    return vec![idx];
                }
            }
        }
    }

    // Shell: source / run by name relative to src dir
    if src.lang.as_deref() == Some("shell") {
        let beside = join_rel(folder_of(&src.path), clean);
        if let Some(&idx) = path_to_idx.get(beside.as_str()) {
            return vec![idx];
        }
    }

    // a module of the language itself is no file here, unless one of that name lies beside the importing file
    let first = clean.split(['.', '/', ':']).next().unwrap_or(clean);
    if is_builtin_module(src.lang.as_deref(), first) || clean.starts_with("node:") {
        let beside = join_rel(folder_of(&src.path), &format!("{}.py", clean.replace('.', "/")));
        return match src.lang.as_deref() {
            Some("python") => path_to_idx.get(beside.as_str()).copied().into_iter().collect(),
            _ => Vec::new(),
        };
    }

    if src.lang.as_deref() == Some("python") {
        // `from a.b import c` is stored as "a.b" and "a.b:c"; c is a file only when it lies there
        let (module, name) = clean.split_once(':').unwrap_or((clean, ""));
        let dots = module.len() - module.trim_start_matches('.').len();
        let mut tail = module[dots..].replace('.', "/");
        if !name.is_empty() {
            tail = if tail.is_empty() { name.to_string() } else { format!("{tail}/{name}") };
        }
        let mut base = folder_of(&src.path);
        for _ in 1..dots {
            base = folder_of(base);
        }
        loop {
            for end in [".py", "/__init__.py"] {
                if let Some(&idx) = path_to_idx.get(join_rel(base, &format!("{tail}{end}")).as_str()) {
                    return vec![idx];
                }
            }
            if dots > 0 || base.is_empty() {
                break;
            }
            base = folder_of(base);
        }
        if dots > 0 || !name.is_empty() {
            return Vec::new();
        }
    }

    let rust = src.lang.as_deref() == Some("rust");
    if rust && matches!(first, "std" | "core" | "alloc") {
        return Vec::new();
    }
    let slash_form = clean.replace("::", "/").replace('.', "/");
    let last_seg = slash_form
        .rsplit('/')
        .next()
        .unwrap_or(&slash_form)
        .to_ascii_lowercase();

    if let Some(all) = stem_to_idxs.get(&last_seg) {
        let cands: Vec<usize> = all
            .iter()
            .copied()
            .filter(|&i| langs_compatible(src.lang.as_deref(), files[i].lang.as_deref()))
            .filter(|&i| !rust || !matches!(first, "crate" | "self" | "super") || crate_of(&src.path) == crate_of(&files[i].path))
            .collect();
        if cands.len() == 1 {
            return cands;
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
            return cands;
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

fn is_builtin_module(lang: Option<&str>, name: &str) -> bool {
    let list = match lang {
        Some("python") => PYTHON_MODULES,
        Some("javascript" | "typescript") => NODE_MODULES,
        _ => return false,
    };
    list.split_ascii_whitespace().any(|m| m == name)
}

/// Python's own modules (`sys.stdlib_module_names`)
const PYTHON_MODULES: &str = "\
    abc argparse array ast asyncio atexit base64 bdb binascii bisect builtins bz2 cProfile calendar cmath \
    cmd code codecs codeop collections colorsys compileall concurrent configparser contextlib contextvars \
    copy copyreg csv ctypes curses dataclasses datetime dbm decimal difflib dis doctest email encodings \
    ensurepip enum errno faulthandler fcntl filecmp fileinput fnmatch fractions ftplib functools gc \
    genericpath getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http imaplib importlib \
    inspect io ipaddress itertools json keyword linecache locale logging lzma mailbox marshal math mimetypes \
    mmap modulefinder msvcrt multiprocessing netrc nt ntpath nturl2path numbers opcode operator optparse os \
    pathlib pdb pickle pickletools pkgutil platform plistlib poplib posix posixpath pprint profile pstats \
    pty pwd py_compile pyclbr pydoc pydoc_data pyexpat queue quopri random re readline reprlib resource \
    rlcompleter runpy sched secrets select selectors shelve shlex shutil signal site smtplib socket \
    socketserver sqlite3 sre_compile sre_constants sre_parse ssl stat statistics string stringprep struct \
    subprocess symtable sys sysconfig syslog tabnanny tarfile tempfile termios textwrap threading time \
    timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle types typing unicodedata \
    unittest urllib uuid venv warnings wave weakref webbrowser winreg winsound wsgiref xml xmlrpc zipapp \
    zipfile zipimport zlib zoneinfo";
/// Node's own modules (`require("module").builtinModules`)
const NODE_MODULES: &str = "\
    assert async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns \
    domain events fs http http2 https inspector module net os path perf_hooks process punycode querystring \
    readline repl stream string_decoder sys timers tls trace_events tty url util v8 vm wasi \
    worker_threads zlib";

fn is_c_header(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    lower.ends_with(".h")
        || lower.ends_with(".hh")
        || lower.ends_with(".hpp")
        || lower.ends_with(".hxx")
        || lower.ends_with(".h++")
}
