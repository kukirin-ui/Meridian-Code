//! Words the way the Java finds them: java.lang.Character.isLetterOrDigit and toLowerCase (tables from the JDK, Unicode 13).

use crate::unicode_tables::{LETTER_OR_DIGIT, TO_LOWER};

/// Character.isLetterOrDigit(int).
pub fn is_letter_or_digit(cp: u32) -> bool {
    if cp < 0x80 {
        return (cp as u8).is_ascii_alphanumeric();
    }
    LETTER_OR_DIGIT
        .binary_search_by(|&(lo, hi)| {
            if hi < cp {
                std::cmp::Ordering::Less
            } else if lo > cp {
                std::cmp::Ordering::Greater
            } else {
                std::cmp::Ordering::Equal
            }
        })
        .is_ok()
}

/// Character.toLowerCase(int).
pub fn to_lower(cp: u32) -> u32 {
    if cp < 0x80 {
        return (cp as u8).to_ascii_lowercase() as u32;
    }
    match TO_LOWER.binary_search_by_key(&cp, |&(c, _)| c) {
        Ok(i) => TO_LOWER[i].1,
        Err(_) => cp,
    }
}

fn push_cp(s: &mut String, cp: u32) {
    if let Some(c) = char::from_u32(cp) {
        s.push(c);
    }
}

/// Text.tokens: lower-case letter/digit runs over code points (any script); everything else splits.
pub fn tokens(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut b = String::new();
    for c in s.chars() {
        let cp = c as u32;
        if is_letter_or_digit(cp) {
            push_cp(&mut b, to_lower(cp));
        } else if !b.is_empty() {
            out.push(std::mem::take(&mut b));
        }
    }
    if !b.is_empty() {
        out.push(b);
    }
    out
}

/// Runs of letters and digits over UTF-16 units (Character.isLetterOrDigit(char)): a character outside the Basic
/// Multilingual Plane is two surrogate units and never a letter here, as in CardSearch. Calls take(word, units) per run.
pub(crate) fn utf16_runs(s: &str, mut take: impl FnMut(String, usize)) {
    let mut w = String::new();
    let mut units = 0usize;
    for c in s.chars() {
        let cp = c as u32;
        if cp < 0x10000 && is_letter_or_digit(cp) {
            push_cp(&mut w, to_lower(cp));
            units += 1;
            continue;
        }
        take(std::mem::take(&mut w), units);
        units = 0;
    }
    take(w, units);
}

/// FNV-1a over UTF-16 units (Text.fnv).
pub fn fnv(s: &str) -> i64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for u in s.encode_utf16() {
        h ^= u as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h as i64
}

/// Text.simhash: 64-bit SimHash of a token list.
pub fn simhash(toks: &[String]) -> i64 {
    let mut v = [0i32; 64];
    for t in toks {
        let h = fnv(t) as u64;
        for (i, x) in v.iter_mut().enumerate() {
            *x += if (h >> i) & 1 == 1 { 1 } else { -1 };
        }
    }
    v.iter().enumerate().fold(0u64, |o, (i, &x)| if x > 0 { o | (1u64 << i) } else { o }) as i64
}

/// Text.hamming.
pub fn hamming(a: i64, b: i64) -> u32 {
    (a ^ b).count_ones()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bmp_lower_stays_in_bmp() {
        for &(c, l) in TO_LOWER {
            if c < 0x10000 {
                assert!(l < 0x10000, "{c:X}");
            }
        }
    }
    #[test]
    fn tokens_split_identifiers() {
        assert_eq!(tokens("a_b.C ćŽ 42"), vec!["a", "b", "c", "ćž", "42"]);
    }
}
