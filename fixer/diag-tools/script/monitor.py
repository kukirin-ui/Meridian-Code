#!/usr/bin/env python3
"""Meridian offline monitor: a local, on-phone replacement for Sentry/Datadog.

Runs in Termux (aarch64, no root, often offline). Python 3 standard library only.
It never sends anything over the network and never changes the system: it only
reads logs, /proc, /sys and (optionally) runs read-only commands such as
`logcat -d` and `termux-battery-status`.

Every finding is emitted as an OBSERVATION dict (shared contract):
    {"source", "component", "kind", "ok", "severity", "file", "line", "col",
     "code", "message", "evidence", "ts"}

Modes:
    monitor.py once   [--json]                one snapshot
    monitor.py watch  [--interval 30]         loop, append JSONL to the store
    monitor.py report [--since 1h] [--json]   summarise the stored JSONL
"""

import argparse
import glob
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from datetime import datetime

# ---------------------------------------------------------------------------
# Defaults
# ---------------------------------------------------------------------------

DEFAULT_THRESHOLDS = {
    "mem_warn_mb": 300,
    "mem_error_mb": 150,
    "storage_warn_mb": 1024,
    "storage_error_mb": 256,
    "thermal_warn_c": 45.0,
    "thermal_error_c": 55.0,
    "battery_warn_pct": 15,
    "battery_error_pct": 5,
    "battery_temp_warn_c": 45.0,
}

DEFAULT_LOG_GLOBS = ["~/meridian/logs/*.log", "~/.meridian/*.log"]
DEFAULT_STORE = "~/.meridian/monitor"
DEFAULT_CAP_MB = 20.0
KNOWN_PROCS = ("llama-server", "llama-cli", "node", "python")
EVIDENCE_MAX = 300
LOG_TAIL_BYTES = 64 * 1024
STORE_FILE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}\.jsonl$")
STATE_FILE = "monitor-state.json"
MAX_FRAMES = 5


def _now():
    return int(time.time())


def _clip(text, limit=EVIDENCE_MAX):
    text = "" if text is None else str(text)
    return text if len(text) <= limit else text[: limit - 3] + "..."


def _safe_id(text):
    text = re.sub(r"[^A-Za-z0-9._-]+", "_", str(text or "unknown")).strip("._")
    return text or "unknown"


def obs(source, component, kind, ok, severity, message, evidence="", code=None, ts=None):
    """Build one observation in the shared contract shape."""
    return {
        "source": source,
        "component": component,
        "kind": kind,
        "ok": bool(ok),
        "severity": severity,
        "file": None,
        "line": None,
        "col": None,
        "code": code,
        "message": str(message),
        "evidence": _clip(evidence),
        "ts": int(ts if ts is not None else _now()),
    }


def _read(path, binary=False):
    """Read a file; return None when missing or unreadable (never raise)."""
    try:
        with open(path, "rb" if binary else "r", **({} if binary else {"errors": "replace"})) as f:
            return f.read()
    except (OSError, ValueError):
        return None


def run_cmd(argv, timeout=15):
    """Run a read-only command. Returns (returncode, stdout, stderr) or None if absent."""
    if shutil.which(argv[0]) is None:
        return None
    try:
        p = subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, timeout=timeout)
    except subprocess.TimeoutExpired:
        return (-1, "", "timed out after %ss" % timeout)
    except OSError as e:
        return (-1, "", str(e))
    return (p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace"))


# ---------------------------------------------------------------------------
# Logcat parsing
# ---------------------------------------------------------------------------

# threadtime: "11-15 10:23:45.123  1234  1250 E AndroidRuntime: message"
THREADTIME_RE = re.compile(
    r"^(?P<date>\d\d-\d\d)\s+(?P<time>\d\d:\d\d:\d\d(?:\.\d+)?)\s+(?P<pid>\d+)\s+(?P<tid>\d+)\s+"
    r"(?P<level>[VDIWEFA])\s+(?P<tag>[^:]*?)\s*:\s?(?P<msg>.*)$")
# brief: "E/AndroidRuntime( 1234): message"
BRIEF_RE = re.compile(r"^(?P<level>[VDIWEFA])/(?P<tag>[^(]*?)\(\s*(?P<pid>\d+)\):\s?(?P<msg>.*)$")

FATAL_SIGNAL_RE = re.compile(
    r"Fatal signal (?P<sig>\d+) \((?P<name>\w+)\)(?P<rest>.*?)(?:pid (?P<pid>\d+) \((?P<proc>[^)]*)\))?\s*$")
TOMB_PID_RE = re.compile(r"pid: (?P<pid>\d+), tid: \d+, name: .*?>>> (?P<proc>\S+) <<<")
FRAME_NATIVE_RE = re.compile(r"^\s*#\d+\s+pc\s+\S+\s+.*")
ANR_RE = re.compile(r"ANR in (?P<pkg>[\w.:$-]+)")
PROCESS_RE = re.compile(r"Process: (?P<pkg>[\w.:$-]+), PID: (?P<pid>\d+)")
JAVA_MORE_RE = re.compile(r"^(at |Caused by:|Suppressed:|Process: |\.\.\. \d+ (more|common))|^[A-Za-z_$][\w$]*(\.[\w$]+)+(:|$)")
EXC_RE = re.compile(r"^(?P<cls>[A-Za-z_$][\w$]*(?:\.[\w$]+)+)(?::\s?(?P<msg>.*))?$")


def parse_logcat_line(raw):
    raw = raw.rstrip("\r\n")
    m = THREADTIME_RE.match(raw)
    if m:
        d = m.groupdict()
        d["pid"] = int(d["pid"])
        d["raw"] = raw
        return d
    m = BRIEF_RE.match(raw)
    if m:
        d = m.groupdict()
        d.update(pid=int(d["pid"]), date=None, time=None, tid=None, raw=raw)
        return d
    return {"date": None, "time": None, "pid": None, "tid": None, "level": None,
            "tag": None, "msg": raw, "raw": raw}


def logcat_ts(date, tstr, now=None):
    """Convert threadtime 'MM-DD' + 'HH:MM:SS.mmm' to unix seconds (local time, year inferred)."""
    if not date or not tstr:
        return None
    now = now or time.time()
    this = datetime.fromtimestamp(now).year
    for year in (this, this - 1):   # a December log read in January is last year's
        try:
            dt = datetime.strptime("%d-%s %s" % (year, date, tstr.split(".")[0]), "%Y-%m-%d %H:%M:%S")
        except ValueError:          # 29 February exists in one of them at most
            continue
        ts = time.mktime(dt.timetuple())
        if ts <= now + 86400:
            return int(ts)
    return None


def parse_crashes(text, now=None):
    """Parse logcat text into crash records.

    Returns a list of dicts: {type: java|anr|native, package, exception, message,
    frames, pid, ts, evidence}.
    """
    crashes = []
    java_open = {}      # pid -> record still collecting AndroidRuntime lines
    anr_open = {}       # writer pid -> [ANR record, its tag, lines of that writer still read for PID/Reason]
    native_by_pid = {}  # pid -> native record
    tombs = {}          # writer pid -> [native record receiving its DEBUG lines, inside "backtrace:"]

    for raw in text.splitlines():
        ln = parse_logcat_line(raw)
        msg, tag, pid = ln["msg"], (ln["tag"] or ""), ln["pid"]
        ts = logcat_ts(ln["date"], ln["time"], now)
        stripped = msg.strip()

        # ---- Java FATAL EXCEPTION -------------------------------------------
        if "FATAL EXCEPTION" in msg:
            rec = {"type": "java", "package": None, "exception": None, "message": "",
                   "frames": [], "cause": None, "pid": pid, "ts": ts, "evidence": [raw]}
            crashes.append(rec)
            java_open[pid] = rec
            continue
        rec = java_open.get(pid)
        if rec is not None and (tag == "AndroidRuntime" or ln["tag"] is None):
            if ln["tag"] is None and (not stripped or rec["exception"] and not JAVA_MORE_RE.match(stripped)):
                java_open.pop(pid, None)    # a saved text without tags: something else begins here
            elif stripped:
                rec["evidence"].append(raw)
                pm = PROCESS_RE.search(stripped)
                if pm:
                    rec["package"] = pm.group("pkg")
                    continue
                if stripped.startswith("at "):
                    if len(rec["frames"]) < MAX_FRAMES and rec["cause"] is None:
                        rec["frames"].append(stripped[3:])
                    continue
                if stripped.startswith("Caused by:"):
                    rec["cause"] = stripped[len("Caused by:"):].strip()
                    continue
                if rec["exception"] is None:
                    em = EXC_RE.match(stripped)
                    if em:
                        rec["exception"] = em.group("cls")
                        rec["message"] = (em.group("msg") or "").strip()
                continue
        # (lines from other tags of the same pid interleave; the block stays open)

        # ---- ANR -------------------------------------------------------------
        am = ANR_RE.search(msg)
        if am:
            arec = {"type": "anr", "package": am.group("pkg").split(":")[0],
                    "exception": "ANR", "message": "", "frames": [], "cause": None,
                    "pid": None, "ts": ts, "evidence": [raw]}
            crashes.append(arec)
            anr_open[pid] = [arec, tag, 12]
            continue
        # only the lines of the process and tag that reported it: a busy phone writes dozens of others in between
        if pid in anr_open and anr_open[pid][1] == tag:
            arec = anr_open[pid][0]
            anr_open[pid][2] -= 1
            if stripped.startswith("PID:"):
                arec["pid"] = int(re.sub(r"\D", "", stripped) or 0) or None
                arec["evidence"].append(raw)
            elif stripped.startswith("Reason:"):
                arec["message"] = stripped[len("Reason:"):].strip()
                arec["evidence"].append(raw)
                anr_open[pid][2] = 0
            if anr_open[pid][2] <= 0:
                del anr_open[pid]

        # ---- Native crash: Fatal signal ---------------------------------------
        fm = FATAL_SIGNAL_RE.search(msg)
        if fm:
            npid = int(fm.group("pid")) if fm.group("pid") else pid
            nrec = {"type": "native", "package": fm.group("proc") or None,
                    "exception": "%s (signal %s)" % (fm.group("name"), fm.group("sig")),
                    "message": stripped, "frames": [], "cause": None, "pid": npid,
                    "ts": ts, "evidence": [raw]}
            crashes.append(nrec)
            native_by_pid[npid] = nrec
            continue

        # ---- Native crash: tombstone / debuggerd DEBUG output ----------------
        tm = TOMB_PID_RE.search(msg)
        if tm:
            tpid = int(tm.group("pid"))
            cur = native_by_pid.get(tpid)
            if cur is None:
                cur = {"type": "native", "package": tm.group("proc"),
                       "exception": "native crash", "message": stripped, "frames": [],
                       "cause": None, "pid": tpid, "ts": ts, "evidence": []}
                crashes.append(cur)
                native_by_pid[tpid] = cur
            cur["package"] = tm.group("proc")  # ">>> pkg <<<" is the most reliable name
            cur["evidence"].append(raw)
            tombs[pid] = [cur, False]
            continue
        if pid not in tombs:
            continue
        cur, in_backtrace = tombs[pid]
        if stripped.startswith("signal ") and cur["exception"] == "native crash":
            sm = re.match(r"signal (\d+) \((\w+)\)", stripped)
            if sm:
                cur["exception"] = "%s (signal %s)" % (sm.group(2), sm.group(1))
                cur["message"] = stripped
        if stripped == "backtrace:":
            tombs[pid][1] = True
        elif in_backtrace:
            if FRAME_NATIVE_RE.match(msg):
                if len(cur["frames"]) < MAX_FRAMES:
                    cur["frames"].append(re.sub(r"\s+", " ", stripped))
                    cur["evidence"].append(raw)
            elif stripped:
                tombs[pid][1] = False

    for c in crashes:
        c["package"] = c["package"] or "unknown"
        if c["type"] == "java" and c["exception"] is None:
            c["exception"] = "UnknownException"
    return crashes


def crash_to_obs(c, now=None):
    code = {"java": "java_crash", "anr": "anr", "native": "native_crash"}[c["type"]]
    pkg = c["package"].split(":")[0] if c["package"] else "unknown"
    if c["type"] == "java":
        msg = "%s crashed: %s%s" % (pkg, c["exception"], (": " + c["message"]) if c["message"] else "")
        if c.get("cause"):
            msg += " (caused by %s)" % c["cause"]
    elif c["type"] == "anr":
        msg = "%s not responding (ANR)%s" % (pkg, (": " + c["message"]) if c["message"] else "")
    else:
        msg = "%s native crash: %s" % (pkg, c["exception"])
    if c["frames"]:
        msg += " | top: " + c["frames"][0]
    evidence = "\n".join([c["evidence"][0]] + ["  " + f for f in c["frames"][:3]])
    o = obs("monitor:logcat", "app.%s.crash" % _safe_id(pkg), "crash", False, "error",
            _clip(msg, 500), evidence, code, c["ts"] if c["ts"] else (now or _now()))
    return o


def crash_key(o):
    return "%s|%s|%s|%s" % (o["component"], o["code"], o["ts"], o["evidence"][:120])


def collect_logcat(logfile=None, runner=run_cmd):
    """Return observations for crashes found in logcat output or a saved log file."""
    now = _now()
    if logfile:
        text = _read(logfile)
        if text is None:
            return [obs("monitor:logcat", "app.any.crash", "crash", True, "info",
                        "log file %s unreadable; crashes not checked" % logfile,
                        "", "unavailable")]
        origin = "log file %s" % logfile
    else:
        res = runner(["logcat", "-d", "-v", "threadtime"])
        if res is None:
            return [obs("monitor:logcat", "app.any.crash", "crash", True, "info",
                        "logcat not found on PATH; app crashes not checked", "", "unavailable")]
        rc, out, err = res
        if rc != 0 and not out.strip():
            return [obs("monitor:logcat", "app.any.crash", "crash", True, "info",
                        "logcat failed (rc=%s); app crashes not checked" % rc, err, "unavailable")]
        text = out
        # The crash buffer is optional; on some devices it is not readable without root.
        res2 = runner(["logcat", "-d", "-v", "threadtime", "-b", "crash"])
        if res2 is not None and res2[0] == 0 and res2[1].strip():
            text = text + "\n" + res2[1]
        origin = "logcat (non-root Termux usually sees only its own UID's logs)"

    found = [crash_to_obs(c, now) for c in parse_crashes(text, now)]
    uniq, seen = [], set()
    for o in found:
        k = crash_key(o)
        if k not in seen:
            seen.add(k)
            uniq.append(o)
    nlines = text.count("\n") + (1 if text and not text.endswith("\n") else 0)
    if not uniq:
        if nlines == 0:
            return [obs("monitor:logcat", "app.any.crash", "crash", True, "info",
                        "%s returned no lines; crashes not checked (likely no permission)" % origin,
                        "", "unavailable")]
        return [obs("monitor:logcat", "app.any.crash", "crash", True, "info",
                    "no crashes in %s (%d lines scanned)" % (origin, nlines), "", None)]
    return uniq


# ---------------------------------------------------------------------------
# Resources
# ---------------------------------------------------------------------------

def collect_memory(root="/", th=DEFAULT_THRESHOLDS):
    text = _read(os.path.join(root, "proc/meminfo"))
    vals = {}
    for line in (text or "").splitlines():
        m = re.match(r"^(\w+):\s+(\d+)", line)
        if m:
            vals[m.group(1)] = int(m.group(2))
    out = []
    if "MemAvailable" not in vals:
        out.append(obs("monitor:resource", "resource.memory", "resource", True, "info",
                       "/proc/meminfo unreadable or has no MemAvailable; memory not checked",
                       "", "unavailable"))
    else:
        avail_mb = vals["MemAvailable"] / 1024.0
        total_mb = vals.get("MemTotal", 0) / 1024.0
        if avail_mb < th["mem_error_mb"]:
            sev, ok, code = "error", False, "mem_critical"
        elif avail_mb < th["mem_warn_mb"]:
            sev, ok, code = "warning", False, "mem_low"
        else:
            sev, ok, code = "info", True, None
        out.append(obs("monitor:resource", "resource.memory", "resource", ok, sev,
                       "MemAvailable %.0f MB of %.0f MB" % (avail_mb, total_mb),
                       "mem_available_kb=%d mem_total_kb=%d" % (vals["MemAvailable"], vals.get("MemTotal", 0)),
                       code))
    la = _read(os.path.join(root, "proc/loadavg"))
    if la and len(la.split()) >= 3:
        parts = la.split()
        out.append(obs("monitor:resource", "resource.load", "resource", True, "info",
                       "load average %s %s %s" % tuple(parts[:3]),
                       "load1=%s load5=%s load15=%s" % tuple(parts[:3]), None))
    return out


def collect_storage(paths, th=DEFAULT_THRESHOLDS):
    out, done = [], set()
    for label, path in paths:
        if not path:
            continue
        try:
            st = os.statvfs(path)
        except OSError as e:
            out.append(obs("monitor:resource", "resource.storage", "resource", True, "info",
                           "statvfs(%s) failed: %s; storage for %s not checked" % (path, e, label),
                           "", "unavailable"))
            continue
        key = (st.f_fsid if hasattr(st, "f_fsid") else None, st.f_blocks)
        free_mb = st.f_bavail * st.f_frsize / 1048576.0
        total_mb = st.f_blocks * st.f_frsize / 1048576.0
        if free_mb < th["storage_error_mb"]:
            sev, ok, code = "error", False, "storage_critical"
        elif free_mb < th["storage_warn_mb"]:
            sev, ok, code = "warning", False, "storage_low"
        else:
            sev, ok, code = "info", True, None
        note = " (same filesystem as above)" if key in done else ""
        done.add(key)
        out.append(obs("monitor:resource", "resource.storage", "resource", ok, sev,
                       "%s (%s): %.0f MB free of %.0f MB%s" % (label, path, free_mb, total_mb, note),
                       "path=%s free_mb=%.0f total_mb=%.0f" % (path, free_mb, total_mb), code))
    return out


def collect_thermal(root="/", th=DEFAULT_THRESHOLDS):
    zones = sorted(glob.glob(os.path.join(root, "sys/class/thermal/thermal_zone*")))
    readings = []
    for z in zones:
        raw = _read(os.path.join(z, "temp"))
        if raw is None:
            continue
        try:
            v = float(raw.strip())
        except ValueError:
            continue
        c = v / 1000.0 if abs(v) >= 1000 else v  # millidegrees on most kernels
        if not -40.0 <= c <= 150.0:
            continue  # bogus sensor value
        ztype = (_read(os.path.join(z, "type")) or os.path.basename(z)).strip()
        readings.append((c, ztype))
    if not readings:
        why = "no thermal zones found" if not zones else "%d thermal zones, none readable" % len(zones)
        return [obs("monitor:resource", "resource.thermal", "resource", True, "info",
                    "%s; thermal not checked" % why, "", "unavailable")]
    hot, ztype = max(readings)
    if hot > th["thermal_error_c"]:
        sev, ok, code = "error", False, "thermal_critical"
    elif hot > th["thermal_warn_c"]:
        sev, ok, code = "warning", False, "thermal_high"
    else:
        sev, ok, code = "info", True, None
    ev = "max_c=%.1f zone=%s " % (hot, ztype) + " ".join(
        "%s=%.1f" % (t, c) for c, t in sorted(readings, reverse=True)[:8])
    return [obs("monitor:resource", "resource.thermal", "resource", ok, sev,
                "hottest of %d zones: %s at %.1f C" % (len(readings), ztype, hot), ev, code)]


def collect_battery(runner=run_cmd, th=DEFAULT_THRESHOLDS):
    res = runner(["termux-battery-status"])
    if res is None:
        return [obs("monitor:resource", "resource.battery", "resource", True, "info",
                    "termux-battery-status not installed (pkg termux-api + Termux:API app); "
                    "battery not checked", "", "unavailable")]
    rc, out, err = res
    try:
        data = json.loads(out)
        pct = data.get("percentage")
        status = data.get("status", "?")
        plugged = data.get("plugged", "?")
        temp = data.get("temperature")
    except (ValueError, AttributeError):
        return [obs("monitor:resource", "resource.battery", "resource", True, "info",
                    "termux-battery-status gave no JSON (rc=%s); battery not checked" % rc,
                    (err or out), "unavailable")]
    sev, ok, code = "info", True, None
    charging = str(status).upper() in ("CHARGING", "FULL") or str(plugged).upper() not in ("UNPLUGGED", "?")
    if isinstance(pct, (int, float)) and not charging:
        if pct <= th["battery_error_pct"]:
            sev, ok, code = "error", False, "battery_critical"
        elif pct <= th["battery_warn_pct"]:
            sev, ok, code = "warning", False, "battery_low"
    if isinstance(temp, (int, float)) and temp > th["battery_temp_warn_c"] and ok:
        sev, ok, code = "warning", False, "battery_hot"
    return [obs("monitor:resource", "resource.battery", "resource", ok, sev,
                "battery %s%%, %s, %s, %s C" % (pct, status, plugged, temp),
                "percentage=%s status=%s plugged=%s temperature=%s health=%s" % (
                    pct, status, plugged, temp, data.get("health")), code)]


# ---------------------------------------------------------------------------
# Processes and ports
# ---------------------------------------------------------------------------

def _proc_name(argv):
    if not argv:
        return None
    base = os.path.basename(argv[0])
    if base.startswith("python"):
        return "python"
    if base in ("node", "nodejs"):
        return "node"
    if base.startswith("llama-server"):
        return "llama-server"
    if base.startswith("llama-cli"):
        return "llama-cli"
    return base


def list_processes(root="/", uid=None):
    """List processes of the given uid (default: our own) from <root>/proc."""
    uid = os.getuid() if uid is None else uid
    procs = []
    for d in glob.glob(os.path.join(root, "proc", "[0-9]*")):
        pid = os.path.basename(d)
        if not pid.isdigit():
            continue
        status = _read(os.path.join(d, "status"))
        if status is None:
            continue
        m = re.search(r"^Uid:\s+(\d+)", status, re.M)
        if not m or int(m.group(1)) != uid:
            continue
        rss = re.search(r"^VmRSS:\s+(\d+)", status, re.M)
        raw = _read(os.path.join(d, "cmdline"), binary=True) or b""
        argv = [a.decode("utf-8", "replace") for a in raw.split(b"\0") if a]
        if not argv:
            nm = re.search(r"^Name:\s+(.*)$", status, re.M)
            argv = ["[%s]" % nm.group(1).strip()] if nm else []
        procs.append({"pid": int(pid), "argv": argv, "rss_kb": int(rss.group(1)) if rss else None,
                      "name": _proc_name(argv)})
    return sorted(procs, key=lambda p: p["pid"])


def collect_processes(root="/", uid=None, expect=()):
    procs = list_processes(root, uid)
    if not procs:
        return [obs("monitor:proc", "proc.meridian", "process", True, "info",
                    "no processes visible under %s; processes not checked" % os.path.join(root, "proc"),
                    "", "unavailable")]
    out, running = [], set()
    for p in procs:
        if p["name"] not in KNOWN_PROCS:
            continue
        running.add(p["name"])
        cmd = " ".join(p["argv"])
        rss = "%.0f MB" % (p["rss_kb"] / 1024.0) if p["rss_kb"] is not None else "rss unknown"
        out.append(obs("monitor:proc", "proc.%s" % p["name"], "process", True, "info",
                       "%s running, pid %d, %s" % (p["name"], p["pid"], rss),
                       "pid=%d rss_kb=%s cmd=%s" % (p["pid"], p["rss_kb"], cmd), None))
    for name in expect:
        if name not in running:
            out.append(obs("monitor:proc", "proc.%s" % _safe_id(name), "process", False, "warning",
                           "expected process %s is not running" % name,
                           "checked %d processes of uid %s" % (len(procs), os.getuid() if uid is None else uid),
                           "not_running"))
    if not out:
        out.append(obs("monitor:proc", "proc.meridian", "process", True, "info",
                       "no known Meridian processes running (%d own processes checked)" % len(procs),
                       "known=" + ",".join(KNOWN_PROCS), None))
    return out


def listening_ports(root="/"):
    """Return (set of LISTEN ports, list of files read). Empty file list = unavailable."""
    ports, read = set(), []
    for name in ("tcp", "tcp6"):
        text = _read(os.path.join(root, "proc/net", name))
        if text is None:
            continue
        read.append(name)
        for line in text.splitlines()[1:]:
            parts = line.split()
            if len(parts) < 4 or parts[3] != "0A":
                continue
            try:
                ports.add(int(parts[1].rsplit(":", 1)[1], 16))
            except (IndexError, ValueError):
                continue
    return ports, read


def _probe_local(port, timeout=1.0):
    """Connect to 127.0.0.1 only (opt-in fallback). Sends no data."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        return s.connect_ex(("127.0.0.1", port)) == 0
    finally:
        s.close()


def collect_ports(ports, root="/", probe=False):
    if not ports:
        return []
    listening, read = listening_ports(root)
    out = []
    for port in ports:
        comp = "net.port.%d" % port
        if read:
            is_on, how = port in listening, "/proc/net/" + "+".join(read)
        elif probe:
            is_on, how = _probe_local(port), "localhost connect probe"
        else:
            out.append(obs("monitor:proc", comp, "process", True, "info",
                           "/proc/net/tcp unreadable; port %d not checked (use --probe-ports)" % port,
                           "", "unavailable"))
            continue
        if is_on:
            out.append(obs("monitor:proc", comp, "process", True, "info",
                           "port %d is listening" % port, "via %s" % how, None))
        else:
            out.append(obs("monitor:proc", comp, "process", False, "warning",
                           "port %d is not listening" % port,
                           "via %s; listening=%s" % (how, ",".join(str(x) for x in sorted(listening)[:20])),
                           "port_closed"))
    return out


# ---------------------------------------------------------------------------
# Meridian log files
# ---------------------------------------------------------------------------

ERROR_LINE_RE = re.compile(
    r"(\bERROR\b|\bFATAL\b|\bCRITICAL\b|Traceback \(most recent call last\)|\bException\b|"
    r"\bpanic\b|Segmentation fault|\berror:|\[error\]|\bE/)", re.I)
SEVERE_LINE_RE = re.compile(r"(\bFATAL\b|\bCRITICAL\b|Traceback|Segmentation fault|\bpanic\b)", re.I)


def _expand(g):
    return os.path.expandvars(os.path.expanduser(g))


def collect_logs(globs, state=None, tail_bytes=LOG_TAIL_BYTES):
    """Scan Meridian log files for error lines.

    With `state` (a dict, watch mode) only bytes appended since the previous scan
    are read; offsets are stored in state["log_offsets"]. Without it, the last
    `tail_bytes` of each file are scanned.
    """
    files = []
    for g in globs:
        files.extend(glob.glob(_expand(g)))
    files = sorted(set(f for f in files if os.path.isfile(f)))
    if not files:
        return [obs("monitor:log", "log.none", "log", True, "info",
                    "no Meridian log files matched %s; logs not checked" % ", ".join(globs),
                    "", "unavailable")]
    offsets = state.setdefault("log_offsets", {}) if state is not None else None
    out = []
    for path in files:
        comp = "log.%s" % _safe_id(os.path.basename(path))
        try:
            st = os.stat(path)
            start = max(0, st.st_size - tail_bytes)
            prev = offsets.get(path) if offsets is not None else None
            if prev and prev.get("ino") == st.st_ino and prev.get("off", 0) <= st.st_size:
                start = prev["off"]
            with open(path, "rb") as f:
                f.seek(start)
                data = f.read(max(0, st.st_size - start) if offsets is not None and prev else tail_bytes + 1)
        except OSError as e:
            out.append(obs("monitor:log", comp, "log", True, "info",
                           "cannot read %s: %s; not checked" % (path, e), "", "unavailable"))
            continue
        end = start + len(data)
        if offsets is not None and data and not data.endswith(b"\n"):
            cut = data.rfind(b"\n") + 1  # keep a partial last line for the next scan
            data, end = data[:cut], start + cut
        if offsets is not None:
            offsets[path] = {"ino": st.st_ino, "off": end}
        lines = data.decode("utf-8", "replace").splitlines()
        if start > 0 and offsets is None and lines:
            lines = lines[1:]  # first line of a tail is probably partial
        errs = [l for l in lines if ERROR_LINE_RE.search(l)]
        span = "%d new bytes" % len(data) if (offsets is not None and prev) else "last %d KB" % (tail_bytes // 1024)
        if not errs:
            out.append(obs("monitor:log", comp, "log", True, "info",
                           "%s: no error lines in %s (%d lines)" % (os.path.basename(path), span, len(lines)),
                           "path=%s" % path, None))
            continue
        severe = any(SEVERE_LINE_RE.search(l) for l in errs)
        last = errs[-1].strip()
        out.append(obs("monitor:log", comp, "log", False, "error" if severe else "warning",
                       _clip("%s: %d error lines in %s; last: %s" % (
                           os.path.basename(path), len(errs), span, last), 500),
                       "\n".join(l.strip() for l in errs[-3:]),
                       "log_fatal" if severe else "log_errors"))
    return out


# ---------------------------------------------------------------------------
# Snapshot, store, report
# ---------------------------------------------------------------------------

def snapshot(cfg, state=None, runner=run_cmd):
    root = cfg.get("root", "/")
    th = cfg.get("thresholds", DEFAULT_THRESHOLDS)
    out = []
    collectors = [
        lambda: collect_logcat(cfg.get("logfile"), runner),
        lambda: collect_memory(root, th),
        lambda: collect_storage(cfg.get("storage_paths", []), th),
        lambda: collect_thermal(root, th),
        lambda: collect_battery(runner, th) if cfg.get("battery", True) else [],
        lambda: collect_processes(root, cfg.get("uid"), cfg.get("expect", ())),
        lambda: collect_ports(cfg.get("ports", []), root, cfg.get("probe_ports", False)),
        lambda: collect_logs(cfg.get("log_globs", DEFAULT_LOG_GLOBS), state),
    ]
    for c in collectors:
        try:
            out.extend(c())
        except Exception as e:  # a broken collector must not kill the monitor
            out.append(obs("monitor:resource", "monitor.internal", "resource", False, "warning",
                           "collector failed: %s: %s" % (type(e).__name__, e), "", "collector_error"))
    return out


def load_state(store):
    try:
        with open(os.path.join(store, STATE_FILE)) as f:
            s = json.load(f)
            return s if isinstance(s, dict) else {}
    except (OSError, ValueError):
        return {}


def save_state(store, state):
    seen = state.get("seen_crashes", [])
    state["seen_crashes"] = seen[-1000:]
    tmp = os.path.join(store, STATE_FILE + ".tmp")
    with open(tmp, "w") as f:
        json.dump(state, f)
    os.replace(tmp, os.path.join(store, STATE_FILE))


def store_files(store):
    try:
        names = sorted(n for n in os.listdir(store) if STORE_FILE_RE.match(n))
    except OSError:
        return []
    return [os.path.join(store, n) for n in names]


def enforce_cap(store, cap_bytes, keep=None):
    """Keep the monitor's own YYYY-MM-DD.jsonl files under cap_bytes in total.

    Deletes oldest files first. If the newest (current) file alone exceeds the
    cap, it is trimmed to its newest lines fitting in half the cap.
    Returns the list of deleted file paths.
    """
    files = store_files(store)
    sizes = {f: os.path.getsize(f) for f in files}
    total = sum(sizes.values())
    deleted = []
    for f in files:
        if total <= cap_bytes:
            break
        if f == keep or f == files[-1]:
            continue
        os.remove(f)
        total -= sizes[f]
        deleted.append(f)
    files = store_files(store)
    if files and total > cap_bytes:
        last = files[-1]
        with open(last, "rb") as fh:
            lines = fh.readlines()
        budget, kept = cap_bytes // 2, []
        for l in reversed(lines):
            if budget - len(l) < 0:
                break
            budget -= len(l)
            kept.append(l)
        tmp = last + ".tmp"
        with open(tmp, "wb") as fh:
            fh.writelines(reversed(kept))
        os.replace(tmp, last)
    return deleted


def append_observations(store, observations, cap_bytes, now=None):
    os.makedirs(store, exist_ok=True)
    day = datetime.fromtimestamp(now or time.time()).strftime("%Y-%m-%d")
    path = os.path.join(store, day + ".jsonl")
    with open(path, "a") as f:
        for o in observations:
            f.write(json.dumps(o, sort_keys=True) + "\n")
    enforce_cap(store, cap_bytes, keep=path)
    return path


def watch_once(cfg, store, state, cap_bytes, runner=run_cmd):
    """One watch iteration: snapshot, drop already-stored crashes, append."""
    observations = snapshot(cfg, state, runner)
    seen = state.setdefault("seen_crashes", [])
    seen_set = set(seen)
    fresh = []
    for o in observations:
        if o["kind"] == "crash" and not o["ok"]:
            k = crash_key(o)
            if k in seen_set:
                continue
            seen.append(k)
            seen_set.add(k)
        fresh.append(o)
    append_observations(store, fresh, cap_bytes)
    save_state(store, state)
    return fresh


def parse_since(text):
    m = re.match(r"^\s*(\d+(?:\.\d+)?)\s*([smhdw]?)\s*$", text or "")
    if not m:
        raise ValueError("bad --since %r (use e.g. 30m, 1h, 2d)" % text)
    mult = {"": 1, "s": 1, "m": 60, "h": 3600, "d": 86400, "w": 604800}[m.group(2)]
    return float(m.group(1)) * mult


def load_observations(store, since_ts):
    out = []
    for path in store_files(store):
        day = os.path.basename(path)[:10]
        try:
            day_end = time.mktime(datetime.strptime(day, "%Y-%m-%d").timetuple()) + 86400
        except ValueError:
            continue
        if day_end < since_ts - 86400:  # crash ts can be older than the file day by a little
            continue
        with open(path, errors="replace") as f:
            for line in f:
                try:
                    o = json.loads(line)
                except ValueError:
                    continue
                if isinstance(o, dict) and o.get("ts", 0) >= since_ts:
                    out.append(o)
    return out


def _kv(evidence):
    return dict(re.findall(r"(\w+)=(\S+)", evidence or ""))


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _crash_exception(o):
    """Recover the exception/signal name from a crash observation message."""
    if o.get("code") == "anr":
        return "ANR"
    msg = o.get("message", "")
    if o.get("code") == "native_crash":
        m = re.match(r"^\S+ native crash: (.+?)(?: \| |$)", msg)
    else:
        m = re.match(r"^\S+ crashed: ([^\s:|(]+)", msg)
    return m.group(1).strip() if m else (o.get("code") or "unknown")


def build_report(observations, since_s):
    crashes = {}
    for o in observations:
        if o.get("kind") != "crash" or o.get("ok"):
            continue
        exc = _crash_exception(o)
        key = (o["component"], o.get("code"), exc)
        g = crashes.setdefault(key, {"component": o["component"], "code": o.get("code"),
                                     "exception": exc, "count": 0, "first_ts": o["ts"],
                                     "last_ts": o["ts"], "sample": o["message"]})
        g["count"] += 1
        g["first_ts"] = min(g["first_ts"], o["ts"])
        if o["ts"] >= g["last_ts"]:
            g["last_ts"], g["sample"] = o["ts"], o["message"]

    peaks = {}

    def upd(name, val, ts, better):
        if val is None:
            return
        cur = peaks.get(name)
        if cur is None or better(val, cur["value"]):
            peaks[name] = {"value": val, "ts": ts}

    sev = {"error": 0, "warning": 0, "info": 0}
    problems = {}
    for o in observations:
        sev[o.get("severity", "info")] = sev.get(o.get("severity", "info"), 0) + 1
        if not o.get("ok") and o.get("kind") != "crash":
            k = (o["component"], o.get("code"))
            p = problems.setdefault(k, {"component": o["component"], "code": o.get("code"),
                                        "count": 0, "last_message": "", "last_ts": 0})
            p["count"] += 1
            if o["ts"] >= p["last_ts"]:
                p["last_ts"], p["last_message"] = o["ts"], o["message"]
        if o.get("code") == "unavailable":
            continue
        kv, comp, ts = _kv(o.get("evidence")), o.get("component"), o.get("ts")
        if comp == "resource.memory":
            v = _num(kv.get("mem_available_kb"))
            upd("min_mem_available_mb", v / 1024.0 if v is not None else None, ts, lambda a, b: a < b)
        elif comp == "resource.storage":
            upd("min_storage_free_mb[%s]" % kv.get("path"), _num(kv.get("free_mb")), ts, lambda a, b: a < b)
        elif comp == "resource.thermal":
            upd("max_thermal_c", _num(kv.get("max_c")), ts, lambda a, b: a > b)
        elif comp == "resource.battery":
            upd("min_battery_pct", _num(kv.get("percentage")), ts, lambda a, b: a < b)
            upd("max_battery_temp_c", _num(kv.get("temperature")), ts, lambda a, b: a > b)
        elif comp == "resource.load":
            upd("max_load1", _num(kv.get("load1")), ts, lambda a, b: a > b)
        elif comp and comp.startswith("proc."):
            v = _num(kv.get("rss_kb"))
            upd("max_rss_mb[%s]" % comp[5:], v / 1024.0 if v is not None else None, ts, lambda a, b: a > b)

    return {
        "since_seconds": since_s,
        "observations": len(observations),
        "severity_counts": sev,
        "crashes": sorted(crashes.values(), key=lambda g: (-g["count"], -g["last_ts"])),
        "problems": sorted(problems.values(), key=lambda p: (-p["count"], p["component"])),
        "peaks": peaks,
    }


def _fmt_ts(ts):
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S")


def format_report(rep):
    lines = ["Meridian monitor report (last %s s): %d observations; %d error, %d warning, %d info" % (
        int(rep["since_seconds"]), rep["observations"], rep["severity_counts"].get("error", 0),
        rep["severity_counts"].get("warning", 0), rep["severity_counts"].get("info", 0))]
    lines.append("")
    lines.append("Crashes:" if rep["crashes"] else "Crashes: none recorded")
    for g in rep["crashes"]:
        lines.append("  - %s x%d [%s] %s (first %s, last %s)" % (
            g["exception"], g["count"], g["code"], g["component"], _fmt_ts(g["first_ts"]), _fmt_ts(g["last_ts"])))
        lines.append("      " + _clip(g["sample"], 200))
    lines.append("")
    lines.append("Other problems:" if rep["problems"] else "Other problems: none")
    for p in rep["problems"]:
        lines.append("  - %s [%s] x%d, last: %s" % (p["component"], p["code"], p["count"], _clip(p["last_message"], 160)))
    lines.append("")
    lines.append("Resource peaks:" if rep["peaks"] else "Resource peaks: no resource data")
    for name in sorted(rep["peaks"]):
        p = rep["peaks"][name]
        lines.append("  - %s = %.1f at %s" % (name, p["value"], _fmt_ts(p["ts"])))
    return "\n".join(lines)


def format_observations(observations):
    mark = {"error": "ERR ", "warning": "WARN", "info": "ok  "}
    lines = []
    for o in observations:
        tag = mark.get(o["severity"], "?   ")
        if o.get("code") == "unavailable":
            tag = "n/a "
        lines.append("%s %-24s %s" % (tag, o["component"], o["message"]))
    errs = sum(1 for o in observations if o["severity"] == "error")
    warns = sum(1 for o in observations if o["severity"] == "warning")
    na = sum(1 for o in observations if o.get("code") == "unavailable")
    lines.append("-- %d observations: %d error, %d warning, %d not checked" % (len(observations), errs, warns, na))
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _int_list(text):
    return [int(x) for x in re.split(r"[,\s]+", text or "") if x.strip()]


def build_parser():
    ap = argparse.ArgumentParser(prog="monitor.py", description="Meridian offline monitor (no network).")
    sub = ap.add_subparsers(dest="mode")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--store", default=DEFAULT_STORE, help="JSONL store dir (default %(default)s)")
    collect = argparse.ArgumentParser(add_help=False)
    collect.add_argument("--logfile", help="parse this saved logcat/tombstone file instead of running logcat")
    collect.add_argument("--ports", type=_int_list, default=[], help="expected listening ports, e.g. 8080,8081")
    collect.add_argument("--probe-ports", action="store_true",
                         help="if /proc/net/tcp is unreadable, test ports by connecting to 127.0.0.1")
    collect.add_argument("--expect", default="", help="comma list of process names that must be running")
    collect.add_argument("--log-glob", action="append", dest="log_globs",
                         help="log file glob (repeatable; default %s)" % ", ".join(DEFAULT_LOG_GLOBS))
    collect.add_argument("--root", default="/", help="fake filesystem root for /proc and /sys (testing)")
    collect.add_argument("--no-battery", action="store_true", help="skip termux-battery-status")
    for k, v in DEFAULT_THRESHOLDS.items():
        collect.add_argument("--" + k.replace("_", "-"), type=float, default=v, dest=k)
    p1 = sub.add_parser("once", parents=[collect], help="one snapshot")
    p1.add_argument("--json", action="store_true")
    p2 = sub.add_parser("watch", parents=[collect, common], help="loop and append JSONL")
    p2.add_argument("--interval", type=float, default=30.0)
    p2.add_argument("--cap-mb", type=float, default=DEFAULT_CAP_MB, help="store size cap (default %(default)s)")
    p2.add_argument("--count", type=int, default=0, help="stop after N iterations (0 = forever)")
    p3 = sub.add_parser("report", parents=[common], help="summarise stored observations")
    p3.add_argument("--since", default="1h")
    p3.add_argument("--json", action="store_true")
    return ap


def config_from_args(a):
    home = os.environ.get("HOME", os.path.expanduser("~"))
    prefix = os.environ.get("PREFIX")
    paths = [("HOME", home)] + ([("PREFIX", prefix)] if prefix and prefix != home else [])
    return {
        "root": a.root,
        "logfile": a.logfile,
        "ports": a.ports,
        "probe_ports": a.probe_ports,
        "expect": [x for x in re.split(r"[,\s]+", a.expect) if x],
        "log_globs": a.log_globs or DEFAULT_LOG_GLOBS,
        "battery": not a.no_battery,
        "storage_paths": paths,
        "thresholds": {k: getattr(a, k) for k in DEFAULT_THRESHOLDS},
    }


def main(argv=None):
    ap = build_parser()
    a = ap.parse_args(argv)
    if not a.mode:
        ap.print_help()
        return 2
    if a.mode == "once":
        result = snapshot(config_from_args(a))
        print(json.dumps(result, indent=2) if a.json else format_observations(result))
        return 0
    store = _expand(a.store)
    if a.mode == "watch":
        cfg = config_from_args(a)
        os.makedirs(store, exist_ok=True)
        state = load_state(store)
        cap = int(a.cap_mb * 1048576)
        n = 0
        try:
            while True:
                fresh = watch_once(cfg, store, state, cap)
                bad = [o for o in fresh if o["severity"] != "info"]
                print("%s stored %d observations (%d problems)" % (_fmt_ts(_now()), len(fresh), len(bad)),
                      flush=True)
                for o in bad:
                    print("  %s %s %s" % (o["severity"], o["component"], _clip(o["message"], 160)), flush=True)
                n += 1
                if a.count and n >= a.count:
                    break
                time.sleep(max(1.0, a.interval))
        except KeyboardInterrupt:
            pass
        return 0
    if a.mode == "report":
        try:
            since = parse_since(a.since)
        except ValueError as e:
            print(e, file=sys.stderr)
            return 2
        rep = build_report(load_observations(store, time.time() - since), since)
        print(json.dumps(rep, indent=2) if a.json else format_report(rep))
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
