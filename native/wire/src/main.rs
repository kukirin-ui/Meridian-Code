//! meridian-wire: `libmeridian_wire.so <port> <token>`, started once by Core through Termux's RUN_COMMAND and run from Core's
//! own library folder. It calls Core on 127.0.0.1, says the token, and stays: from then on a command is a frame on an open
//! line instead of an Android intent, a service start, two shells and a netcat.
//!
//! It holds no rights of its own: it runs as Termux, takes commands only from the connection it opened itself to the port it
//! was started with, listens nowhere, and goes when Core says so, when nothing was asked for `IDLE`, or when the line is
//! gone and the last command has ended (an install is not cut in half because Core was restarted).

mod prove;

use std::collections::HashMap;
use std::env;
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpStream};
use std::os::unix::process::CommandExt;
use std::process::{Command, ExitCode, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use wire::frame::{self, End, Order};

/// asked nothing for this long: the wire goes, so Termux does not stay awake for it
const IDLE: Duration = Duration::from_secs(600);
/// a stopped command has this long to end by itself
const GRACE: Duration = Duration::from_millis(1500);
/// output that is still in the pipe when the command has ended; a server it left behind may hold the pipe for ever
const DRAIN: Duration = Duration::from_millis(200);

struct Job {
    pid: i32,
    /// it stands still: nothing of it runs, and its time limit does not either
    held: AtomicBool,
    ended: AtomicBool,
    why: AtomicU8,
    gone: Condvar,
    lock: Mutex<()>,
}

struct Line {
    out: Mutex<Option<TcpStream>>,
    jobs: Mutex<HashMap<u32, Arc<Job>>>,
    left: Condvar,
}

impl Line {
    /// Sends one frame; after the first failure the line counts as gone, the socket is shut so listen() ends at once.
    fn write_locked(g: &mut Option<TcpStream>, kind: u8, job: u32, body: &[u8]) {
        if let Some(s) = g.as_mut() {
            if frame::write(s, kind, job, body).is_err() {
                let _ = s.shutdown(std::net::Shutdown::Both);
                *g = None;
            }
        }
    }
    fn say(&self, kind: u8, job: u32, body: &[u8]) {
        let mut g = self.out.lock().unwrap_or_else(|e| e.into_inner());
        Self::write_locked(&mut g, kind, job, body);
    }
    fn say_open(&self, kind: u8, job: u32, body: &[u8], cut: &AtomicBool) {
        let mut g = self.out.lock().unwrap_or_else(|e| e.into_inner());
        if !cut.load(Ordering::SeqCst) {
            Self::write_locked(&mut g, kind, job, body);
        }
    }
    fn exit(&self, job: u32, body: &[u8], cut: &AtomicBool) {
        let mut g = self.out.lock().unwrap_or_else(|e| e.into_inner());
        cut.store(true, Ordering::SeqCst);
        Self::write_locked(&mut g, frame::EXIT, job, body);
    }
    fn jobs(&self) -> std::sync::MutexGuard<'_, HashMap<u32, Arc<Job>>> {
        self.jobs.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn signal(pid: i32, sig: i32) {
    // SAFETY: kill(2) has no memory effects; the group is the one this process made for its own child (process_group(0))
    unsafe { libc::kill(-pid, sig) };
}

/// A command and everything under it, whatever group or session a child made for itself (nohup, timeout).
fn tree(root: i32) -> Vec<i32> {
    let mut kin: Vec<(i32, i32)> = vec![];
    for e in std::fs::read_dir("/proc").into_iter().flatten().flatten() {
        let Some(pid) = e.file_name().to_str().and_then(|n| n.parse::<i32>().ok()) else { continue };
        // "pid (name) state ppid ...": the name may hold anything, so what follows its last bracket is read
        let Ok(s) = std::fs::read_to_string(e.path().join("stat")) else { continue };
        if let Some(up) = s.rsplit_once(')').and_then(|(_, t)| t.split_whitespace().nth(1)?.parse().ok()) {
            kin.push((pid, up));
        }
    }
    let mut out = vec![root];
    let mut i = 0;
    while i < out.len() {
        out.extend(kin.iter().filter(|k| k.1 == out[i]).map(|k| k.0).collect::<Vec<_>>());
        i += 1;
    }
    out
}

/// Stops a job where it is, or lets it go on. Parents stop first, and the tree is read again until nothing new is in it.
fn hold(job: &Job, on: bool) {
    let _g = job.lock.lock().unwrap_or_else(|e| e.into_inner());
    if job.ended.load(Ordering::SeqCst) || job.held.swap(on, Ordering::SeqCst) == on {
        return;
    }
    let mut seen: Vec<i32> = vec![];
    loop {
        let new: Vec<i32> = tree(job.pid).into_iter().filter(|p| !seen.contains(p)).collect();
        for p in &new {
            // SAFETY: kill(2) has no memory effects; the processes are this job's own
            unsafe { libc::kill(*p, if on { libc::SIGSTOP } else { libc::SIGCONT }) };
        }
        if new.is_empty() {
            break;
        }
        seen.extend(new);
    }
    job.gone.notify_all();
}

/// Ends a command and everything it started in its group: TERM, and KILL when it does not listen.
fn stop(job: &Arc<Job>, why: u8) {
    if job.why.compare_exchange(0, why, Ordering::SeqCst, Ordering::SeqCst).is_err() {
        return;
    }
    let job = job.clone();
    thread::spawn(move || {
        let g = job.lock.lock().unwrap_or_else(|e| e.into_inner());
        if job.ended.load(Ordering::SeqCst) {
            return;
        }
        signal(job.pid, libc::SIGTERM);
        if job.held.swap(false, Ordering::SeqCst) {
            // a job that stands still hears nothing until it goes on
            for p in tree(job.pid) {
                // SAFETY: as in hold()
                unsafe { libc::kill(p, libc::SIGCONT) };
            }
        }
        let (_g, _) = job.gone.wait_timeout_while(g, GRACE, |_| !job.ended.load(Ordering::SeqCst)).unwrap_or_else(|e| e.into_inner());
        if !job.ended.load(Ordering::SeqCst) {
            signal(job.pid, libc::SIGKILL);
        }
    });
}

/// Carries one pipe to Core as it fills; after `cut` it still empties the pipe (whoever holds it must not die of SIGPIPE).
fn carry(line: Arc<Line>, id: u32, kind: u8, mut from: impl Read + Send + 'static, cut: Arc<AtomicBool>, done: Sender<()>) {
    thread::spawn(move || {
        let mut b = vec![0u8; 65536];
        loop {
            match from.read(&mut b) {
                Ok(0) => break,
                Ok(n) => {
                    if !cut.load(Ordering::Relaxed) {
                        line.say_open(kind, id, &b[..n], &cut);
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
                Err(_) => break,
            }
        }
        let _ = done.send(());
    });
}

/// Waits for the child itself and reads what it cost (wait4: std's wait gives no usage).
pub(crate) fn reap(pid: i32) -> (i32, u32, u32) {
    let mut st = 0;
    // SAFETY: rusage is plain numbers, all-zero is a valid value; both pointers live through the call
    let mut u: libc::rusage = unsafe { std::mem::zeroed() };
    loop {
        let r = unsafe { libc::wait4(pid, &mut st, 0, &mut u) };
        if r == pid {
            break;
        }
        if r < 0 && std::io::Error::last_os_error().raw_os_error() != Some(libc::EINTR) {
            return (-1, 0, 0);
        }
    }
    let code = if libc::WIFEXITED(st) { libc::WEXITSTATUS(st) } else { 128 + libc::WTERMSIG(st) };
    #[allow(clippy::unnecessary_cast)] // a 32-bit phone's timeval is 32 bits wide
    let ms = |t: libc::timeval| t.tv_sec as i64 * 1000 + t.tv_usec as i64 / 1000;
    (code, (ms(u.ru_utime) + ms(u.ru_stime)).clamp(0, i64::from(u32::MAX)) as u32, (u.ru_maxrss as i64).clamp(0, i64::from(u32::MAX)) as u32)
}

fn start(line: &Arc<Line>, id: u32, o: Order) {
    let mut c = Command::new(&o.argv[0]);
    c.args(&o.argv[1..]).stdin(Stdio::null()).process_group(0);
    if !o.cwd.is_empty() {
        c.current_dir(&o.cwd);
    }
    if let Ok(me) = env::current_exe() {
        // the project reader (native/scan), the editor (native/edit) and the search server (native/search) lie beside this program in Core's library folder
        for (name, lib) in [("MERIDIAN_SCAN", "libmeridian_scan.so"), ("MERIDIAN_EDIT", "libmeridian_edit.so"), ("MERIDIAN_SEARCH", "libmeridian_search.so")] {
            let p = me.with_file_name(lib);
            if p.is_file() {
                c.env(name, p);
            }
        }
        c.env("MERIDIAN_WIRE", me); // a script finds the runner (prove.rs) by this, and knows by it that there is one
    }
    for e in &o.env {
        if let Some((k, v)) = e.split_once('=') {
            c.env(k, v);
        }
    }
    let t0 = Instant::now();
    let (tx, rx) = channel();
    let cut = Arc::new(AtomicBool::new(false));
    let mut pipes = 1;
    let spawned = if o.merge {
        std::io::pipe().and_then(|(r, w)| {
            c.stdout(w.try_clone()?).stderr(w);
            let k = c.spawn()?;
            Ok((k, Some(r)))
        })
    } else {
        c.stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map(|k| (k, None))
    };
    drop(c); // the command keeps the pipe's writing ends; the reader would never see its end
    let (mut kid, joined) = match spawned {
        Ok(x) => x,
        Err(e) => return line.say(frame::REFUSED, id, format!("{}: {e}", o.argv[0]).as_bytes()),
    };
    let job = Arc::new(Job {
        pid: kid.id() as i32,
        held: AtomicBool::new(false),
        ended: AtomicBool::new(false),
        why: AtomicU8::new(0),
        gone: Condvar::new(),
        lock: Mutex::new(()),
    });
    line.jobs().insert(id, job.clone());
    line.say(frame::STARTED, id, &kid.id().to_le_bytes());
    if let Some(r) = joined {
        carry(line.clone(), id, frame::OUT, r, cut.clone(), tx);
    } else {
        pipes = 2;
        if let Some(p) = kid.stdout.take() {
            carry(line.clone(), id, frame::OUT, p, cut.clone(), tx.clone());
        }
        if let Some(p) = kid.stderr.take() {
            carry(line.clone(), id, frame::ERR, p, cut.clone(), tx);
        }
    }
    if o.limit_ms > 0 {
        let (job, limit) = (job.clone(), Duration::from_millis(u64::from(o.limit_ms)));
        thread::spawn(move || {
            let mut g = job.lock.lock().unwrap_or_else(|e| e.into_inner());
            let (mut left, ended) = (limit, || job.ended.load(Ordering::SeqCst));
            while !ended() && !left.is_zero() {
                if job.held.load(Ordering::SeqCst) {
                    g = job.gone.wait(g).unwrap_or_else(|e| e.into_inner());
                } else {
                    let t = Instant::now();
                    g = job.gone.wait_timeout(g, left).unwrap_or_else(|e| e.into_inner()).0;
                    left = left.saturating_sub(t.elapsed());
                }
            }
            let over = !ended();
            drop(g);
            if over {
                stop(&job, 2);
            }
        });
    }
    let line = line.clone();
    thread::spawn(move || {
        let (code, cpu_ms, peak_kb) = reap(job.pid);
        let wall_ms = t0.elapsed().as_millis().min(u128::from(u32::MAX)) as u32;
        {
            let _g = job.lock.lock().unwrap_or_else(|e| e.into_inner());
            job.ended.store(true, Ordering::SeqCst);
            job.gone.notify_all();
        }
        let until = Instant::now() + DRAIN;
        for _ in 0..pipes {
            if rx.recv_timeout(until.saturating_duration_since(Instant::now())) == Err(RecvTimeoutError::Timeout) {
                break;
            }
        }
        line.exit(id, &End { code, why: job.why.load(Ordering::SeqCst), wall_ms, cpu_ms, peak_kb }.write(), &cut);
        line.jobs().remove(&id);
        line.left.notify_all();
        drop(kid);
    });
}

fn main() -> ExitCode {
    let a: Vec<String> = env::args().collect();
    if a.get(1).is_some_and(|w| w == "prove") {
        return ExitCode::from(prove::main() as u8);
    }
    let (Some(port), Some(token)) = (a.get(1).and_then(|p| p.parse::<u16>().ok()), a.get(2)) else {
        eprintln!("usage: meridian-wire <port> <token>   (Meridian Core starts it)\n       meridian-wire prove < order.json");
        return ExitCode::from(2);
    };
    let Ok(s) = TcpStream::connect((Ipv4Addr::LOCALHOST, port)) else {
        eprintln!("meridian-wire: Core does not answer on 127.0.0.1:{port}");
        return ExitCode::from(1);
    };
    let _ = s.set_nodelay(true);
    let Ok(mut w) = s.try_clone() else { return ExitCode::from(1) };
    if writeln!(w, "{token}").is_err() {
        return ExitCode::from(1);
    }
    let line = Arc::new(Line { out: Mutex::new(Some(w)), jobs: Mutex::new(HashMap::new()), left: Condvar::new() });
    let mut hello = frame::VERSION.to_le_bytes().to_vec();
    hello.extend_from_slice(&std::process::id().to_le_bytes());
    line.say(frame::HELLO, 0, &hello);
    let _ = s.set_read_timeout(Some(IDLE));
    listen(&line, s);
    /* the line is gone, or Core said goodbye: what still runs ends by itself, unheard */
    let held: Vec<Arc<Job>> = line.jobs().values().cloned().collect();
    held.iter().for_each(|j| hold(j, false)); // nobody is left to say when: a held job goes on
    let mut g = line.jobs();
    while !g.is_empty() {
        g = line.left.wait(g).unwrap_or_else(|e| e.into_inner());
    }
    ExitCode::SUCCESS
}

fn listen(line: &Arc<Line>, mut s: TcpStream) {
    let mut peek = [0u8; 1];
    loop {
        /* waiting is done on the first byte alone, so a time limit never falls inside a frame */
        match s.peek(&mut peek) {
            Ok(0) => return,
            Ok(_) => {}
            Err(e) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {
                if line.jobs().is_empty() {
                    line.say(frame::BYE, 0, &[]);
                    return;
                }
                continue;
            }
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => return,
        }
        let Ok(Some(f)) = frame::read(&mut s) else { return };
        match f.kind {
            frame::START => match Order::read(&f.body) {
                Some(_) if line.jobs().contains_key(&f.job) => line.say(frame::REFUSED, f.job, b"this job's number is in use"),
                Some(o) => start(line, f.job, o),
                None => line.say(frame::REFUSED, f.job, b"the order could not be read"),
            },
            frame::STOP => {
                let j = line.jobs().get(&f.job).cloned();
                if let Some(j) = j {
                    stop(&j, 1);
                }
            }
            frame::HOLD | frame::GO => {
                let j = line.jobs().get(&f.job).cloned();
                if let Some(j) = j {
                    hold(&j, f.kind == frame::HOLD);
                }
            }
            frame::PING => line.say(frame::PONG, f.job, &f.body),
            frame::QUIT => return,
            _ => {} // a newer Core may say more than this wire knows
        }
    }
}

#[cfg(test)]
mod wire_tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn a_broken_write_half_closes_the_read_half_at_once() {
        let l = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = l.local_addr().unwrap().port();
        let s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        let (_core, _) = l.accept().unwrap();
        let w = s.try_clone().unwrap();
        w.shutdown(std::net::Shutdown::Write).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let line = Arc::new(Line { out: Mutex::new(Some(w)), jobs: Mutex::new(HashMap::new()), left: Condvar::new() });
        let l2 = line.clone();
        let t = thread::spawn(move || listen(&l2, s));
        thread::sleep(Duration::from_millis(50));
        let t0 = Instant::now();
        line.say(frame::PONG, 0, b"broken");
        let (tx, rx) = channel();
        thread::spawn(move || {
            let _ = t.join();
            let _ = tx.send(());
        });
        assert!(rx.recv_timeout(Duration::from_secs(1)).is_ok(), "listen() stayed blocked after write failed ({:?})", t0.elapsed());
    }
}
