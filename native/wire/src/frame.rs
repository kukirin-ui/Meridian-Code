//! The line's language. One frame: u32 length (of what follows), u8 kind, u32 job, payload; numbers little-endian.
//! Core's half is core/work's TermuxWire.java; `VERSION` is said first, so an old wire is sent home and a new one started.

use std::io::{self, Read, Write};

pub const VERSION: u32 = 1;
/// the longest frame either side takes: a script is at most 1 MB, an output frame 64 KB
pub const MAX: usize = 4 * 1024 * 1024;

/* Core to the wire */
pub const START: u8 = 1;
pub const STOP: u8 = 2;
pub const PING: u8 = 3;
pub const QUIT: u8 = 4;
/// the Governor pauses a job (everything it started stops where it is), and lets it go on
pub const HOLD: u8 = 5;
pub const GO: u8 = 6;
/* the wire to Core */
pub const HELLO: u8 = 10;
pub const STARTED: u8 = 11;
pub const OUT: u8 = 12;
pub const ERR: u8 = 13;
pub const EXIT: u8 = 14;
pub const REFUSED: u8 = 15;
pub const PONG: u8 = 16;
pub const BYE: u8 = 17;

#[derive(Debug, PartialEq, Eq)]
pub struct Frame {
    pub kind: u8,
    pub job: u32,
    pub body: Vec<u8>,
}

pub fn write(w: &mut impl Write, kind: u8, job: u32, body: &[u8]) -> io::Result<()> {
    let mut f = Vec::with_capacity(9 + body.len());
    f.extend_from_slice(&(body.len() as u32 + 5).to_le_bytes());
    f.push(kind);
    f.extend_from_slice(&job.to_le_bytes());
    f.extend_from_slice(body);
    w.write_all(&f) // one write: with TCP_NODELAY a small frame is one packet
}

/// None at the end of the line (between two frames); an error inside one.
pub fn read(r: &mut impl Read) -> io::Result<Option<Frame>> {
    let mut n = [0u8; 4];
    let mut got = 0;
    while got < 4 {
        match r.read(&mut n[got..]) {
            Ok(0) if got == 0 => return Ok(None),
            Ok(0) => return Err(io::ErrorKind::UnexpectedEof.into()),
            Ok(k) => got += k,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
            Err(e) => return Err(e),
        }
    }
    let len = u32::from_le_bytes(n) as usize;
    if !(5..=MAX).contains(&len) {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "a frame of an impossible length"));
    }
    let mut b = vec![0u8; len];
    r.read_exact(&mut b)?;
    let job = u32::from_le_bytes([b[1], b[2], b[3], b[4]]);
    Ok(Some(Frame { kind: b[0], job, body: b.split_off(5) }))
}

/// What START carries: u8 flags (1: error output joins the output), u32 limit in ms (0: none), u16 count and the words of
/// the command, u16 count and the "NAME=value" pairs, the folder. A text is u32 length and UTF-8.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Order {
    pub merge: bool,
    pub limit_ms: u32,
    pub argv: Vec<String>,
    pub env: Vec<String>,
    pub cwd: String,
}

struct Cut<'a>(&'a [u8]);
impl<'a> Cut<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        if n > self.0.len() {
            return None;
        }
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        Some(a)
    }
    fn u16(&mut self) -> Option<u16> {
        self.take(2).map(|b| u16::from_le_bytes([b[0], b[1]]))
    }
    fn u32(&mut self) -> Option<u32> {
        self.take(4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }
    fn text(&mut self) -> Option<String> {
        let n = self.u32()? as usize;
        let t = String::from_utf8(self.take(n)?.to_vec()).ok()?;
        if t.contains('\0') {
            None
        } else {
            Some(t)
        }
    }
    fn texts(&mut self) -> Option<Vec<String>> {
        (0..self.u16()?).map(|_| self.text()).collect()
    }
}

impl Order {
    pub fn read(b: &[u8]) -> Option<Order> {
        let mut c = Cut(b);
        let o = Order { merge: c.take(1)?[0] & 1 != 0, limit_ms: c.u32()?, argv: c.texts()?, env: c.texts()?, cwd: c.text()? };
        if o.argv.is_empty() || !c.0.is_empty() {
            None
        } else {
            Some(o)
        }
    }
    pub fn write(&self) -> Vec<u8> {
        fn text(o: &mut Vec<u8>, t: &str) {
            o.extend_from_slice(&(t.len() as u32).to_le_bytes());
            o.extend_from_slice(t.as_bytes());
        }
        let mut o = vec![u8::from(self.merge)];
        o.extend_from_slice(&self.limit_ms.to_le_bytes());
        for l in [&self.argv, &self.env] {
            o.extend_from_slice(&(l.len() as u16).to_le_bytes());
            l.iter().for_each(|t| text(&mut o, t));
        }
        text(&mut o, &self.cwd);
        o
    }
}

/// What EXIT carries: how it ended, and what it cost.
#[derive(Debug, Default, PartialEq, Eq, Clone, Copy)]
pub struct End {
    /// the program's own code; 128 + the signal when a signal ended it (as a shell says it)
    pub code: i32,
    /// 0 it ended by itself, 1 Core stopped it, 2 its time was over
    pub why: u8,
    pub wall_ms: u32,
    pub cpu_ms: u32,
    pub peak_kb: u32,
}
impl End {
    pub fn write(&self) -> Vec<u8> {
        let mut o = self.code.to_le_bytes().to_vec();
        o.push(self.why);
        for n in [self.wall_ms, self.cpu_ms, self.peak_kb] {
            o.extend_from_slice(&n.to_le_bytes());
        }
        o
    }
    pub fn read(b: &[u8]) -> Option<End> {
        let mut c = Cut(b);
        Some(End { code: c.u32()? as i32, why: c.take(1)?[0], wall_ms: c.u32()?, cpu_ms: c.u32()?, peak_kb: c.u32()? })
    }
}
