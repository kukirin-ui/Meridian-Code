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
use std::sync::{Arc, Mutex};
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

fn kill(group: i32, sig: i32) -> i32 {
    // SAFETY: kill(2) touches no memory; the group is one this process made with process_group(0)
    unsafe { libc::kill(-group, sig) }
}

/// Waits for `pid` to exit without reaping it so the zombie keeps `pid` pinned until its group is killed.
fn wait_exit_nowait(pid: i32) {
    // SAFETY: siginfo_t is plain data; zeroed memory is valid and lives through waitid(2)
    let mut info: libc::siginfo_t = unsafe { std::mem::zeroed() };
    loop {
        let r = unsafe { libc::waitid(libc::P_PID, pid as libc::id_t, &mut info, libc::WEXITED | libc::WNOWAIT) };
        if r == 0 || std::io::Error::last_os_error().raw_os_error() != Some(libc::EINTR) {
            return;
        }
    }
}

/// Kills `pid`'s process group while the zombie leader still pins `pid`, then reaps it for exit status and rusage.
fn reap_group(pid: i32, alive: &Mutex<bool>) -> ((i32, u32, u32), i32) {
    wait_exit_nowait(pid);
    let mut g = alive.lock().unwrap_or_else(|e| e.into_inner());
    let killed = kill(pid, libc::SIGKILL);
    *g = false;
    let r = crate::reap(pid);
    drop(g);
    (r, killed)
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
    let alive = Arc::new(Mutex::new(true));
    let (done_tx, done) = channel();
    let alive_w = alive.clone();
    thread::spawn(move || {
        let (r, _) = reap_group(pid, &alive_w);
        let _ = done_tx.send((r, Instant::now()));
        drop(kid);
    });
    let signal_alive = |sig: i32| {
        let g = alive.lock().unwrap_or_else(|e| e.into_inner());
        if *g {
            kill(pid, sig);
        }
    };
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
            signal_alive(libc::SIGTERM);
            asked = Some(now);
        }
        if asked.is_some_and(|t| now >= t + GRACE) || stopped && asked.is_some_and(|t| now >= t + Duration::from_millis(300)) {
            signal_alive(libc::SIGKILL);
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

/// Creates a brand-new empty run folder via atomic mkdir(2); never reuses an old folder or follows a symlink.
fn fresh_dir(base: &Path, id: &str, n: usize) -> Result<Folder, String> {
    let pid = std::process::id();
    for seq in 0u32..1000 {
        let name = if seq == 0 { format!("run-{id}-{n}") } else { format!("run-{id}-{n}-{pid}-{seq}") };
        let path = base.join(name);
        match fs::create_dir(&path) {
            Ok(()) => return Ok(Folder(path)),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("could not create a fresh run folder".into())
}

/// Keeps both stderr and stdout of a failed build within `cap` bytes.
fn merge_build(err: &mut Vec<u8>, out: &[u8], cap: usize) {
    if out.is_empty() {
        err.truncate(cap);
        return;
    }
    if err.is_empty() {
        err.extend_from_slice(&out[..out.len().min(cap)]);
        return;
    }
    let sep: &[u8] = if err.ends_with(b"\n") { b"" } else { b"\n" };
    if err.len() + sep.len() + out.len() <= cap {
        err.extend_from_slice(sep);
        err.extend_from_slice(out);
        return;
    }
    let avail = cap.saturating_sub(sep.len());
    let half = avail / 2;
    let err_keep = if out.len() <= avail - half { avail - out.len() } else { err.len().min(half) };
    let out_keep = avail.saturating_sub(err_keep);
    if err.len() > err_keep {
        let mark = b"\n[...]\n";
        if err_keep > mark.len() + 8 {
            let head = (err_keep - mark.len()) / 3;
            let tail = err_keep - mark.len() - head;
            let mut shrunk = Vec::with_capacity(err_keep);
            shrunk.extend_from_slice(&err[..head]);
            shrunk.extend_from_slice(mark);
            shrunk.extend_from_slice(&err[err.len() - tail..]);
            *err = shrunk;
        } else {
            err.truncate(err_keep);
        }
    }
    err.extend_from_slice(sep);
    err.extend_from_slice(&out[..out.len().min(out_keep)]);
}

/// One try from its files to its answer; None when another try passed meanwhile, or the job was stopped.
fn attempt(base: &Path, o: &Order, n: usize, raw_room: Option<usize>, over: &dyn Fn() -> bool) -> Option<Value> {
    let f = match fresh_dir(base, &o.id, n) {
        Ok(f) => f,
        Err(e) => return Some(json!({ "n": n, "error": e })),
    };
    let write = || -> Result<(), String> {
        fs::create_dir(f.0.join("tmp")).map_err(|e| e.to_string())?;
        fs::create_dir(f.0.join("src")).map_err(|e| e.to_string())?;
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
    let max_err = o.err_cap + 40;
    if which == "build" {
        let cap = raw_room.map_or(max_err, |raw| max_err.min(raw));
        merge_build(&mut r.err, &r.out, cap); // a compiler that speaks on its output is heard too
        r.out.clear();
    }
    let whole = r.out_bytes == r.out.len() || which == "build";
    let pass = which == "run" && !r.late && r.exit == 0 && whole && o.want.as_ref().is_none_or(|w| w.as_bytes() == r.out);
    let mut cut = !whole;
    if let Some(raw) = raw_room {
        if which == "run" {
            if r.out.len() + r.err.len() > raw {
                let half = raw / 2;
                let err_keep = if r.out.len() <= raw - half { (raw - r.out.len()).min(max_err) } else { r.err.len().min(half).min(max_err) };
                let out_keep = raw.saturating_sub(err_keep).min(o.out_cap);
                if r.out.len() > out_keep {
                    r.out.truncate(out_keep);
                    cut = true;
                }
                r.err.truncate(err_keep);
            } else {
                r.err.truncate(max_err);
            }
        }
    } else {
        if r.out.len() > o.out_cap {
            r.out.truncate(o.out_cap);
            cut = true;
        }
        r.err.truncate(max_err);
    }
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
    let room = if count == 1 {
        None
    } else {
        let done_len = 14 + o.key.len();
        let overhead = 250 + o.key.len();
        let b64_budget = ROOM.saturating_sub(done_len) / count;
        Some(b64_budget.saturating_sub(overhead).saturating_sub(8) * 3 / 4)
    };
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
    fn group_kill_runs_while_leader_pid_is_still_pinned() {
        use std::os::unix::process::CommandExt;
        let kid = std::process::Command::new("true").process_group(0).spawn().unwrap();
        let pid = kid.id() as i32;
        let alive = std::sync::Mutex::new(true);
        let ((code, _cpu_ms, peak_kb), killed) = super::reap_group(pid, &alive);
        let after = unsafe { libc::kill(-pid, 0) };
        drop(kid);
        assert_eq!(killed, 0, "kill(-pid, SIGKILL) should run while zombie still pins pid");
        assert_eq!(code, 0);
        assert!(peak_kb > 0, "rusage must still be returned by wait4 after waitid(WNOWAIT)");
        assert_eq!(after, -1, "leader must be reaped after reap_group");
        assert!(!*alive.lock().unwrap());
    }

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
