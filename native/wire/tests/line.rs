//! The real program at the other end of a real socket.
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::net::{TcpListener, TcpStream};
use std::process::{Child, Command};
use std::time::{Duration, Instant};
use wire::frame::{self, End, Frame, Order};

struct Core {
    r: BufReader<TcpStream>,
    w: TcpStream,
    kid: Child,
}
impl Core {
    fn new() -> Core {
        Core::of(std::path::Path::new(env!("CARGO_BIN_EXE_meridian-wire")))
    }
    fn of(me: &std::path::Path) -> Core {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let kid = Command::new(me).args([l.local_addr().unwrap().port().to_string(), "tok".into()]).spawn().unwrap();
        let (s, _) = l.accept().unwrap();
        s.set_nodelay(true).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(20))).unwrap();
        let mut c = Core { w: s.try_clone().unwrap(), r: BufReader::new(s), kid };
        let mut t = String::new();
        c.r.read_line(&mut t).unwrap();
        assert_eq!(t, "tok\n");
        let h = c.next();
        assert_eq!((h.kind, h.body[..4].to_vec()), (frame::HELLO, frame::VERSION.to_le_bytes().to_vec()));
        c
    }
    fn next(&mut self) -> Frame {
        frame::read(&mut self.r).unwrap().expect("the line ended")
    }
    fn go(&mut self, id: u32, script: &str, merge: bool, limit_ms: u32) {
        let o = Order { merge, limit_ms, argv: vec!["bash".into(), "-c".into(), script.into()], env: vec!["WHO=core".into()], cwd: "/".into() };
        frame::write(&mut self.w, frame::START, id, &o.write()).unwrap();
    }
    /// everything until job `id` ends
    fn end(&mut self, id: u32) -> (String, String, End, Duration) {
        let (mut o, mut e, t) = (vec![], vec![], Instant::now());
        loop {
            let f = self.next();
            if f.job != id {
                continue;
            }
            match f.kind {
                frame::OUT => o.extend(f.body),
                frame::ERR => e.extend(f.body),
                frame::EXIT => return (String::from_utf8(o).unwrap(), String::from_utf8(e).unwrap(), End::read(&f.body).unwrap(), t.elapsed()),
                frame::REFUSED => panic!("refused: {}", String::from_utf8_lossy(&f.body)),
                _ => {}
            }
        }
    }
}
impl Drop for Core {
    fn drop(&mut self) {
        let _ = self.kid.kill();
        let _ = self.kid.wait();
    }
}

#[test]
fn a_command_gives_its_own_two_outputs_its_code_and_its_cost() {
    let mut c = Core::new();
    c.go(1, "echo \"$WHO $PWD\"; echo bad >&2; exit 7", false, 0);
    let (o, e, x, _) = c.end(1);
    assert_eq!((o.as_str(), e.as_str(), x.code, x.why), ("core /\n", "bad\n", 7, 0));
    assert!(x.peak_kb > 100, "no memory reading: {x:?}");
}

#[test]
fn joined_outputs_keep_their_order() {
    let mut c = Core::new();
    c.go(1, "for i in 1 2 3; do echo o$i; echo e$i >&2; done", true, 0);
    assert_eq!(c.end(1).0, "o1\ne1\no2\ne2\no3\ne3\n");
}

#[test]
fn many_run_at_once_and_none_mixes_with_another() {
    let mut c = Core::new();
    for i in 1..=40 {
        c.go(i, &format!("for k in 1 2 3; do echo {i}; done; exit {i}"), true, 0);
    }
    let (mut out, mut ended): (HashMap<u32, String>, usize) = (HashMap::new(), 0);
    while ended < 40 {
        let f = c.next();
        match f.kind {
            frame::OUT => out.entry(f.job).or_default().push_str(std::str::from_utf8(&f.body).unwrap()),
            frame::EXIT => {
                assert_eq!(End::read(&f.body).unwrap().code, f.job as i32);
                ended += 1;
            }
            _ => {}
        }
    }
    for i in 1..=40u32 {
        assert_eq!(out[&i], format!("{i}\n{i}\n{i}\n"));
    }
}

#[test]
fn a_stopped_command_takes_its_children_along_and_one_that_does_not_listen_is_killed() {
    let mut c = Core::new();
    c.go(1, "trap '' TERM; echo up; sleep 60 & wait; while :; do sleep 60; done", true, 0);
    while c.next().kind != frame::OUT {}
    frame::write(&mut c.w, frame::STOP, 1, &[]).unwrap();
    let (_, _, x, t) = c.end(1);
    assert_eq!((x.code, x.why), (128 + 9, 1));
    assert!(t < Duration::from_secs(8), "{t:?}");
}

#[test]
fn a_limit_ends_it_and_says_so() {
    let mut c = Core::new();
    c.go(1, "echo begun; sleep 60", true, 300);
    let (o, _, x, _) = c.end(1);
    assert_eq!((o.as_str(), x.why, x.code), ("begun\n", 2, 128 + 15));
}

#[test]
fn a_server_left_behind_does_not_hold_the_job_open() {
    let mut c = Core::new();
    c.go(1, "sleep 5 & echo started", true, 0);
    let (o, _, x, t) = c.end(1);
    assert_eq!((o.as_str(), x.code), ("started\n", 0));
    assert!(t < Duration::from_secs(4), "{t:?}");
}

#[test]
fn a_large_output_arrives_whole() {
    let mut c = Core::new();
    c.go(1, "head -c 3000000 /dev/zero | tr '\\0' x", true, 0);
    assert_eq!(c.end(1).0.len(), 3_000_000);
}

#[test]
fn what_cannot_start_and_what_cannot_be_read_is_refused_with_the_reason() {
    let mut c = Core::new();
    let o = Order { argv: vec!["/no/such/program".into()], ..Order::default() };
    frame::write(&mut c.w, frame::START, 1, &o.write()).unwrap();
    let f = c.next();
    assert_eq!((f.kind, f.job), (frame::REFUSED, 1));
    assert!(String::from_utf8_lossy(&f.body).contains("/no/such/program"));
    frame::write(&mut c.w, frame::START, 2, &[1, 2, 3]).unwrap();
    assert_eq!((c.next().kind, 1), (frame::REFUSED, 1));
}

#[test]
fn when_core_goes_a_running_command_is_finished_and_then_the_wire_ends() {
    let f = std::env::temp_dir().join(format!("wire-{}", std::process::id()));
    let mut c = Core::new();
    c.go(1, &format!("echo one; sleep 1; echo two; echo whole > {}", f.display()), true, 0);
    while c.next().kind != frame::OUT {}
    c.w.shutdown(std::net::Shutdown::Both).unwrap();
    let t = Instant::now();
    while c.kid.try_wait().unwrap().is_none() {
        assert!(t.elapsed() < Duration::from_secs(15), "the wire stayed");
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(std::fs::read_to_string(&f).unwrap(), "whole\n");
    let _ = std::fs::remove_file(&f);
}

#[test]
fn how_long_a_short_command_takes() {
    let mut c = Core::new();
    let mut t: Vec<Duration> = (1..=50)
        .map(|i| {
            let t0 = Instant::now();
            c.go(i, "true", true, 0);
            c.end(i);
            t0.elapsed()
        })
        .collect();
    t.sort();
    println!("on the line: median {:?}, slowest {:?}", t[25], t[49]);
    assert!(t[25] < Duration::from_millis(400));
}

#[test]
fn a_script_finds_the_project_reader_that_lies_beside_the_wire() {
    let dir = std::env::temp_dir().join(format!("wire-beside-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let me = dir.join("libmeridian_wire.so");
    std::fs::copy(env!("CARGO_BIN_EXE_meridian-wire"), &me).unwrap();
    let ask = |me: &std::path::Path| {
        let mut c = Core::of(me);
        c.go(1, "echo \"[$MERIDIAN_SCAN$MERIDIAN_EDIT][$MERIDIAN_WIRE]\"", false, 0);
        c.end(1).0
    };
    assert_eq!(ask(&me), format!("[][{}]\n", me.display()));
    std::fs::write(dir.join("libmeridian_scan.so"), "x").unwrap();
    assert_eq!(ask(&me), format!("[{}][{}]\n", dir.join("libmeridian_scan.so").display(), me.display()));
    std::fs::remove_dir_all(&dir).unwrap();
}

/// a file that grows while the job's grandchild runs, even one that made a session of its own
fn grows(f: &std::path::Path) -> bool {
    let n = || std::fs::metadata(f).map_or(0, |m| m.len());
    let a = n();
    std::thread::sleep(Duration::from_millis(250));
    n() > a
}
const BUSY: &str = "F=%F%; setsid sh -c 'while :; do echo x >> '$F'; sleep 0.02; done' & wait";

fn held(name: &str) -> (Core, std::path::PathBuf) {
    let f = std::env::temp_dir().join(format!("wire-hold-{}-{name}", std::process::id()));
    let _ = std::fs::remove_file(&f);
    let mut c = Core::new();
    c.go(1, &BUSY.replace("%F%", f.to_str().unwrap()), true, 0);
    std::thread::sleep(Duration::from_millis(200));
    assert!(grows(&f), "it runs");
    frame::write(&mut c.w, frame::HOLD, 1, &[]).unwrap();
    std::thread::sleep(Duration::from_millis(150));
    assert!(!grows(&f), "a held job stands still, with everything it started");
    (c, f)
}
fn sweep(f: &std::path::Path) {
    let _ = Command::new("pkill").args(["-KILL", "-f", f.to_str().unwrap()]).status();
    let _ = std::fs::remove_file(f);
}

#[test]
fn a_held_job_stands_still_and_goes_on_where_it_was() {
    let (mut c, f) = held("go");
    frame::write(&mut c.w, frame::GO, 1, &[]).unwrap();
    std::thread::sleep(Duration::from_millis(150));
    assert!(grows(&f), "it goes on");
    sweep(&f);
}

#[test]
fn a_held_job_goes_on_when_core_is_gone() {
    let (c, f) = held("left");
    c.w.shutdown(std::net::Shutdown::Both).unwrap();
    std::thread::sleep(Duration::from_millis(400));
    assert!(grows(&f), "a Core that died must not leave it frozen for ever");
    sweep(&f);
}

#[test]
fn a_held_job_can_be_stopped_and_its_limit_waits_with_it() {
    let mut c = Core::new();
    c.go(1, "sleep 30", true, 0);
    c.go(2, "sleep 0.5; echo done", true, 900);
    std::thread::sleep(Duration::from_millis(100));
    for id in [1, 2] {
        frame::write(&mut c.w, frame::HOLD, id, &[]).unwrap();
    }
    std::thread::sleep(Duration::from_millis(1200));
    frame::write(&mut c.w, frame::GO, 2, &[]).unwrap();
    let (o, _, e, _) = c.end(2);
    assert_eq!((o.as_str(), e.why), ("done\n", 0), "the time it stood still is not its own");
    frame::write(&mut c.w, frame::STOP, 1, &[]).unwrap();
    let (_, _, e, took) = c.end(1);
    assert_eq!(e.why, 1);
    assert!(took < Duration::from_millis(1200), "it ends at once, not by force after the grace: {took:?}");
}

#[test]
fn no_output_arrives_after_exit() {
    let mut c = Core::new();
    let jobs = 6u32;
    for id in 1..=jobs {
        c.go(id, "timeout 0.3 yes 0123456789abcdef & timeout 0.3 yes 0123456789abcdef >&2 & exit 0", false, 0);
    }
    let mut ended = std::collections::HashSet::new();
    let mut late = Vec::new();
    while ended.len() < jobs as usize {
        let f = c.next();
        match f.kind {
            frame::EXIT => {
                ended.insert(f.job);
            }
            frame::OUT | frame::ERR if ended.contains(&f.job) => {
                late.push((f.job, f.kind, f.body.len()));
            }
            _ => {}
        }
    }
    frame::write(&mut c.w, frame::PING, 0, b"after").unwrap();
    loop {
        let f = c.next();
        match f.kind {
            frame::PONG => break,
            frame::OUT | frame::ERR if ended.contains(&f.job) => {
                late.push((f.job, f.kind, f.body.len()));
            }
            _ => {}
        }
    }
    assert!(late.is_empty(), "frames arrived after EXIT: {late:?}");
}
