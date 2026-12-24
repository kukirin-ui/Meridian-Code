//! Compact unified diff generator with 3 lines of context.

/// Generates a unified diff between `old` and `new` for `rel_path`.
pub fn unified_diff(rel_path: &str, old: &str, new: &str) -> String {
    if old == new {
        return String::new();
    }
    let old_lines: Vec<&str> = split_lines_no_eol(old);
    let new_lines: Vec<&str> = split_lines_no_eol(new);
    let old_has_nl = old.ends_with('\n');
    let new_has_nl = new.ends_with('\n');

    let ops = diff_lines(&old_lines, &new_lines);
    let hunks = build_hunks(&ops, 3);
    if hunks.is_empty() {
        let mut out = format!("--- a/{rel_path}\n+++ b/{rel_path}\n");
        if let Some(&last) = old_lines.last() {
            let n = old_lines.len();
            out.push_str(&format!("@@ -{n},1 +{n},1 @@\n"));
            out.push('-');
            out.push_str(last);
            out.push('\n');
            if !old_has_nl {
                out.push_str("\\ No newline at end of file\n");
            }
            out.push('+');
            out.push_str(last);
            out.push('\n');
            if !new_has_nl {
                out.push_str("\\ No newline at end of file\n");
            }
        } else {
            out.push_str("@@ -0,0 +0,0 @@\n");
        }
        return out;
    }

    let mut out = String::new();
    out.push_str(&format!("--- a/{rel_path}\n+++ b/{rel_path}\n"));

    for hunk in hunks {
        let mut old_start = 0usize;
        let mut new_start = 0usize;
        let mut old_count = 0usize;
        let mut new_count = 0usize;
        let mut first = true;

        for &op in &ops[hunk.start..hunk.end] {
            match op {
                DiffOp::Equal(oi, ni) => {
                    if first {
                        old_start = oi + 1;
                        new_start = ni + 1;
                        first = false;
                    }
                    old_count += 1;
                    new_count += 1;
                }
                DiffOp::Delete(oi, ni) => {
                    if first {
                        old_start = oi + 1;
                        new_start = ni + 1;
                        first = false;
                    }
                    old_count += 1;
                }
                DiffOp::Insert(oi, ni) => {
                    if first {
                        old_start = oi + 1;
                        new_start = ni + 1;
                        first = false;
                    }
                    new_count += 1;
                }
            }
        }
        if old_count == 0 && old_start > 0 {
            old_start -= 1;
        }
        if new_count == 0 && new_start > 0 {
            new_start -= 1;
        }
        out.push_str(&format!("@@ -{old_start},{old_count} +{new_start},{new_count} @@\n"));
        for &op in &ops[hunk.start..hunk.end] {
            match op {
                DiffOp::Equal(oi, ni) => {
                    out.push(' ');
                    out.push_str(old_lines[oi]);
                    out.push('\n');
                    if oi + 1 == old_lines.len() && ni + 1 == new_lines.len() && !old_has_nl && !new_has_nl {
                        out.push_str("\\ No newline at end of file\n");
                    }
                }
                DiffOp::Delete(oi, _) => {
                    out.push('-');
                    out.push_str(old_lines[oi]);
                    out.push('\n');
                    if oi + 1 == old_lines.len() && !old_has_nl {
                        out.push_str("\\ No newline at end of file\n");
                    }
                }
                DiffOp::Insert(_, ni) => {
                    out.push('+');
                    out.push_str(new_lines[ni]);
                    out.push('\n');
                    if ni + 1 == new_lines.len() && !new_has_nl {
                        out.push_str("\\ No newline at end of file\n");
                    }
                }
            }
        }
    }
    out
}

fn split_lines_no_eol(text: &str) -> Vec<&str> {
    if text.is_empty() {
        return Vec::new();
    }
    let mut lines: Vec<&str> = text.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)).collect();
    if text.ends_with('\n') && lines.last().is_some_and(|l| l.is_empty()) {
        lines.pop();
    }
    lines
}

#[derive(Clone, Copy)]
enum DiffOp {
    Equal(usize, usize),
    Delete(usize, usize),
    Insert(usize, usize),
}

struct HunkRange {
    start: usize,
    end: usize,
}

/// Fast line diff: trims common prefix/suffix, then runs LCS on the middle region
/// (falling back to a direct replace when the middle region is very large).
fn diff_lines(a: &[&str], b: &[&str]) -> Vec<DiffOp> {
    let mut prefix = 0usize;
    let min_len = a.len().min(b.len());
    while prefix < min_len && a[prefix] == b[prefix] {
        prefix += 1;
    }

    let mut suffix = 0usize;
    while suffix < (min_len - prefix) && a[a.len() - 1 - suffix] == b[b.len() - 1 - suffix] {
        suffix += 1;
    }

    let mut ops = Vec::with_capacity(a.len() + b.len());
    for i in 0..prefix {
        ops.push(DiffOp::Equal(i, i));
    }

    let a_mid = &a[prefix..a.len() - suffix];
    let b_mid = &b[prefix..b.len() - suffix];

    if a_mid.len() * b_mid.len() <= 200_000 {
        let m = a_mid.len();
        let n = b_mid.len();
        let mut dp = vec![0u32; (m + 1) * (n + 1)];
        let stride = n + 1;
        for i in (0..m).rev() {
            for j in (0..n).rev() {
                dp[i * stride + j] =
                    if a_mid[i] == b_mid[j] { dp[(i + 1) * stride + (j + 1)] + 1 } else { dp[(i + 1) * stride + j].max(dp[i * stride + (j + 1)]) };
            }
        }
        let mut i = 0usize;
        let mut j = 0usize;
        while i < m && j < n {
            if a_mid[i] == b_mid[j] {
                ops.push(DiffOp::Equal(prefix + i, prefix + j));
                i += 1;
                j += 1;
            } else if dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)] {
                ops.push(DiffOp::Delete(prefix + i, prefix + j));
                i += 1;
            } else {
                ops.push(DiffOp::Insert(prefix + i, prefix + j));
                j += 1;
            }
        }
        while i < m {
            ops.push(DiffOp::Delete(prefix + i, prefix + j));
            i += 1;
        }
        while j < n {
            ops.push(DiffOp::Insert(prefix + i, prefix + j));
            j += 1;
        }
    } else {
        for i in 0..a_mid.len() {
            ops.push(DiffOp::Delete(prefix + i, prefix));
        }
        for j in 0..b_mid.len() {
            ops.push(DiffOp::Insert(prefix + a_mid.len(), prefix + j));
        }
    }

    let a_tail = a.len() - suffix;
    let b_tail = b.len() - suffix;
    for k in 0..suffix {
        ops.push(DiffOp::Equal(a_tail + k, b_tail + k));
    }

    ops
}

fn build_hunks(ops: &[DiffOp], context: usize) -> Vec<HunkRange> {
    let mut ranges: Vec<HunkRange> = Vec::new();
    let mut i = 0usize;
    while i < ops.len() {
        if matches!(ops[i], DiffOp::Equal(_, _)) {
            i += 1;
            continue;
        }
        let start = i.saturating_sub(context);
        let mut end = i + 1;
        while end < ops.len() {
            if !matches!(ops[end], DiffOp::Equal(_, _)) {
                end += 1;
            } else {
                // Count consecutive equal ops; merge if <= 2 * context.
                let mut eq_end = end;
                while eq_end < ops.len() && matches!(ops[eq_end], DiffOp::Equal(_, _)) {
                    eq_end += 1;
                }
                if eq_end < ops.len() && eq_end - end <= context * 2 {
                    end = eq_end;
                } else {
                    end = (end + context).min(ops.len());
                    break;
                }
            }
        }
        ranges.push(HunkRange { start, end });
        i = end;
    }
    ranges
}
