//! Linear-time Thompson NFA regex engine (zero backtracking, no external crates).
//!
//! Supports: literals, `.`, `^`, `$`, `*`, `+`, `?`, `|`, `(...)`, `[...]`, `[^...]`,
//! `\d`, `\D`, `\w`, `\W`, `\s`, `\S`, `\t`, `\n`, `\r`, and escaped metacharacters.

#[derive(Clone, Debug)]
enum CharMatcher {
    Any,
    Literal(char),
    Digit(bool),
    Word(bool),
    Space(bool),
    Class { negated: bool, ranges: Vec<(char, char)> },
}

impl CharMatcher {
    fn matches(&self, ch: char) -> bool {
        match self {
            CharMatcher::Any => ch != '\n',
            CharMatcher::Literal(c) => ch == *c,
            CharMatcher::Digit(inv) => ch.is_ascii_digit() ^ *inv,
            CharMatcher::Word(inv) => (ch.is_ascii_alphanumeric() || ch == '_') ^ *inv,
            CharMatcher::Space(inv) => ch.is_ascii_whitespace() ^ *inv,
            CharMatcher::Class { negated, ranges } => {
                let hit = ranges.iter().any(|&(lo, hi)| ch >= lo && ch <= hi);
                hit ^ *negated
            }
        }
    }
}

#[derive(Clone, Debug)]
enum State {
    Match,
    StartAnchor(usize),
    EndAnchor(usize),
    Char(CharMatcher, usize),
    Split(usize, usize),
}

#[derive(Clone, Debug)]
pub struct Regex {
    states: Vec<State>,
    start: usize,
}

impl Regex {
    pub fn compile(pattern: &str) -> Result<Self, String> {
        let chars: Vec<char> = pattern.chars().collect();
        let mut p = Parser {
            chars: &chars,
            pos: 0,
            states: Vec::new(),
        };
        let frag = p.parse_alt()?;
        if p.pos < chars.len() {
            return Err(format!("unexpected '{}' in regex", chars[p.pos]));
        }
        let match_state = p.push(State::Match);
        p.patch(frag.outs, match_state);
        Ok(Regex {
            states: p.states,
            start: frag.start,
        })
    }

    /// Returns true if the regex matches anywhere inside `line`.
    pub fn is_match(&self, line: &str) -> bool {
        let chars: Vec<char> = line.chars().collect();
        let n = chars.len();
        let mut curr = Vec::with_capacity(self.states.len());
        let mut next = Vec::with_capacity(self.states.len());
        let mut seen = vec![0usize; self.states.len()];
        let mut gen = 1usize;

        for start_pos in 0..=n {
            curr.clear();
            gen += 1;
            self.add_state(self.start, start_pos == 0, start_pos == n, &mut curr, &mut seen, gen);
            if curr.iter().any(|&s| matches!(self.states[s], State::Match)) {
                return true;
            }
            for (offset, &ch) in chars[start_pos..].iter().enumerate() {
                let next_pos = start_pos + offset + 1;
                next.clear();
                gen += 1;
                for &s in &curr {
                    if let State::Char(ref m, target) = self.states[s] {
                        if m.matches(ch) {
                            self.add_state(
                                target,
                                false,
                                next_pos == n,
                                &mut next,
                                &mut seen,
                                gen,
                            );
                        }
                    }
                }
                std::mem::swap(&mut curr, &mut next);
                if curr.iter().any(|&s| matches!(self.states[s], State::Match)) {
                    return true;
                }
                if curr.is_empty() {
                    break;
                }
            }
        }
        false
    }

    fn add_state(
        &self,
        state: usize,
        at_start: bool,
        at_end: bool,
        list: &mut Vec<usize>,
        seen: &mut [usize],
        gen: usize,
    ) {
        let mut stack = vec![state];
        while let Some(s) = stack.pop() {
            if seen[s] == gen {
                continue;
            }
            seen[s] = gen;
            match self.states[s] {
                State::Split(a, b) => {
                    stack.push(b);
                    stack.push(a);
                }
                State::StartAnchor(target) => {
                    if at_start {
                        stack.push(target);
                    }
                }
                State::EndAnchor(target) => {
                    if at_end {
                        stack.push(target);
                    }
                }
                _ => list.push(s),
            }
        }
    }
}

struct Frag {
    start: usize,
    outs: Vec<OutPtr>,
}

#[derive(Copy, Clone)]
enum OutPtr {
    First(usize),
    Second(usize),
}

struct Parser<'a> {
    chars: &'a [char],
    pos: usize,
    states: Vec<State>,
}

impl<'a> Parser<'a> {
    fn push(&mut self, s: State) -> usize {
        let id = self.states.len();
        self.states.push(s);
        id
    }

    fn patch(&mut self, outs: Vec<OutPtr>, target: usize) {
        for out in outs {
            match out {
                OutPtr::First(idx) => match &mut self.states[idx] {
                    State::StartAnchor(t)
                    | State::EndAnchor(t)
                    | State::Char(_, t)
                    | State::Split(t, _) => *t = target,
                    State::Match => {}
                },
                OutPtr::Second(idx) => {
                    if let State::Split(_, t) = &mut self.states[idx] {
                        *t = target;
                    }
                }
            }
        }
    }

    fn parse_alt(&mut self) -> Result<Frag, String> {
        let mut left = self.parse_concat()?;
        while self.pos < self.chars.len() && self.chars[self.pos] == '|' {
            self.pos += 1;
            let right = self.parse_concat()?;
            let split = self.push(State::Split(left.start, right.start));
            let mut outs = left.outs;
            outs.extend(right.outs);
            left = Frag { start: split, outs };
        }
        Ok(left)
    }

    fn parse_concat(&mut self) -> Result<Frag, String> {
        let mut acc: Option<Frag> = None;
        while self.pos < self.chars.len() {
            let c = self.chars[self.pos];
            if c == ')' || c == '|' {
                break;
            }
            let item = self.parse_quant()?;
            acc = Some(match acc {
                None => item,
                Some(prev) => {
                    self.patch(prev.outs, item.start);
                    Frag {
                        start: prev.start,
                        outs: item.outs,
                    }
                }
            });
        }
        Ok(match acc {
            Some(f) => f,
            None => {
                // Empty match: split to same target (will be patched)
                let s = self.push(State::Split(0, 0));
                Frag {
                    start: s,
                    outs: vec![OutPtr::First(s), OutPtr::Second(s)],
                }
            }
        })
    }

    fn parse_quant(&mut self) -> Result<Frag, String> {
        let mut frag = self.parse_atom()?;
        while self.pos < self.chars.len() {
            match self.chars[self.pos] {
                '*' => {
                    self.pos += 1;
                    // Optional non-greedy '?'
                    if self.pos < self.chars.len() && self.chars[self.pos] == '?' {
                        self.pos += 1;
                    }
                    let split = self.push(State::Split(frag.start, 0));
                    self.patch(frag.outs, split);
                    frag = Frag {
                        start: split,
                        outs: vec![OutPtr::Second(split)],
                    };
                }
                '+' => {
                    self.pos += 1;
                    if self.pos < self.chars.len() && self.chars[self.pos] == '?' {
                        self.pos += 1;
                    }
                    let split = self.push(State::Split(frag.start, 0));
                    self.patch(frag.outs, split);
                    frag = Frag {
                        start: frag.start,
                        outs: vec![OutPtr::Second(split)],
                    };
                }
                '?' => {
                    self.pos += 1;
                    if self.pos < self.chars.len() && self.chars[self.pos] == '?' {
                        self.pos += 1;
                    }
                    let split = self.push(State::Split(frag.start, 0));
                    let mut outs = frag.outs;
                    outs.push(OutPtr::Second(split));
                    frag = Frag { start: split, outs };
                }
                _ => break,
            }
        }
        Ok(frag)
    }

    fn parse_atom(&mut self) -> Result<Frag, String> {
        let c = self.chars[self.pos];
        match c {
            '(' => {
                self.pos += 1;
                // Non-capturing (?:...)
                if self.pos + 1 < self.chars.len()
                    && self.chars[self.pos] == '?'
                    && self.chars[self.pos + 1] == ':'
                {
                    self.pos += 2;
                }
                let inner = self.parse_alt()?;
                if self.pos >= self.chars.len() || self.chars[self.pos] != ')' {
                    return Err("unclosed '(' in regex".to_string());
                }
                self.pos += 1;
                Ok(inner)
            }
            '^' => {
                self.pos += 1;
                let s = self.push(State::StartAnchor(0));
                Ok(Frag {
                    start: s,
                    outs: vec![OutPtr::First(s)],
                })
            }
            '$' => {
                self.pos += 1;
                let s = self.push(State::EndAnchor(0));
                Ok(Frag {
                    start: s,
                    outs: vec![OutPtr::First(s)],
                })
            }
            '.' => {
                self.pos += 1;
                let s = self.push(State::Char(CharMatcher::Any, 0));
                Ok(Frag {
                    start: s,
                    outs: vec![OutPtr::First(s)],
                })
            }
            '[' => self.parse_class(),
            '\\' => {
                self.pos += 1;
                if self.pos >= self.chars.len() {
                    return Err("trailing '\\' in regex".to_string());
                }
                let esc = self.chars[self.pos];
                self.pos += 1;
                let m = match esc {
                    'd' => CharMatcher::Digit(false),
                    'D' => CharMatcher::Digit(true),
                    'w' => CharMatcher::Word(false),
                    'W' => CharMatcher::Word(true),
                    's' => CharMatcher::Space(false),
                    'S' => CharMatcher::Space(true),
                    't' => CharMatcher::Literal('\t'),
                    'n' => CharMatcher::Literal('\n'),
                    'r' => CharMatcher::Literal('\r'),
                    other => CharMatcher::Literal(other),
                };
                let s = self.push(State::Char(m, 0));
                Ok(Frag {
                    start: s,
                    outs: vec![OutPtr::First(s)],
                })
            }
            '*' | '+' | '?' => Err(format!("nothing to repeat before '{c}' in regex")),
            other => {
                self.pos += 1;
                let s = self.push(State::Char(CharMatcher::Literal(other), 0));
                Ok(Frag {
                    start: s,
                    outs: vec![OutPtr::First(s)],
                })
            }
        }
    }

    fn parse_class(&mut self) -> Result<Frag, String> {
        self.pos += 1; // skip '['
        let negated = if self.pos < self.chars.len() && self.chars[self.pos] == '^' {
            self.pos += 1;
            true
        } else {
            false
        };
        let mut ranges = Vec::new();
        let start_pos = self.pos;
        while self.pos < self.chars.len() {
            if self.chars[self.pos] == ']' && self.pos > start_pos {
                self.pos += 1;
                let s = self.push(State::Char(CharMatcher::Class { negated, ranges }, 0));
                return Ok(Frag {
                    start: s,
                    outs: vec![OutPtr::First(s)],
                });
            }
            let ch = self.parse_class_char()?;
            if self.pos + 1 < self.chars.len()
                && self.chars[self.pos] == '-'
                && self.chars[self.pos + 1] != ']'
            {
                self.pos += 1;
                let hi = self.parse_class_char()?;
                ranges.push((ch, hi));
            } else {
                ranges.push((ch, ch));
            }
        }
        Err("unclosed '[' in regex".to_string())
    }

    fn parse_class_char(&mut self) -> Result<char, String> {
        let c = self.chars[self.pos];
        if c == '\\' {
            self.pos += 1;
            if self.pos >= self.chars.len() {
                return Err("trailing '\\' in character class".to_string());
            }
            let esc = self.chars[self.pos];
            self.pos += 1;
            Ok(match esc {
                't' => '\t',
                'n' => '\n',
                'r' => '\r',
                other => other,
            })
        } else {
            self.pos += 1;
            Ok(c)
        }
    }
}
