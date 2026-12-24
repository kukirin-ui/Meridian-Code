//! What the model wanted to change, and nothing else: a three-way merge of the search text (what it thought is there), the
//! replace text (what it wants) and the file's own lines.
//!
//! A block that was found although it was not copied exactly holds the model's slips: a wrong number, a line left out, a
//! line that was never there. Writing the replace text over it would write the slips too. So a line that search and replace
//! have in common stays as the file has it, a line the search left out stays, and only the difference between search and
//! replace goes in. Where that difference touches a slip, words decide; where they cannot, the edit is refused.

const MAX_DP_CELLS: usize = 250_000;

#[derive(Clone, Debug)]
pub struct MergeOutput {
    pub lines: Vec<String>,
    pub notes: Vec<String>,
}

/// `search` and `replace` already in the file's indentation. The lines for the file's block, or why it cannot be said.
pub fn merge(file: &[&str], search: &[String], replace: &[String], alike: impl Fn(&str, &str) -> f64) -> Result<Vec<String>, String> {
    merge_with_notes(file, search, replace, alike).map(|o| o.lines)
}

/// Same as `merge`, also returning notes when a line is removed via a similar (non-exact) match.
pub fn merge_with_notes(file: &[&str], search: &[String], replace: &[String], alike: impl Fn(&str, &str) -> f64) -> Result<MergeOutput, String> {
    if file.len().saturating_mul(search.len()) > MAX_DP_CELLS || search.len().saturating_mul(replace.len()) > MAX_DP_CELLS {
        return exact_only_merge(file, search, replace);
    }

    let at = align(file, search, alike);
    let (s, r) = (search, replace);
    let mut out: Vec<String> = Vec::new();
    let mut notes: Vec<String> = Vec::new();
    let mut cursor = 0usize; // the file's lines before it are written
    let (mut i, mut j) = (0usize, 0usize);
    let common = lcs(s.len(), r.len(), |a, b| s[a].trim() == r[b].trim());
    for (ki, kj) in common.into_iter().chain([(s.len(), r.len())]) {
        if ki > i || kj > j {
            change(file, &at, &s[i..ki], i, &r[j..kj], &mut out, &mut notes, &mut cursor, next_line(&at, ki, file.len()))?;
        }
        if ki < s.len() {
            if let Some(f) = at[ki] {
                out.extend(file[cursor..f].iter().map(|l| l.to_string()));
                out.push(moved(file[f], &s[ki], &r[kj]));
                cursor = f + 1;
            }
            // a line only the model saw, before and after: it is not in the file and nobody asked for it
        }
        (i, j) = (ki + 1, kj + 1);
    }
    out.extend(file[cursor.min(file.len())..].iter().map(|l| l.to_string()));
    Ok(MergeOutput { lines: out, notes })
}

fn exact_only_merge(file: &[&str], search: &[String], replace: &[String]) -> Result<MergeOutput, String> {
    if search.is_empty() || search.len() > file.len() {
        return Err("the block is too large to merge safely without an exact match".to_string());
    }
    let mut found: Option<usize> = None;
    for pos in 0..=(file.len() - search.len()) {
        if (0..search.len()).all(|k| file[pos + k] == search[k].as_str()) {
            if found.is_some() {
                return Err("the block is too large to merge safely and matched more than once".to_string());
            }
            found = Some(pos);
        }
    }
    let Some(pos) = found else {
        return Err("the block is too large to merge safely without an exact match".to_string());
    };
    let mut out: Vec<String> = Vec::with_capacity(file.len() - search.len() + replace.len());
    out.extend(file[..pos].iter().map(|l| l.to_string()));
    out.extend(replace.iter().cloned());
    out.extend(file[pos + search.len()..].iter().map(|l| l.to_string()));
    Ok(MergeOutput { lines: out, notes: Vec::new() })
}

#[allow(clippy::too_many_arguments)]
fn change(
    file: &[&str],
    at: &[Option<usize>],
    gone: &[String],
    first: usize,
    come: &[String],
    out: &mut Vec<String>,
    notes: &mut Vec<String>,
    cursor: &mut usize,
    next: usize,
) -> Result<(), String> {
    let here: Vec<(usize, usize)> = (0..gone.len()).filter_map(|k| at[first + k].map(|f| (k, f))).collect();
    // nobody can change a line that is not there; taking it away is done already
    if let Some(k) = (0..gone.len()).find(|&k| !come.is_empty() && at[first + k].is_none() && !gone[k].trim().is_empty()) {
        return Err(format!("the search text has a line that is not in the file: {}", cut(&gone[k])));
    }
    let unseen = |a: usize, b: usize| file[a.min(b)..b].iter().find(|l| !l.trim().is_empty()).copied();
    let Some(&(_, from)) = here.first() else {
        // before the first line of the search: what stands above it stays above
        if at[..first].iter().all(Option::is_none) && next < file.len() {
            out.extend(file[*cursor..next].iter().map(|l| l.to_string()));
            *cursor = next;
        }
        // only new lines: where the search left a line out, nobody can say on which side of it they belong
        if let Some(l) = unseen(*cursor, next).filter(|_| !come.is_empty() && next < file.len()) {
            return Err(format!("the file has a line there that the search text left out: {}", cut(l)));
        }
        out.extend(come.iter().cloned());
        return Ok(());
    };
    let to = here[here.len() - 1].1;
    out.extend(file[*cursor..from].iter().map(|l| l.to_string()));
    for w in here.windows(2) {
        if let Some(l) = unseen(w[0].1 + 1, w[1].1) {
            return Err(format!("the file has a line there that the search text left out: {}", cut(l)));
        }
    }
    let slip = here.iter().find(|&&(k, f)| gone[k].trim() != file[f].trim());
    match slip {
        Some(&(k, f)) if !come.is_empty() => {
            if gone.len() != come.len() {
                return Err(differs(&gone[k], file[f]));
            }
            for (k, new) in come.iter().enumerate() {
                match at[first + k] {
                    Some(f) if gone[k].trim() != file[f].trim() => out.push(words3(&gone[k], new, file[f]).ok_or_else(|| differs(&gone[k], file[f]))?),
                    _ => out.push(new.clone()),
                }
            }
        }
        Some(_) => {
            for &(k, f) in &here {
                if gone[k].trim() != file[f].trim() {
                    notes.push(format!("removed file line {} matched by similarity to search line {}", cut(file[f]), cut(&gone[k])));
                }
            }
        }
        None => out.extend(come.iter().cloned()),
    }
    *cursor = to + 1;
    Ok(())
}

fn differs(said: &str, is: &str) -> String {
    format!("the search text says {} where the file has {}", cut(said), cut(is))
}
fn cut(s: &str) -> String {
    let t: String = s.trim().chars().take(120).collect();
    format!("\"{t}\"")
}

/// the file's line, moved when only the indentation was changed by the edit
fn moved(line: &str, from: &str, to: &str) -> String {
    let lead = |s: &str| s[..s.len() - s.trim_start().len()].to_string();
    if line.trim().is_empty() || lead(from) == lead(to) {
        line.to_string()
    } else {
        lead(to) + line.trim_start()
    }
}

/// the file's line that the next line of the search from `k` on stands for
fn next_line(at: &[Option<usize>], k: usize, end: usize) -> usize {
    at[k.min(at.len())..].iter().flatten().next().copied().unwrap_or(end)
}

/// which line of the file each line of the search stands for, in order: the pairs that are alike the most in sum
fn align(file: &[&str], search: &[String], alike: impl Fn(&str, &str) -> f64) -> Vec<Option<usize>> {
    let (n, m) = (search.len(), file.len());
    let pair: Vec<Vec<f64>> = search
        .iter()
        .map(|s| {
            file.iter()
                .map(|f| match (s.trim(), f.trim()) {
                    ("", "") => 0.3,
                    ("", _) | (_, "") => 0.0,
                    // the same words, and the same indentation tells one "}" from the next
                    (a, b) if a == b => 1.2 + if s.trim_end() == f.trim_end() { 0.2 } else { 0.0 },
                    (a, b) => Some(alike(a, b)).filter(|v| *v >= 0.55).unwrap_or(0.0),
                })
                .collect()
        })
        .collect();
    // a line of the file skipped between two that are matched costs a little, so a lone "}" stands for the nearest one;
    // before the first and after the last match skipping is free
    let skip = |j: usize| if file[j].trim().is_empty() { 0.01 } else { 0.08 };
    let mut on = vec![vec![0.0f64; m + 1]; n + 1]; // something is matched already
    let mut off = vec![vec![0.0f64; m + 1]; n + 1];
    let with = |p: f64, rest: f64| if p > 0.0 { p + rest } else { f64::MIN };
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            let w = with(pair[i][j], on[i + 1][j + 1]);
            on[i][j] = w.max(on[i + 1][j]).max(on[i][j + 1] - skip(j));
            off[i][j] = w.max(off[i + 1][j]).max(off[i][j + 1]);
        }
    }
    let (mut i, mut j, mut begun, mut at) = (0, 0, false, vec![None; n]);
    while i < n && j < m {
        let t = if begun { &on } else { &off };
        if t[i][j] == with(pair[i][j], on[i + 1][j + 1]) {
            at[i] = Some(j);
            begun = true;
            i += 1;
            j += 1;
        } else if t[i][j] == t[i + 1][j] {
            i += 1;
        } else {
            j += 1;
        }
    }
    at
}

/// the longest run of pairs that are the same, in order
fn lcs(n: usize, m: usize, same: impl Fn(usize, usize) -> bool) -> Vec<(usize, usize)> {
    if n.saturating_mul(m) > 400_000 {
        return Vec::new();
    }
    let mut len = vec![vec![0u32; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            len[i][j] = if same(i, j) { len[i + 1][j + 1] + 1 } else { len[i + 1][j].max(len[i][j + 1]) };
        }
    }
    let (mut i, mut j, mut out) = (0, 0, Vec::new());
    while i < n && j < m {
        if same(i, j) && len[i][j] == len[i + 1][j + 1] + 1 {
            out.push((i, j));
            i += 1;
            j += 1;
        } else if len[i + 1][j] >= len[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    out
}

fn tokens(s: &str) -> Vec<&str> {
    let kind = |c: char| {
        if c.is_alphanumeric() || c == '_' {
            0
        } else if c.is_whitespace() {
            1
        } else {
            2
        }
    };
    let (mut out, mut from, mut last) = (Vec::new(), 0, 9);
    for (i, c) in s.char_indices() {
        let k = kind(c);
        if i > 0 && (k != last || k == 2) {
            out.push(&s[from..i]);
            from = i;
        }
        last = k;
    }
    if from < s.len() {
        out.push(&s[from..]);
    }
    out
}

/// one line, word by word: what changed from `said` to `want`, put into `is`; None where both changed the same words
fn words3(said: &str, want: &str, is: &str) -> Option<String> {
    let (s, w, f) = (tokens(said), tokens(want), tokens(is));
    if s.len().max(w.len()).max(f.len()) > 600 {
        return None;
    }
    let (sw, sf) = (lcs(s.len(), w.len(), |a, b| s[a] == w[b]), lcs(s.len(), f.len(), |a, b| s[a] == f[b]));
    let (in_w, in_f): (std::collections::HashMap<_, _>, std::collections::HashMap<_, _>) = (sw.into_iter().collect(), sf.into_iter().collect());
    let (mut out, mut a, mut b, mut c) = (String::new(), 0, 0, 0);
    for k in 0..=s.len() {
        let (x, y) = if k == s.len() {
            (w.len(), f.len())
        } else {
            match (in_w.get(&k), in_f.get(&k)) {
                (Some(&x), Some(&y)) => (x, y),
                _ => continue,
            }
        };
        let (s0, w0, f0) = (&s[a..k], &w[b..x], &f[c..y]);
        if s0 == w0 || w0 == f0 {
            out.push_str(&f0.concat());
        } else if s0 == f0 {
            out.push_str(&w0.concat());
        } else {
            return None;
        }
        if k < s.len() {
            out.push_str(s[k]);
        }
        (a, b, c) = (k + 1, x + 1, y + 1);
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn go(file: &str, search: &str, replace: &str) -> Result<String, String> {
        let f: Vec<&str> = file.split('\n').collect();
        let l = |s: &str| s.split('\n').map(str::to_string).collect::<Vec<_>>();
        merge(&f, &l(search), &l(replace), |a, b| if a.split(' ').next() == b.split(' ').next() { 0.9 } else { 0.1 }).map(|v| v.join("\n"))
    }

    #[test]
    fn the_models_slips_stay_out_of_the_file() {
        // a wrong number in a line nobody asked to change
        assert_eq!(go("a = 1\nlimit = 50\nb = 2", "a = 1\nlimit = 57\nb = 2", "a = 1\nlimit = 57\nb = 3").unwrap(), "a = 1\nlimit = 50\nb = 3");
        // a line the search left out stays; one it made up does not come in
        assert_eq!(go("a = 1\nlock()\nb = 2\nc = 3", "a = 1\nb = 2\nc = 3", "a = 1\nb = 2\nc = 4").unwrap(), "a = 1\nlock()\nb = 2\nc = 4");
        assert_eq!(go("a = 1\nb = 2", "a = 1\n// next\nb = 2", "a = 1\n// next\nb = 2\nc = 3").unwrap(), "a = 1\nb = 2\nc = 3");
        // the slip and the change in one line, on different words; on the same word it is refused
        assert_eq!(go("x = f(50, one)", "x = f(57, one)", "x = f(57, two)").unwrap(), "x = f(50, two)");
        assert!(go("x = f(50)", "x = f(57)", "x = f(58)").unwrap_err().contains("where the file has \"x = f(50)\""));
        // new lines beside a line the model never saw: nobody can say on which side
        assert!(go("a = 1\nlock()\nb = 2", "a = 1\nb = 2", "a = 1\nnew()\nb = 2").unwrap_err().contains("left out: \"lock()\""));
        // new lines before the first one, in a block that begins higher; a line that is not there cannot be changed
        assert_eq!(go("z = 0\na = 1\nb = 2", "a = 1\nb = 2", "new()\na = 1\nb = 2").unwrap(), "z = 0\nnew()\na = 1\nb = 2");
        assert!(go("a = 1\nb = 2", "a = 1\nghost()\nb = 2", "a = 1\nspirit()\nb = 2").unwrap_err().contains("not in the file: \"ghost()\""));
        // blank lines are the file's; a block that is moved in keeps the file's words
        assert_eq!(go("a = 1\n\nb = 2", "a = 1\nb = 2", "a = 1\nb = 3").unwrap(), "a = 1\n\nb = 3");
        assert_eq!(go("a = 50\nb = 2", "a = 57\nb = 2", "if x:\n  a = 57\n  b = 2").unwrap(), "if x:\n  a = 50\n  b = 2");
        // taking lines away
        assert_eq!(go("a = 1\nold = 50\nb = 2", "a = 1\nold = 57\nb = 2", "a = 1\nb = 2").unwrap(), "a = 1\nb = 2");
    }
}
