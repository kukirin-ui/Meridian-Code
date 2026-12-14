//! Java semantics the ported Meridian logic relies on, so Rust gives the same bits as the Java it replaces.
//! Each function names the Java method it reproduces. Pure, no unsafe code.
#![forbid(unsafe_code)]

use std::cmp::Ordering;

/// Math.max(float, float): NaN if either is NaN; 0.0 is larger than -0.0.
pub fn max_f32(a: f32, b: f32) -> f32 {
    if a.is_nan() || b.is_nan() {
        return f32::NAN;
    }
    if a == 0.0 && b == 0.0 {
        return if a.is_sign_negative() { b } else { a };
    }
    if a >= b {
        a
    } else {
        b
    }
}
/// Math.min(float, float): NaN if either is NaN; -0.0 is smaller than 0.0.
pub fn min_f32(a: f32, b: f32) -> f32 {
    if a.is_nan() || b.is_nan() {
        return f32::NAN;
    }
    if a == 0.0 && b == 0.0 {
        return if a.is_sign_negative() { a } else { b };
    }
    if a <= b {
        a
    } else {
        b
    }
}
/// Math.max(double, double).
pub fn max_f64(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        return f64::NAN;
    }
    if a == 0.0 && b == 0.0 {
        return if a.is_sign_negative() { b } else { a };
    }
    if a >= b {
        a
    } else {
        b
    }
}
/// Math.min(double, double).
pub fn min_f64(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        return f64::NAN;
    }
    if a == 0.0 && b == 0.0 {
        return if a.is_sign_negative() { a } else { b };
    }
    if a <= b {
        a
    } else {
        b
    }
}
/// Float.compare: -0.0 before 0.0, every NaN equal and after everything else.
pub fn compare_f32(a: f32, b: f32) -> Ordering {
    match (a.is_nan(), b.is_nan()) {
        (true, true) => Ordering::Equal,
        (true, false) => Ordering::Greater,
        (false, true) => Ordering::Less,
        _ => a.total_cmp(&b),
    }
}
/// Double.compare.
pub fn compare_f64(a: f64, b: f64) -> Ordering {
    match (a.is_nan(), b.is_nan()) {
        (true, true) => Ordering::Equal,
        (true, false) => Ordering::Greater,
        (false, true) => Ordering::Less,
        _ => a.total_cmp(&b),
    }
}
/// Math.round(double): the closest long, ties toward positive infinity; NaN is 0; saturates at the long range.
pub fn round_f64(v: f64) -> i64 {
    if v.is_nan() {
        return 0;
    }
    let f = v.floor();
    let r = if v - f >= 0.5 { f + 1.0 } else { f };
    r as i64
}

/// The shortest decimal digits that round-trip v (finite, non-zero) and the exponent: |v| = 0.d1d2.. * 10^exp.
fn shortest_digits(v: f64) -> (String, i32) {
    let s = format!("{:e}", v.abs());
    let (mant, exp) = s.split_once('e').unwrap_or((&s, "0"));
    let digits: String = mant.chars().filter(char::is_ascii_digit).collect();
    let e: i32 = exp.parse().unwrap_or(0);
    let digits = digits.trim_end_matches('0').to_string();
    if digits.is_empty() {
        ("0".to_string(), 1)
    } else {
        (digits, e + 1)
    }
}

/// Double.toString(double): plain for 1e-3 <= |v| < 1e7 ("12.5", "3.0"), otherwise "1.25E-5"; NaN, Infinity.
pub fn double_to_string(v: f64) -> String {
    if v.is_nan() {
        return "NaN".into();
    }
    if v.is_infinite() {
        return if v > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    let sign = if v.is_sign_negative() { "-" } else { "" };
    if v == 0.0 {
        return format!("{sign}0.0");
    }
    let (d, e) = shortest_digits(v);
    let a = v.abs();
    if (1e-3..1e7).contains(&a) {
        if e <= 0 {
            format!("{sign}0.{}{}", "0".repeat((-e) as usize), d)
        } else if (e as usize) >= d.len() {
            format!("{sign}{}{}.0", d, "0".repeat(e as usize - d.len()))
        } else {
            format!("{sign}{}.{}", &d[..e as usize], &d[e as usize..])
        }
    } else {
        let frac = if d.len() > 1 { &d[1..] } else { "0" };
        format!("{sign}{}.{}E{}", &d[..1], frac, e - 1)
    }
}

/// String.format(Locale.ROOT, "%.Nf", v): Java rounds the shortest decimal digits of v half up.
pub fn format_fixed(v: f64, prec: usize) -> String {
    if v.is_nan() {
        return "NaN".into();
    }
    if v.is_infinite() {
        return if v > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    let sign = if v.is_sign_negative() { "-" } else { "" };
    if v == 0.0 {
        return if prec == 0 { format!("{sign}0") } else { format!("{sign}0.{}", "0".repeat(prec)) };
    }
    let (d, e) = shortest_digits(v);
    let mut ds: Vec<u8> = d.bytes().map(|b| b - b'0').collect();
    let mut point = e;
    if point <= 0 {
        let mut z = vec![0u8; (1 - point) as usize];
        z.extend(ds);
        ds = z;
        point = 1;
    }
    let keep = point as usize + prec;
    if ds.len() > keep {
        let up = ds[keep] >= 5;
        ds.truncate(keep);
        if up {
            let mut i = keep;
            loop {
                if i == 0 {
                    ds.insert(0, 1);
                    point += 1;
                    break;
                }
                i -= 1;
                if ds[i] == 9 {
                    ds[i] = 0;
                } else {
                    ds[i] += 1;
                    break;
                }
            }
        }
    }
    while ds.len() < point as usize + prec {
        ds.push(0);
    }
    let int: String = ds[..point as usize].iter().map(|x| (b'0' + x) as char).collect();
    let frac: String = ds[point as usize..point as usize + prec].iter().map(|x| (b'0' + x) as char).collect();
    if prec == 0 {
        format!("{sign}{int}")
    } else {
        format!("{sign}{int}.{frac}")
    }
}

/// String.hashCode() over the UTF-16 units of s.
pub fn string_hash(s: &str) -> i32 {
    s.encode_utf16().fold(0i32, |h, u| h.wrapping_mul(31).wrapping_add(u as i32))
}

/// String.length(): UTF-16 units.
pub fn utf16_len(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}

/// s.substring(0, n) when s is longer than n UTF-16 units. A cut through a surrogate pair leaves the pair out: Java would
/// keep a lone high surrogate, which a Rust string (and Android's UTF-8 hand-over of text) cannot carry.
pub fn clip_utf16(s: &str, n: usize) -> &str {
    let mut units = 0;
    for (i, c) in s.char_indices() {
        if units + c.len_utf16() > n {
            return &s[..i];
        }
        units += c.len_utf16();
    }
    s
}

/// StrictMath.log: fdlibm e_log.c, the algorithm the Java specification requires for StrictMath, bit for bit.
#[allow(clippy::excessive_precision)] // the constants are fdlibm's, digit for digit
pub fn strict_log(x: f64) -> f64 {
    const LN2_HI: f64 = 6.93147180369123816490e-01;
    const LN2_LO: f64 = 1.90821492927058770002e-10;
    const TWO54: f64 = 1.80143985094819840000e+16;
    const LG1: f64 = 6.666666666666735130e-01;
    const LG2: f64 = 3.999999999940941908e-01;
    const LG3: f64 = 2.857142874366239149e-01;
    const LG4: f64 = 2.222219843214978396e-01;
    const LG5: f64 = 1.818357216161805012e-01;
    const LG6: f64 = 1.531383769920937332e-01;
    const LG7: f64 = 1.479819860511658591e-01;
    let mut x = x;
    let mut hx = (x.to_bits() >> 32) as i32;
    let lx = x.to_bits() as u32;
    let mut k: i32 = 0;
    if hx < 0x00100000 {
        if ((hx & 0x7fffffff) as u32 | lx) == 0 {
            return f64::NEG_INFINITY;
        }
        if hx < 0 {
            return f64::NAN;
        }
        k -= 54;
        x *= TWO54;
        hx = (x.to_bits() >> 32) as i32;
    }
    if hx >= 0x7ff00000 {
        return x + x;
    }
    k += (hx >> 20) - 1023;
    hx &= 0x000fffff;
    let i = (hx + 0x95f64) & 0x100000;
    x = f64::from_bits((((hx | (i ^ 0x3ff00000)) as u32 as u64) << 32) | (x.to_bits() & 0xffff_ffff));
    k += i >> 20;
    let f = x - 1.0;
    if (0x000fffff & (2 + hx)) < 3 {
        if f == 0.0 {
            if k == 0 {
                return 0.0;
            }
            let dk = k as f64;
            return dk * LN2_HI + dk * LN2_LO;
        }
        let r = f * f * (0.5 - 0.33333333333333333 * f);
        if k == 0 {
            return f - r;
        }
        let dk = k as f64;
        return dk * LN2_HI - ((r - dk * LN2_LO) - f);
    }
    let s = f / (2.0 + f);
    let dk = k as f64;
    let z = s * s;
    let mut i = hx - 0x6147a;
    let w = z * z;
    let j = 0x6b851 - hx;
    let t1 = w * (LG2 + w * (LG4 + w * LG6));
    let t2 = z * (LG1 + w * (LG3 + w * (LG5 + w * LG7)));
    i |= j;
    let r = t2 + t1;
    if i > 0 {
        let hfsq = 0.5 * f * f;
        if k == 0 {
            f - (hfsq - s * (hfsq + r))
        } else {
            dk * LN2_HI - ((hfsq - (s * (hfsq + r) + dk * LN2_LO)) - f)
        }
    } else if k == 0 {
        f - s * (f - r)
    } else {
        dk * LN2_HI - ((s * (f - r) - dk * LN2_LO) - f)
    }
}

/// java.util.Random: the 48-bit linear congruential generator; nextDouble and nextGaussian as the JDK specifies them.
#[derive(Clone, Debug)]
pub struct JavaRandom {
    seed: u64,
    next_gaussian: Option<f64>,
}

impl JavaRandom {
    const MULT: u64 = 0x5DEECE66D;
    const MASK: u64 = (1 << 48) - 1;
    /// new Random(seed).
    pub fn new(seed: i64) -> Self {
        JavaRandom { seed: (seed as u64 ^ Self::MULT) & Self::MASK, next_gaussian: None }
    }
    /// next(bits).
    pub fn next(&mut self, bits: u32) -> i32 {
        self.seed = self.seed.wrapping_mul(Self::MULT).wrapping_add(0xB) & Self::MASK;
        (self.seed >> (48 - bits)) as i64 as i32
    }
    /// nextDouble().
    pub fn next_double(&mut self) -> f64 {
        let hi = (self.next(26) as i64) << 27;
        let lo = self.next(27) as i64;
        (hi + lo) as f64 * (1.0 / (1u64 << 53) as f64)
    }
    /// nextLong().
    pub fn next_long(&mut self) -> i64 {
        ((self.next(32) as i64) << 32).wrapping_add(self.next(32) as i64)
    }
    /// nextGaussian(): the polar method with StrictMath.log and StrictMath.sqrt; the second value is kept for the next call.
    pub fn next_gaussian(&mut self) -> f64 {
        if let Some(g) = self.next_gaussian.take() {
            return g;
        }
        loop {
            let v1 = 2.0 * self.next_double() - 1.0;
            let v2 = 2.0 * self.next_double() - 1.0;
            let s = v1 * v1 + v2 * v2;
            if s < 1.0 && s != 0.0 {
                let m = (-2.0 * strict_log(s) / s).sqrt();
                self.next_gaussian = Some(v2 * m);
                return v1 * m;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn java_text() {
        assert_eq!(double_to_string(1.0), "1.0");
        assert_eq!(double_to_string(12.345), "12.345");
        assert_eq!(double_to_string(0.001), "0.001");
        assert_eq!(double_to_string(0.0001), "1.0E-4");
        assert_eq!(double_to_string(1e7), "1.0E7");
        assert_eq!(double_to_string(-2.5e-7), "-2.5E-7");
        assert_eq!(double_to_string(1234567.0), "1234567.0");
        assert_eq!(format_fixed(1.25, 1), "1.3");
        assert_eq!(format_fixed(0.04, 1), "0.0");
        assert_eq!(format_fixed(0.05, 1), "0.1");
        assert_eq!(format_fixed(9.96, 1), "10.0");
        assert_eq!(format_fixed(-0.04, 1), "-0.0");
        assert_eq!(format_fixed(12.5, 0), "13");
        assert_eq!(format_fixed(0.4, 0), "0");
        assert_eq!(format_fixed(1500.0, 1), "1500.0");
    }
    #[test]
    fn java_math() {
        assert_eq!(round_f64(2.5), 3);
        assert_eq!(round_f64(-2.5), -2);
        assert_eq!(round_f64(0.49999999999999994), 0);
        assert!(max_f32(f32::NAN, 1.0).is_nan());
        assert!(max_f32(-0.0, 0.0).is_sign_positive());
        assert_eq!(compare_f64(-0.0, 0.0), Ordering::Less);
        assert_eq!(compare_f64(f64::NAN, f64::INFINITY), Ordering::Greater);
        assert_eq!(string_hash("hello"), 99162322);
        assert_eq!(utf16_len("a\u{1F642}"), 3);
        assert_eq!(clip_utf16("a\u{1F642}b", 2), "a");
    }
    #[test]
    fn java_random_first_value() {
        assert_eq!(JavaRandom::new(42).next(32), -1170105035);
    }
}
