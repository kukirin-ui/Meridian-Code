//! Did a model really answer, without asking a model: the router (engine/router "engine.judge") lets a stronger one take over
//! when it did not. It never says that an answer is right, only that this is none.
//!
//! Loops: a short pattern that covers a large part of the text is what a degenerate answer looks like (coverage-based
//! repetition, arxiv.org/abs/2608.26676; Whisper's decoder falls back on its text's compression ratio for the same reason).
//! Here: one block of words four times in a row, or one line six times.

use crate::difficulty::{fold, words};

pub const NOTHING: &str = "gave no answer";
pub const GAVE_UP: &str = "asked for a stronger model";
pub const UNKNOWING: &str = "said it does not know";
pub const LOOP: &str = "went round in circles";
pub const ECHO: &str = "only repeated the question";
pub const SHORT: &str = "answered a hard question with a few words";

/// folded, whole words
const DOES_NOT_KNOW: &[&str] = &[
    "i do not know",
    "i don't know",
    "i am not sure",
    "i'm not sure",
    "i cannot help",
    "i can't help",
    "i cannot answer",
    "i can't answer",
    "i cannot do that",
    "i can't do that",
    "i am unable to answer",
    "i'm unable to answer",
    "i have no information",
    "i don't have information",
    "i don't have enough information",
    "i do not have enough information",
    "ne znam",
    "nisam siguran",
    "nisam sigurna",
    "nemam informacija",
    "nemam informacije",
    "nemam dovoljno informacija",
    "ne mogu odgovoriti",
    "ne mogu pomoci",
    "ne mogu ti pomoci",
    "ne mogu vam pomoci",
];

/// `need`: how hard the question was (difficulty::weigh, 0: unknown); `called`: the answer is a tool call.
pub fn weak(question: &str, reply: &str, need: u8, called: bool) -> Option<&'static str> {
    if called {
        return None;
    }
    let said = without_thinking(reply);
    let said = said.trim();
    if said.is_empty() {
        return Some(NOTHING);
    }
    let prose = fold(&prose_of(said)).replace('\u{2019}', "'");
    if words(&prose).contains(&"escalate") && said.contains("ESCALATE") {
        return Some(GAVE_UP);
    }
    let asked = fold(question).replace('\u{2019}', "'");
    let count = words(&prose).len();
    // a question about these very words ("translate: ne znam") is answered with them; a long answer that also names a doubt is one
    let about_it = DOES_NOT_KNOW.iter().any(|p| asked.contains(p));
    if !about_it && DOES_NOT_KNOW.iter().any(|p| find_phrase(&prose, p).is_some_and(|at| count <= 60 || (count <= 120 && at < 160))) {
        return Some(UNKNOWING);
    }
    if goes_round(said) {
        return Some(LOOP);
    }
    let (r, q) = (fold(said), fold(question));
    if words(&q).len() >= 4 && words(&r) == words(&q) {
        return Some(ECHO);
    }
    if need >= 3 && said.chars().count() < 40 && !said.contains("```") && !said.chars().any(|c| c.is_ascii_digit()) {
        return Some(SHORT);
    }
    None
}

/// without what stands in <think>..</think>; thinking that never ended leaves nothing after it
fn without_thinking(s: &str) -> String {
    let (mut out, mut rest) = (String::new(), s);
    while let Some(i) = rest.find("<think>") {
        out.push_str(&rest[..i]);
        match rest[i..].find("</think>") {
            Some(j) => rest = &rest[i + j + "</think>".len()..],
            None => return out,
        }
    }
    // a template that opens the thinking itself: only its end is in the text
    match rest.rfind("</think>") {
        Some(j) if out.trim().is_empty() => out.push_str(&rest[j + "</think>".len()..]),
        _ => out.push_str(rest),
    }
    out
}

/// without code blocks and quoted words
fn prose_of(s: &str) -> String {
    let (mut out, mut code) = (String::with_capacity(s.len()), false);
    for line in s.lines() {
        if line.trim_start().starts_with("```") {
            code = !code;
        } else if !code {
            let mut close: Option<char> = None;
            for c in line.chars() {
                match close {
                    Some(q) if c == q => close = None,
                    Some(_) => {}
                    None => match c {
                        '"' | '`' => close = Some(c),
                        '\u{201c}' => close = Some('\u{201d}'),
                        '\u{201e}' => close = Some('\u{201c}'),
                        _ => out.push(c),
                    },
                }
            }
            out.push('\n');
        }
    }
    out
}

fn find_phrase(text: &str, phrase: &str) -> Option<usize> {
    let letter = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
    text.match_indices(phrase)
        .find(|(i, p)| !letter(text[..*i].chars().next_back()) && !letter(text[i + p.len()..].chars().next()))
        .map(|(i, _)| i)
}

fn goes_round(s: &str) -> bool {
    // the same line again and again, whatever its number
    let mut seen = std::collections::HashMap::new();
    let mut code = false;
    for line in s.lines() {
        if line.trim_start().starts_with("```") {
            code = !code;
        }
        let l = line.trim_start_matches(|c: char| !c.is_alphabetic()).trim();
        if code || l.chars().count() < 12 {
            continue;
        }
        let n = seen.entry(l).or_insert(0);
        *n += 1;
        if *n >= 6 {
            return true;
        }
    }
    // one block of 1 to 40 words, four times in a row and 24 words or more (code: eight times)
    let round = |text: &str, times: usize| {
        let w: Vec<&str> = text.split_whitespace().collect();
        (1..=40usize.min(w.len() / times)).any(|p| {
            let need = (p * (times - 1)).max(24 - 24.min(p));
            let mut run = 0;
            (p..w.len()).any(|i| {
                run = if w[i] == w[i - p] { run + 1 } else { 0 };
                run >= need && w[i + 1 - p..=i].iter().any(|x| x.chars().filter(|c| c.is_alphabetic()).count() > 2)
            })
        })
    };
    round(&prose_of(s), 4) || round(s, 8)
}

#[cfg(test)]
mod tests {
    use super::*;

    const LONG: &str = "Android closes an app in the background when the memory runs low. First it frees the caches, then it ends the apps you used \
        longest ago. A foreground service with a visible notification is closed last. You can see it in logcat as lowmemorykiller. I'm not sure \
        which limit your phone's maker chose, but the order is the same on every phone. To keep Termux alive, turn off its battery \
        optimisation and keep its notification on.";

    #[test]
    fn no_answer_is_seen_and_an_answer_stays_one() {
        let round = "The kernel starts the driver and then the driver ".repeat(8);
        let lines = (1..9).map(|i| format!("{i}. Open the settings and check it again.\n")).collect::<String>();
        let table = "| a | b |\n|---|---|\n".to_string() + &"| 0 | 0 |\n".repeat(30);
        let zeros = format!("```c\nint t[] = {{ {} }};\n```", "0, ".repeat(60));
        let same_calls = format!("```python\n{}```", "    print(row)\n".repeat(5));
        let not_ended = "<think>First I look at the memory, then ".to_string() + &"I look again ".repeat(3);
        #[rustfmt::skip]
        let cases: &[(&str, &str, u8, Option<&str>)] = &[
            ("why is the sky blue?", "", 3, Some(NOTHING)),
            ("why is the sky blue?", "<think>the light</think>", 3, Some(NOTHING)),
            ("why is the sky blue?", &not_ended, 3, Some(NOTHING)),
            ("why is the sky blue?", "ESCALATE", 3, Some(GAVE_UP)),
            ("how do I escalate a ticket?", "You escalate a ticket from its menu: open it, choose Escalate, and write the reason.", 2, None),
            ("who wrote this library?", "I don't know.", 2, Some(UNKNOWING)),
            ("who wrote this library?", "I\u{2019}m not sure who wrote it.", 2, Some(UNKNOWING)),
            ("tko je napisao ovu knjigu?", "Nažalost, ne znam tko ju je napisao.", 2, Some(UNKNOWING)),
            ("koliko je sati u Tokiju?", "Nisam siguran, provjeri na internetu.", 2, Some(UNKNOWING)),
            ("kako da maknem root?", "Ne mogu ti pomoći s time.", 2, Some(UNKNOWING)),
            ("why does Android close my app?", LONG, 3, None),
            ("how do you say \"ne znam\" in English?", "It is \"I don't know\".", 1, None),
            ("prevedi: ne znam gdje je", "I don't know where it is.", 1, None),
            ("write a function that answers", "```python\ndef answer():\n    return \"I don't know\"\n```", 3, None),
            ("what does the driver do?", &round, 3, Some(LOOP)),
            ("how do I fix it?", &lines, 2, Some(LOOP)),
            ("make an empty table", &table, 2, None),
            ("an array of zeros in C", &zeros, 3, None),
            ("print the row five times", &same_calls, 3, None),
            ("what is the capital of France?", "What is the capital of France?", 2, Some(ECHO)),
            ("why does this deadlock and how do I prove it?", "Because of the lock.", 4, Some(SHORT)),
            ("solve 17 * 23 step by step", "391", 3, None),
            ("bok", "Bok! Kako si?", 1, None),
        ];
        let wrong: Vec<_> = cases.iter().filter(|(q, r, n, want)| weak(q, r, *n, false) != *want).map(|(q, r, n, w)| (q, weak(q, r, *n, false), w)).collect();
        assert!(wrong.is_empty(), "{wrong:#?}");
        assert_eq!(weak("what is the battery?", "", 2, true), None, "a tool call has no words");
    }
}
