//! How hard a message is, before any model sees it: 1 talk, 2 a quick question, 3 code and reasoning, 4 hard thinking. The
//! router (engine/router "engine.weigh") sends it to the smallest model that is strong enough, and the models never judge
//! themselves.
//!
//! Two parts, both without a model:
//! - `weigh`: points for what the text asks: deep verbs, code, an error, several tasks in one, conditions, amounts, a hard
//!   subject, length; less for a plain look-up. English and Croatian, whole words or word starts, letters folded.
//! - `past`: how each model did on this phone's most similar judged messages. Nearest neighbours over what really happened
//!   do as well as learned routers do (arxiv.org/abs/2505.12601), and plain words predict the kind of a question at least
//!   as well as sentence embeddings (arxiv.org/abs/2604.03455), so nothing has to be loaded for it.

use std::collections::{HashMap, HashSet};

/// The result of `weigh`. `why` names what counted, in plain words, for the line under the answer.
#[derive(Debug, Clone, PartialEq)]
pub struct Weight {
    pub need: u8,
    pub points: f64,
    pub why: Vec<&'static str>,
}

/// One earlier message whose answer was judged.
#[derive(Debug, Clone)]
pub struct Judged {
    pub text: String,
    pub model: String,
    pub passed: bool,
}

/// How a model did on the messages like this one. `close` is the similarity of the nearest (0 to 1).
#[derive(Debug, Clone, PartialEq)]
pub struct Record {
    pub model: String,
    pub seen: u32,
    pub passed: u32,
    pub close: f64,
}

/// words that ask for thinking; a trailing `*` is a word start
const DEEP: &[&str] = &[
    "why",
    "prove",
    "proof",
    "derive*",
    "analy*",
    "compar*",
    "evaluat*",
    "design*",
    "architect*",
    "optimi*",
    "refactor*",
    "debug*",
    "diagnos*",
    "plan",
    "strateg*",
    "tradeoff*",
    "trade-off*",
    "algorithm*",
    "investigat*",
    "reason*",
    "justif*",
    "critique",
    "review",
    "solve",
    "step-by-step",
    "in-depth",
    "thoroughly",
    "zasto",
    "dokaz*",
    "izvedi",
    "analiz*",
    "usporedi*",
    "procijeni*",
    "dizajniraj*",
    "osmisli*",
    "arhitektur*",
    "optimiz*",
    "refaktor*",
    "dijagnosticiraj*",
    "planiraj*",
    "strategij*",
    "algorit*",
    "istraz*",
    "obrazloz*",
    "rijesi*",
    "detaljno",
    "temeljito",
];
/// words that make something: hard only together with code or a big thing
const MAKE: &[&str] = &[
    "write",
    "build",
    "create",
    "implement*",
    "make",
    "develop",
    "code",
    "program",
    "add",
    "fix",
    "convert",
    "port",
    "napravi*",
    "napisi*",
    "izradi*",
    "implementiraj*",
    "dodaj*",
    "popravi*",
    "programiraj*",
    "prepravi*",
    "slozi*",
];
/// things that are code or run it
const CODE: &[&str] = &[
    "function",
    "class",
    "script",
    "python",
    "java",
    "javascript",
    "typescript",
    "kotlin",
    "rust",
    "bash",
    "shell",
    "sql",
    "regex",
    "api",
    "apk",
    "gradle",
    "compile*",
    "compiler",
    "json",
    "html",
    "css",
    "app",
    "code",
    "program",
    "library",
    "module",
    "test",
    "tests",
    "endpoint",
    "server",
    "database",
    "parser",
    "funkcij*",
    "klas*",
    "skript*",
    "aplikacij*",
    "kod",
    "modul*",
    "baz*",
    "posluzitelj*",
];
const ERROR: &[&str] = &[
    "error",
    "exception",
    "traceback",
    "segfault",
    "crash*",
    "panic",
    "undefined",
    "stacktrace",
    "failed",
    "fails",
    "failing",
    "gresk*",
    "rusi",
    "pada",
    "puca",
    "deadlock*",
    "race",
];
const HARD: &[&str] = &[
    "kernel",
    "bootloader",
    "firmware",
    "toolchain",
    "cross-compile*",
    "cryptograph*",
    "concurren*",
    "distributed",
    "consensus",
    "scheduler",
    "allocator",
    "theorem",
    "integral",
    "differential",
    "eigen*",
    "quantum",
    "bayes*",
    "assembly",
    "reverse-engineer*",
    "simd",
    "vulkan",
    "opencl",
    "speculative",
    "quantiz*",
    "kriptograf*",
    "teorem*",
    "derivacij*",
    "kvant*",
    "asembler*",
];
const LIMIT: &[&str] = &[
    "must",
    "without",
    "only",
    "exactly",
    "at-least",
    "at-most",
    "unless",
    "except",
    "ensure",
    "guarantee*",
    "mora",
    "moraju",
    "bez",
    "samo",
    "tocno",
    "najmanje",
    "najvise",
    "osim",
];
const LOOKUP: &[&str] = &[
    "what",
    "whats",
    "who",
    "when",
    "where",
    "which",
    "define",
    "meaning",
    "translate",
    "spell",
    "sto",
    "sta",
    "tko",
    "ko",
    "kad",
    "kada",
    "gdje",
    "koji",
    "koja",
    "koje",
    "prevedi",
    "znaci",
];
const TELL: &[&str] = &["explain", "list", "tell", "show", "give", "name", "summar*", "find", "objasni*", "nabroj*", "reci", "pokazi", "nadi", "sazm*"];
const AMOUNT: &[&str] =
    &["how-many", "how-much", "how-long", "how-far", "koliko", "average", "ratio", "percent*", "probability", "prosjek", "omjer", "posto*", "vjerojatnost*"];
const TALK: &[&str] = &[
    "hi", "hello", "hey", "yo", "bok", "cao", "ej", "hej", "zdravo", "pozdrav", "thanks", "thank", "thx", "hvala", "ok", "okay", "good", "morning", "evening",
    "night", "dobro", "jutro", "dobar", "dan", "laku", "noc", "vecer", "how", "are", "you", "kako", "si", "sup", "nice", "cool", "great", "super", "odlicno",
    "lol", "bye", "you", "very", "much", "puno", "lijepa",
];

/// lower case, Croatian letters folded, so "rijesi" finds "riješi"
pub(crate) fn fold(s: &str) -> String {
    s.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'č' | 'ć' => 'c',
            'š' => 's',
            'ž' => 'z',
            'đ' => 'd',
            _ => c,
        })
        .collect()
}
pub(crate) fn words(folded: &str) -> Vec<&str> {
    folded.split(|c: char| !(c.is_alphanumeric() || c == '-' || c == '+' || c == '#')).map(|w| w.trim_matches('-')).filter(|w| !w.is_empty()).collect()
}
fn is(w: &str, list: &[&str]) -> bool {
    list.iter().any(|p| p.strip_suffix('*').map_or(*p == w, |start| w.starts_with(start)))
}
/// the words, and each pair of neighbours joined ("at least" -> "at-least"), counted once each
fn hits(ws: &[&str], list: &[&str]) -> usize {
    let mut found: HashSet<String> = ws.iter().filter(|w| is(w, list)).map(|w| w.to_string()).collect();
    for p in ws.windows(2) {
        let two = format!("{}-{}", p[0], p[1]);
        if is(&two, list) {
            found.insert(two);
        }
    }
    found.len()
}
/// separate requests: list items, questions, and "and then" or ";" between verbs that make or think
fn tasks(text: &str, folded: &str, ws: &[&str]) -> usize {
    let items = text
        .lines()
        .filter(|l| {
            let t = l.trim_start();
            t.starts_with("- ")
                || t.starts_with("* ")
                || t.find(['.', ')']).is_some_and(|i| i > 0 && i <= 2 && t[..i].bytes().all(|b| b.is_ascii_digit()) && t[i + 1..].starts_with(' '))
        })
        .count();
    let questions = text.matches('?').count();
    let joins = [" and then ", " then ", " also ", ";", " zatim ", " onda ", " te ", " i jos "].iter().map(|j| folded.matches(j).count()).sum::<usize>();
    let verbs = hits(ws, MAKE) + hits(ws, DEEP);
    items.max(questions).max(if joins > 0 { verbs.min(joins + 1) } else { 1 }).max(1)
}

/// How hard is `text`? `files`: something is attached to work on; `images`: a picture is.
pub fn weigh(text: &str, files: bool, images: bool) -> Weight {
    let t = text.trim();
    let folded = fold(t);
    let ws = words(&folded);
    let n = ws.len();
    let done = |need, points, why| Weight { need, points, why };
    if n == 0 {
        return if files { done(3, 3.0, vec!["a file to read"]) } else { done(if images { 2 } else { 1 }, 0.0, vec![]) };
    }
    if !files && n <= 7 && ws.iter().all(|w| is(w, TALK)) {
        return done(1, 0.0, vec!["talk"]);
    }
    let mut p = 0.0;
    let mut why = Vec::new();
    let mut add = |points: f64, what: &'static str| {
        if points > 0.0 {
            p += points;
            why.push(what);
        }
    };
    let (deep, make, code, error, hard) = (hits(&ws, DEEP), hits(&ws, MAKE), hits(&ws, CODE), hits(&ws, ERROR), hits(&ws, HARD));
    let block = t.contains("```") || t.lines().filter(|l| l.trim_end().ends_with(['{', '}', ';'])).count() >= 2;
    let trace = t.contains("Traceback") || t.lines().filter(|l| l.trim_start().starts_with("at ") || l.contains("error:") || l.contains("Error:")).count() >= 2;
    add(1.2 * deep.min(3) as f64, "it asks to think it through");
    add(if make > 0 && code > 0 { 2.0 } else { 0.0 }, "it asks for code");
    add(if block { 1.6 } else { 0.0 }, "code to read");
    add(
        if trace {
            1.6
        } else if error > 0 {
            0.8
        } else {
            0.0
        },
        "an error",
    );
    add(
        if hard == 0 {
            0.0
        } else if deep + make > 0 {
            2.0
        } else {
            0.8
        },
        "a hard subject",
    );
    add((tasks(t, &folded, &ws) - 1).min(4) as f64 * 0.7, "several tasks");
    add(hits(&ws, LIMIT).min(4) as f64 * 0.35, "conditions");
    let numbers = ws.iter().filter(|w| w.starts_with(|c: char| c.is_ascii_digit())).count();
    add(if numbers >= 2 && hits(&ws, AMOUNT) > 0 { 2.0 } else { 0.0 }, "a sum in words");
    add(if n > 40 { (n as f64 / 40.0).log2().min(3.0) } else { 0.0 }, "a long message");
    add(if files { 2.0 } else { 0.0 }, "a file to read");
    /* a plain look-up: "what is java", "sto je kernel" */
    if n <= 12 && !block && make == 0 && deep == 0 && ws.iter().take(3).any(|w| is(w, LOOKUP)) {
        p -= 1.0;
    }
    let need = if p < 1.9 {
        2
    } else if p < 5.0 {
        3
    } else {
        4
    };
    let need = if need == 2 && n <= 3 && !t.contains('?') && p <= 0.0 && !images && !is(ws[0], TELL) && code + error + hard == 0 { 1 } else { need };
    done(need, (p.max(0.0) * 100.0).round() / 100.0, if need >= 3 { why } else { vec![] })
}

const NEAR: f64 = 0.2;
const NEIGHBOURS: usize = 12;

/// How each model did on the judged messages most like `text`. Rare words count more: two messages that share "kernel" are
/// closer than two that share "how".
pub fn past(text: &str, judged: &[Judged]) -> Vec<Record> {
    let set = |s: &str| -> HashSet<String> { words(&fold(s)).into_iter().filter(|w| w.len() > 2).map(|w| w.chars().take(6).collect()).collect() };
    let rows: Vec<HashSet<String>> = judged.iter().map(|j| set(&j.text)).collect();
    let me = set(text);
    let mut df: HashMap<&str, f64> = HashMap::new();
    for r in &rows {
        for w in r {
            *df.entry(w).or_default() += 1.0;
        }
    }
    let weight = |w: &String| (1.0 + (rows.len() as f64 + 1.0) / (df.get(w.as_str()).copied().unwrap_or(0.0) + 1.0)).ln();
    let mut near: Vec<(f64, &Judged)> = rows
        .iter()
        .zip(judged)
        .map(|(r, j)| {
            let both: f64 = me.intersection(r).map(weight).sum();
            let all: f64 = me.union(r).map(weight).sum();
            (if all > 0.0 { both / all } else { 0.0 }, j)
        })
        .filter(|(s, _)| *s >= NEAR)
        .collect();
    near.sort_by(|a, b| b.0.total_cmp(&a.0));
    let mut out: Vec<Record> = Vec::new();
    for (s, j) in near.into_iter().take(NEIGHBOURS) {
        let at = out.iter().position(|r| r.model == j.model).unwrap_or_else(|| {
            out.push(Record { model: j.model.clone(), seen: 0, passed: 0, close: s });
            out.len() - 1
        });
        out[at].seen += 1;
        out[at].passed += u32::from(j.passed);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// where a person would send it; the rules above were set with these, the regular expression before them had 35 of 53 right
    const SET: &[(u8, &str)] = &[
        (1, "bok"),
        (1, "hi, how are you?"),
        (1, "hvala puno"),
        (1, "good morning"),
        (1, "ok super"),
        (1, "laku noć"),
        (2, "what is java?"),
        (2, "što je kernel?"),
        (2, "who made linux?"),
        (2, "when was android 16 released"),
        (2, "what does json stand for?"),
        (2, "explain kv cache"),
        (2, "translate 'good evening' to german"),
        (2, "koji je glavni grad Portugala?"),
        (2, "which port does ssh use?"),
        (2, "what is a class in python?"),
        (2, "how do I exit vim?"),
        (2, "gdje se nalazi Vukovar?"),
        (2, "is bash a shell?"),
        (2, "koliko je 5 puta 7"),
        (2, "what does the ls command do"),
        (2, "give me a synonym for quick"),
        (2, "kako se kaže pas na engleskom"),
        (2, "how do i take a screenshot"),
        (2, "recommend a good movie"),
        (2, "what's the capital of france"),
        (2, "kad je bio drugi svjetski rat"),
        (2, "list the planets"),
        (2, "how old is the universe"),
        (2, "what is an apk file"),
        (3, "write a python function that parses json"),
        (3, "fix this code:\n```\ndef f(x) return x\n```"),
        (3, "why does my app crash on start?"),
        (3, "napiši bash skriptu za backup"),
        (3, "usporedi rust i c++ i analiziraj brzinu"),
        (3, "a train leaves at 9 with 60 km/h and another at 10 with 90 km/h, how long until they meet?"),
        (3, "compare sqlite and postgres and analyze which fits a phone app"),
        (3, "napravi aplikaciju koja prati potrošnju baterije"),
        (3, "debug: undefined is not a function in my javascript module"),
        (3, "koliko ima posto 40 od 250 ako dodam još 15 i podijelim s 4, objasni zašto"),
        (3, "refactor this kotlin class to use coroutines"),
        (3, "plan a strategy for launching my app"),
        (3, "convert this sql query to a kotlin function"),
        (3, "zašto mi server pada nakon 10 minuta, greška timeout"),
        (3, "write tests for the parser module"),
        (3, "solve x^2 - 5x + 6 = 0 and prove the roots"),
        (3, "riješi jednadžbu i dokaži rezultat"),
        (4, "design a distributed scheduler with consensus, prove it cannot deadlock, and write the code in rust"),
        (4, "analyze why the kernel panics, debug the allocator, and write a fix without changing the api"),
        (4, "osmisli arhitekturu aplikacije, usporedi baze, napiši kod servera i obrazloži zašto"),
        (4, "implement a lock-free concurrent queue in c++, prove it is correct, and optimize it with simd"),
        (4, "1. design the database\n2. write the server code in rust\n3. write tests\n4. explain the tradeoffs and why"),
        (4, "derive the gradient of the loss, implement it in python, optimize it for vulkan and compare with the cpu version"),
    ];

    #[test]
    fn sends_messages_where_a_person_would() {
        let wrong: Vec<String> =
            SET.iter().filter(|(n, t)| weigh(t, false, false).need != *n).map(|(n, t)| format!("{n} but {:?}: {t}", weigh(t, false, false))).collect();
        assert!(wrong.len() * 20 <= SET.len(), "{} of {} wrong:\n{}", wrong.len(), SET.len(), wrong.join("\n"));
    }
    #[test]
    fn never_two_steps_off() {
        for (n, t) in SET {
            assert!(weigh(t, false, false).need.abs_diff(*n) <= 1, "{t}");
        }
    }
    #[test]
    fn attachments_count() {
        assert_eq!(weigh("", false, true).need, 2);
        assert_eq!(weigh("what does this say", true, false).need, 2);
        assert!(weigh("summarise this and explain why it matters", true, false).need >= 3);
        assert_eq!(weigh("", false, false).need, 1);
    }
    #[test]
    fn long_or_strange_text_is_quick_and_safe() {
        let long = "ж{;?\n1. ".repeat(40_000);
        let t = std::time::Instant::now();
        assert!((1..=4).contains(&weigh(&long, false, false).need));
        assert!(t.elapsed().as_millis() < 2000);
    }
    #[test]
    fn remembers_how_models_did_on_messages_like_this() {
        let j = |text: &str, model: &str, passed| Judged { text: text.into(), model: model.into(), passed };
        let rows = [
            j("why does the kernel module fail to load", "small", false),
            j("kernel module fails to load on android", "small", false),
            j("the kernel module will not load", "big", true),
            j("what is the capital of france", "small", true),
        ];
        let r = past("my kernel module does not load, why", &rows);
        let of = |m: &str| r.iter().find(|x| x.model == m).cloned();
        assert_eq!(of("small").map(|x| (x.seen, x.passed)), Some((2, 0)));
        assert_eq!(of("big").map(|x| (x.seen, x.passed)), Some((1, 1)));
        assert!(past("play some music", &rows).is_empty());
    }
}
