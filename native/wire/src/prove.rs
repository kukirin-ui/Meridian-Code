//! `libmeridian_wire.so prove <order>` (the order's JSON in base64), or `prove < order.json`: programs tried under limits, many at once, the first that passes ends the rest.
//!
//! The Sandbox's run.sh did this for one program with some twenty-five processes of its own (date, base64, wc, find ..),
//! each a fork and an exec on a phone. This is one process: it writes the files, sets the limits, runs the build and the
//! program in a process group of their own, and reads what they say and cost. A repair hands over its candidates together
//! (`tries`: what each changes in `files`) and gets an answer for each as it ends.
//!
//! The rules are run.sh's: a private folder that is wiped, no input, limits on data memory, processor time, file size and
//! processes, a time limit over the whole group (exit 124). No network isolation and no filesystem jail: without root
//! Termux has neither.

use quick::{b64, cores};
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Write};
use std::os::unix::fs::MetadataExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicUsize, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant, SystemTime};

/// a program that has said this much is ended: run.sh's file limit was the same 64 MB
const FLOOD: usize = 64 * 1024 * 1024;
/// between the polite end and the other one (run.sh: timeout -k 3)
const GRACE: Duration = Duration::from_secs(3);
/// what all answers together may take: Core keeps the last 40,000 characters of a job
const ROOM: usize = 36_000;

static ASKED_TO_STOP: AtomicBool = AtomicBool::new(false);
extern "C" fn on_stop(_: i32) {
    ASKED_TO_STOP.store(true, Ordering::SeqCst);
}

#[derive(Clone)]
struct Order {
    key: String,
    id: String,
    files: Vec<(String, String)>,
    tries: Vec<Vec<(String, String)>>,
    build: String,
    cmd: String,
    build_s: u64,
    run_s: u64,
    mem_mb: u64,
    build_mem_mb: u64,
    out_cap: usize,
    err_cap: usize,
    /// None: exit 0 is the pass; else exit 0 and exactly this output
    want: Option<String>,
    judge: bool,
    at_once: usize,
}

fn word(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}
/// the paths the Sandbox takes: relative, plain letters, never upwards
fn plain(p: &str) -> bool {
    !p.is_empty() && p.len() < 200 && !p.starts_with('/') && !p.contains("..") && p.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-/".contains(&b))
}

fn files(v: Option<&Value>) -> Result<Vec<(String, String)>, String> {
    let mut o = vec![];
    for f in v.and_then(Value::as_array).into_iter().flatten() {
        let (p, t) = (f["path"].as_str().unwrap_or(""), f["text"].as_str().unwrap_or(""));
        if !plain(p) {
            return Err(format!("refused path: {p}"));
        }
        o.push((p.to_string(), t.to_string()));
    }
    Ok(o)
}

impl Order {
    fn read(t: &str) -> Result<Order, String> {
        let v: Value = serde_json::from_str(t).map_err(|e| format!("the order could not be read: {e}"))?;
        let s = |k: &str| v[k].as_str().unwrap_or("").to_string();
        let n = |k: &str, lo: u64, hi: u64, d: u64| v[k].as_u64().unwrap_or(d).clamp(lo, hi);
        let o = Order {
            key: s("key"),
            id: s("id"),
            files: files(v.get("files"))?,
            tries: v["tries"].as_array().into_iter().flatten().map(|t| files(Some(t))).collect::<Result<_, _>>()?,
            build: s("build"),
            cmd: s("cmd"),
            build_s: n("buildS", 1, 1200, 60),
            run_s: n("runS", 1, 600, 10),
            mem_mb: n("memMB", 16, 65_536, 512),
            build_mem_mb: n("buildMemMB", 16, 65_536, 1024),
            out_cap: n("outCap", 0, 1_000_000, 22_000) as usize,
            err_cap: n("errCap", 30, 100_000, 2400) as usize,
            want: v["want"].as_str().map(str::to_string),
            judge: v["judge"].as_bool().unwrap_or(false),
            at_once: n("atOnce", 1, 16, 1) as usize,
        };
        if !word(&o.key) || !word(&o.id) {
            return Err("bad session id".into());
        }
        if o.cmd.is_empty() {
            return Err("no run command".into());
        }
        if o.files.is_empty() {
            return Err("nothing to run".into());
        }
        Ok(o)
    }
}

/// a folder that is gone when its try is over, whatever happened
struct Folder(PathBuf);
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

struct Phase {
    exit: i32,
    late: bool,
    stopped: bool,
    ms: u64,
    cpu_ms: u32,
    peak_kb: u32,
    out: Vec<u8>,
    err: Vec<u8>,
    out_bytes: usize,
    err_bytes: usize,
}

/// The beginning of a text and its end, and how long it was: a compiler's first error and a program's last words both count.
struct Kept {
    head: Vec<u8>,
    tail: Vec<u8>,
    head_cap: usize,
    tail_cap: usize,
    n: usize,
}
impl Kept {
    fn new(head_cap: usize, tail_cap: usize) -> Kept {
        Kept { head: vec![], tail: vec![], head_cap, tail_cap, n: 0 }
    }
    fn add(&mut self, b: &[u8]) {
        self.n += b.len();
        let k = b.len().min(self.head_cap - self.head.len());
        self.head.extend_from_slice(&b[..k]);
        if self.tail_cap > 0 {
            self.tail.extend_from_slice(&b[k..]);
            if self.tail.len() > self.tail_cap * 8 {
                self.tail.drain(..self.tail.len() - self.tail_cap);
            }
        }
    }
    fn text(mut self, mark: &[u8]) -> Vec<u8> {
        if self.tail.len() > self.tail_cap {
            self.tail.drain(..self.tail.len() - self.tail_cap);
        }
        if self.n > self.head.len() + self.tail.len() {
            self.head.extend_from_slice(mark);
        }
        self.head.extend_from_slice(&self.tail);
        self.head
    }
}

/// A macro, because the resource's own type is another one on Android than on a desktop's Linux. Only for `pre_exec`:
/// setrlimit(2) reads one struct and is async-signal-safe. A phone that refuses a limit goes on without it.
macro_rules! limit {
    ($what:expr, $n:expr) => {{
        let r = libc::rlimit { rlim_cur: $n as libc::rlim_t, rlim_max: $n as libc::rlim_t };
        libc::setrlimit($what, &r);
    }};
}

fn kill(group: i32, sig: i32) {
    // SAFETY: kill(2) touches no memory; the group is one this process made with process_group(0)
    unsafe { libc::kill(-group, sig) };
}

#[allow(clippy::too_many_arguments)]
fn phase(line: &str, dir: &Path, secs: u64, mem_mb: u64, cpu_s: u64, procs: u64, o: &Order, over: &dyn Fn() -> bool) -> Result<Phase, String> {
    // a plain line ("python3 main.py") starts as it is, without a shell around it; what does not start so gets the shell and its words
    if let Some(w) = plain_line(line) {
        let mut c = Command::new(w[0]);
        c.args(&w[1..]);
        if let Ok(kid) = begin(c, dir, mem_mb, cpu_s, procs) {
            return follow(kid, secs, o, over);
        }
    }
    let mut c = Command::new("sh");
    c.arg("-c").arg(line);
    follow(begin(c, dir, mem_mb, cpu_s, procs).map_err(|e| format!("sh could not start: {e}"))?, secs, o, over)
}

/// The words of a line in which a shell would change nothing: no quote, variable, pattern, redirection or assignment.
fn plain_line(line: &str) -> Option<Vec<&str>> {
    let w: Vec<&str> = line.split(' ').filter(|w| !w.is_empty()).collect();
    let same = line.bytes().all(|b| b.is_ascii_alphanumeric() || b" ._/+-:,=@%".contains(&b));
    (same && !w.is_empty() && !w[0].contains('=')).then_some(w)
}

/// How many threads this user already has. RLIMIT_NPROC counts all of them, not only the new program's, so a limit of 256
/// was used up on a phone where Termux ran a build or a model, and the program could not start (fork: Try again).
fn running() -> u64 {
    // SAFETY: getuid(2) takes nothing and cannot fail
    let me = unsafe { libc::getuid() };
    let Ok(all) = fs::read_dir("/proc") else { return 0 };
    let mine = all.flatten().filter(|e| e.file_name().as_encoded_bytes().first().is_some_and(u8::is_ascii_digit) && e.metadata().is_ok_and(|m| m.uid() == me));
    mine.map(|e| fs::read_dir(e.path().join("task")).map_or(1, |t| t.count() as u64)).sum()
}

fn begin(mut c: Command, dir: &Path, mem_mb: u64, cpu_s: u64, procs: u64) -> std::io::Result<(Child, Instant)> {
    let procs = running() + procs;
    c.current_dir(dir.join("src")).env("TMPDIR", dir.join("tmp"));
    c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).process_group(0);
    // SAFETY: only setrlimit and prctl run between fork and exec, both async-signal-safe
    unsafe {
        c.pre_exec(move || {
            limit!(libc::RLIMIT_CORE, 0);
            limit!(libc::RLIMIT_DATA, mem_mb * 1024 * 1024);
            limit!(libc::RLIMIT_CPU, cpu_s);
            limit!(libc::RLIMIT_FSIZE, FLOOD as u64);
            limit!(libc::RLIMIT_NPROC, procs);
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL); // when this runner is killed outright, so is what it ran
            Ok(())
        });
    }
    let t0 = Instant::now();
    c.spawn().map(|k| (k, t0))
}

fn follow((mut kid, t0): (Child, Instant), secs: u64, o: &Order, over: &dyn Fn() -> bool) -> Result<Phase, String> {
    let pid = kid.id() as i32;
    let (tx, rx) = channel::<(u8, Vec<u8>)>();
    let pipes: [(u8, Option<Box<dyn Read + Send>>); 2] = [(0, kid.stdout.take().map(|p| Box::new(p) as _)), (1, kid.stderr.take().map(|p| Box::new(p) as _))];
    for (which, p) in pipes {
        let (tx, Some(mut p)) = (tx.clone(), p) else { continue };
        thread::spawn(move || {
            let mut b = vec![0u8; 65536];
            while let Ok(n) = p.read(&mut b) {
                if n == 0 || tx.send((which, b[..n].to_vec())).is_err() {
                    break;
                }
            }
        });
    }
    drop(tx);
    let (done_tx, done) = channel();
    thread::spawn(move || {
        let r = crate::reap(pid);
        let _ = done_tx.send((r, Instant::now()));
        drop(kid);
    });
    let (mut out, mut err) = (Kept::new(o.out_cap, 0), Kept::new(o.err_cap / 3, o.err_cap * 2 / 3));
    let (mut late, mut stopped, mut asked): (bool, bool, Option<Instant>) = (false, false, None);
    let end = t0 + Duration::from_secs(secs);
    let mut open = true;
    let ((code, cpu_ms, peak_kb), at) = loop {
        if let Ok(r) = done.try_recv() {
            break r;
        }
        let now = Instant::now();
        if asked.is_none() && (now >= end || out.n + err.n > FLOOD || over()) {
            late = now >= end;
            stopped = !late && over();
            kill(pid, libc::SIGTERM);
            asked = Some(now);
        }
        if asked.is_some_and(|t| now >= t + GRACE) || stopped && asked.is_some_and(|t| now >= t + Duration::from_millis(300)) {
            kill(pid, libc::SIGKILL);
        }
        let step = Duration::from_millis(if now - t0 < Duration::from_millis(200) { 2 } else { 10 });
        if open {
            match rx.recv_timeout(step) {
                Ok((0, b)) => out.add(&b),
                Ok((_, b)) => err.add(&b),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => open = false,
            }
        } else if let Ok(r) = done.recv_timeout(step) {
            break r;
        }
    };
    kill(pid, libc::SIGKILL); // what it left running in its group goes with it
    let until = Instant::now() + Duration::from_millis(300);
    while let Ok((w, b)) = rx.recv_timeout(until.saturating_duration_since(Instant::now())) {
        if w == 0 {
            out.add(&b)
        } else {
            err.add(&b)
        }
    }
    let (out_bytes, err_bytes) = (out.n, err.n);
    let exit = if late { 124 } else { code };
    Ok(Phase {
        exit,
        late,
        stopped,
        ms: (at - t0).as_millis() as u64,
        cpu_ms,
        peak_kb,
        out: out.text(b""),
        err: err.text(b"\n[... stderr cut ...]\n"),
        out_bytes,
        err_bytes,
    })
}

/// One try from its files to its answer; None when another try passed meanwhile, or the job was stopped.
fn attempt(base: &Path, o: &Order, n: usize, room: usize, over: &dyn Fn() -> bool) -> Option<Value> {
    let f = Folder(base.join(format!("run-{}-{n}", o.id)));
    let write = || -> Result<(), String> {
        fs::create_dir_all(f.0.join("tmp")).map_err(|e| e.to_string())?;
        let changed: &[(String, String)] = o.tries.get(n).map_or(&[], Vec::as_slice);
        let all = o.files.iter().filter(|(p, _)| !changed.iter().any(|(q, _)| q == p)).chain(changed);
        for (p, t) in all {
            let at = f.0.join("src").join(p);
            fs::create_dir_all(at.parent().unwrap_or(&f.0)).and_then(|()| fs::write(&at, t)).map_err(|e| format!("could not write {p}: {e}"))?;
        }
        Ok(())
    };
    let ran = write().and_then(|()| {
        if !o.build.is_empty() {
            let b = phase(&o.build, &f.0, o.build_s, o.build_mem_mb, o.build_s * 4, 512, o, over)?;
            if b.exit != 0 || b.stopped {
                return Ok(("build", b));
            }
        }
        phase(&o.cmd, &f.0, o.run_s, o.mem_mb, o.run_s + 2, 256, o, over).map(|r| ("run", r))
    });
    let (which, mut r) = match ran {
        Ok(x) => x,
        Err(e) => return Some(json!({ "n": n, "error": e })),
    };
    if r.stopped {
        return None;
    }
    if which == "build" {
        r.err.extend_from_slice(&r.out); // a compiler that speaks on its output is heard too
        r.out.clear();
    }
    let whole = r.out_bytes == r.out.len() || which == "build";
    let pass = which == "run" && !r.late && r.exit == 0 && whole && o.want.as_ref().is_none_or(|w| w.as_bytes() == r.out);
    let mut cut = !whole;
    if r.out.len() > room {
        r.out.truncate(room);
        cut = true;
    }
    r.err.truncate(o.err_cap + 40);
    Some(json!({ "n": n, "phase": which, "exit": r.exit, "timedOut": r.late, "ms": r.ms, "cpuMs": r.cpu_ms, "peakKb": r.peak_kb,
        "outBytes": r.out_bytes, "errBytes": r.err_bytes, "cut": cut, "pass": pass, "out": b64::encode(&r.out), "err": b64::encode(&r.err) }))
}

/// Folders a runner that was killed outright left behind (no session lasts three hours).
fn sweep(base: &Path) {
    for e in fs::read_dir(base).into_iter().flatten().flatten() {
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| SystemTime::now().duration_since(t).ok());
        let name = e.file_name().to_string_lossy().into_owned();
        if old.is_some_and(|d| d > Duration::from_secs(3 * 3600)) && (name.starts_with("run-") || name.starts_with("order-")) {
            let _ = fs::remove_dir_all(e.path()).or_else(|_| fs::remove_file(e.path()));
        }
    }
}

pub fn main() -> i32 {
    let mut t = String::new();
    let read = match std::env::args().nth(2) {
        Some(a) => b64::decode(&a).and_then(|b| String::from_utf8(b).ok()).map(|x| t = x).ok_or_else(|| "it is not base64".to_string()),
        None => std::io::stdin().read_to_string(&mut t).map(|_| ()).map_err(|e| e.to_string()),
    };
    if let Err(e) = read {
        println!("the order could not be read: {e}");
        return 2;
    }
    let o = match Order::read(&t) {
        Ok(o) => o,
        Err(e) => {
            println!("{e}");
            return 2;
        }
    };
    for s in [libc::SIGTERM, libc::SIGINT, libc::SIGHUP] {
        // SAFETY: the handler stores one atomic flag, which is all a handler may do
        unsafe { libc::signal(s, on_stop as *const () as libc::sighandler_t) };
    }
    // one program, or no more at once than there are fast cores: on those; many tries at once need all of them
    let fast = cores::fast();
    if o.at_once.min(o.tries.len().max(1)) <= fast.len() {
        cores::pin(&fast);
    }
    let base = PathBuf::from(std::env::var_os("HOME").unwrap_or_else(|| ".".into())).join("meridian-sandbox/gen");
    if let Err(e) = fs::create_dir_all(&base) {
        println!("could not make {}: {e}", base.display());
        return 3;
    }
    sweep(&base);
    let count = o.tries.len().max(1);
    let room = if count == 1 { o.out_cap } else { (ROOM / count * 3 / 4).saturating_sub(300 + o.err_cap).max(600).min(o.out_cap) };
    let (next, winner) = (AtomicUsize::new(0), AtomicI32::new(-1));
    let said = Mutex::new(std::io::stdout());
    thread::scope(|s| {
        for _ in 0..o.at_once.min(count) {
            s.spawn(|| loop {
                let over = || ASKED_TO_STOP.load(Ordering::SeqCst) || winner.load(Ordering::SeqCst) >= 0;
                let n = next.fetch_add(1, Ordering::SeqCst);
                if n >= count || over() {
                    return;
                }
                let Some(v) = attempt(&base, &o, n, room, &over) else { continue };
                if o.judge && v["pass"] == json!(true) {
                    let _ = winner.compare_exchange(-1, n as i32, Ordering::SeqCst, Ordering::SeqCst);
                }
                let mut w = said.lock().unwrap_or_else(|e| e.into_inner());
                let _ = writeln!(w, "__MSB{}_TRY__{v}", o.key).and_then(|()| w.flush());
            });
        }
    });
    if ASKED_TO_STOP.load(Ordering::SeqCst) {
        return 130;
    }
    println!("__MSB{}_DONE__", o.key);
    0
}

#[cfg(test)]
mod room {
    #[test]
    fn the_limit_starts_above_what_already_runs() {
        let before = super::running();
        assert!(before >= 1);
        let (go, stop) = std::sync::mpsc::channel::<()>();
        let stop = std::sync::Arc::new(std::sync::Mutex::new(stop));
        let held = stop.lock().unwrap();
        let kids: Vec<_> = (0..50)
            .map(|_| {
                let s = stop.clone();
                std::thread::spawn(move || drop(s.lock().map(|_| ())))
            })
            .collect();
        assert!(super::running() >= 50, "every thread counts");
        drop(held);
        drop(go);
        for k in kids {
            k.join().unwrap();
        }
    }
}
