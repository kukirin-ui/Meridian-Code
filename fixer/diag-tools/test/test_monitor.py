#!/usr/bin/env python3
"""Tests for monitor.py (stdlib unittest; run: node tools/check/test_stations.js fixer/diag-tools)."""

import io
import json
import os
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stdout

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "script"))
import monitor as M  # noqa: E402

LOGCAT = """\
--------- beginning of main
11-15 10:23:44.900  4321  4321 D AndroidRuntime: Shutting down VM
11-15 10:23:45.101  4321  4321 E AndroidRuntime: FATAL EXCEPTION: main
11-15 10:23:45.101  4321  4321 E AndroidRuntime: Process: com.meridian.core, PID: 4321
11-15 10:23:45.101  4321  4321 E AndroidRuntime: java.lang.IllegalStateException: Could not execute method for android:onClick
11-15 10:23:45.101  4321  4321 E AndroidRuntime: \tat androidx.appcompat.app.AppCompatViewInflater$DeclaredOnClickListener.onClick(AppCompatViewInflater.java:417)
11-15 10:23:45.101  4321  4321 E AndroidRuntime: \tat android.view.View.performClick(View.java:7448)
11-15 10:23:45.101  1500  1510 I ActivityManager: Process com.other.app (pid 9999) has died
11-15 10:23:45.101  4321  4321 E AndroidRuntime: Caused by: java.lang.NullPointerException: Attempt to invoke virtual method 'int java.lang.String.length()' on a null object reference
11-15 10:23:45.101  4321  4321 E AndroidRuntime: \tat com.meridian.core.ModelsFragment.onLoad(ModelsFragment.kt:88)
11-15 10:23:45.120  4321  4321 I Process : Sending signal. PID: 4321 SIG: 9
11-15 10:30:02.555  1500  1530 E ActivityManager: ANR in com.meridian.chat (com.meridian.chat/.MainActivity)
11-15 10:30:02.555  1500  1530 E ActivityManager: PID: 5555
11-15 10:30:02.555  1500  1530 E ActivityManager: Reason: Input dispatching timed out (Waiting to send non-key event because the touched window has not finished processing certain input events)
11-15 10:30:02.555  1500  1530 E ActivityManager: Load: 12.3 / 10.1 / 8.4
11-15 10:41:10.010  6666  6690 F libc    : Fatal signal 11 (SIGSEGV), code 1 (SEGV_MAPERR), fault addr 0x0 in tid 6690 (RenderThread), pid 6666 (com.meridian.gaming)
11-15 10:41:10.200  7000  7000 F DEBUG   : *** *** *** *** *** *** *** *** *** *** *** *** *** *** *** ***
11-15 10:41:10.200  7000  7000 F DEBUG   : Build fingerprint: 'samsung/xxx/xxx:14/UP1A/123:user/release-keys'
11-15 10:41:10.200  7000  7000 F DEBUG   : pid: 6666, tid: 6690, name: RenderThread  >>> com.meridian.gaming <<<
11-15 10:41:10.200  7000  7000 F DEBUG   : signal 11 (SIGSEGV), code 1 (SEGV_MAPERR), fault addr 0x0
11-15 10:41:10.210  7000  7000 F DEBUG   : backtrace:
11-15 10:41:10.210  7000  7000 F DEBUG   :       #00 pc 000000000004e1a0  /apex/com.android.runtime/lib64/bionic/libc.so (strlen+16)
11-15 10:41:10.210  7000  7000 F DEBUG   :       #01 pc 00000000000a1b2c  /data/app/~~x==/com.meridian.gaming-1/lib/arm64/libgame.so (Renderer::draw()+44)
11-15 10:41:10.210  7000  7000 F DEBUG   :       #02 pc 00000000000a0000  /data/app/~~x==/com.meridian.gaming-1/lib/arm64/libgame.so
11-15 10:41:10.300  7000  7000 F DEBUG   : Tombstone written to: /data/tombstones/tombstone_03
"""

TOMBSTONE_RAW = """\
*** *** *** *** *** *** *** *** *** *** *** *** *** *** *** ***
Build fingerprint: 'google/x/x:13/TQ3A/1:user/release-keys'
pid: 8123, tid: 8123, name: llama-server  >>> /data/data/com.termux/files/usr/bin/llama-server <<<
signal 6 (SIGABRT), code -1 (SI_QUEUE), fault addr --------
backtrace:
      #00 pc 0000000000089e3c  /apex/com.android.runtime/lib64/bionic/libc.so (abort+164)
      #01 pc 0000000000123456  /data/data/com.termux/files/usr/lib/libggml.so (ggml_abort+80)
"""


def write(path, text, mode="w"):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, mode) as f:
        f.write(text)


class FakeRunner:
    def __init__(self, table):
        self.table, self.calls = table, []

    def __call__(self, argv, timeout=15):
        self.calls.append(argv)
        return self.table.get(tuple(argv))


CONTRACT_KEYS = {"source", "component", "kind", "ok", "severity", "file", "line", "col",
                 "code", "message", "evidence", "ts"}


def assert_contract(tc, o):
    tc.assertEqual(set(o), CONTRACT_KEYS)
    tc.assertIn(o["source"], ("monitor:logcat", "monitor:resource", "monitor:proc", "monitor:log"))
    tc.assertIn(o["kind"], ("crash", "resource", "process", "log"))
    tc.assertIn(o["severity"], ("error", "warning", "info"))
    tc.assertIsInstance(o["ok"], bool)
    tc.assertIsNone(o["file"]); tc.assertIsNone(o["line"]); tc.assertIsNone(o["col"])
    tc.assertIsInstance(o["ts"], int)
    tc.assertLessEqual(len(o["evidence"]), 300)
    json.dumps(o)


class LogcatTests(unittest.TestCase):
    def setUp(self):
        self.crashes = M.parse_crashes(LOGCAT, now=time.mktime((time.localtime().tm_year, 12, 31, 0, 0, 0, 0, 0, -1)))

    def test_three_crashes_found(self):
        self.assertEqual([c["type"] for c in self.crashes], ["java", "anr", "native"])

    def test_java_block(self):
        j = self.crashes[0]
        self.assertEqual(j["package"], "com.meridian.core")
        self.assertEqual(j["exception"], "java.lang.IllegalStateException")
        self.assertIn("onClick", j["message"])
        self.assertEqual(len(j["frames"]), 2)
        self.assertTrue(j["frames"][0].startswith("androidx.appcompat"))
        self.assertTrue(j["cause"].startswith("java.lang.NullPointerException"))
        self.assertEqual(j["pid"], 4321)

    def test_anr(self):
        a = self.crashes[1]
        self.assertEqual(a["package"], "com.meridian.chat")
        self.assertEqual(a["pid"], 5555)
        self.assertTrue(a["message"].startswith("Input dispatching timed out"))

    def test_native_fatal_signal_merges_tombstone(self):
        n = self.crashes[2]
        self.assertEqual(n["package"], "com.meridian.gaming")
        self.assertEqual(n["exception"], "SIGSEGV (signal 11)")
        self.assertEqual(len(n["frames"]), 3)
        self.assertIn("strlen+16", n["frames"][0])

    def test_raw_tombstone_without_logcat_prefix(self):
        cs = M.parse_crashes(TOMBSTONE_RAW)
        self.assertEqual(len(cs), 1)
        self.assertEqual(cs[0]["type"], "native")
        self.assertEqual(cs[0]["exception"], "SIGABRT (signal 6)")
        self.assertIn("ggml_abort", cs[0]["frames"][1])

    def test_observations_via_logfile(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "saved.txt")
            write(p, LOGCAT)
            out = M.collect_logcat(logfile=p)
        for o in out:
            assert_contract(self, o)
        comps = [(o["component"], o["code"], o["ok"], o["severity"]) for o in out]
        self.assertEqual(comps, [
            ("app.com.meridian.core.crash", "java_crash", False, "error"),
            ("app.com.meridian.chat.crash", "anr", False, "error"),
            ("app.com.meridian.gaming.crash", "native_crash", False, "error"),
        ])
        self.assertIn("NullPointerException", out[0]["message"])
        self.assertIn("FATAL EXCEPTION", out[0]["evidence"])

    def test_logcat_timestamp(self):
        now = time.mktime((2026, 11, 16, 0, 0, 0, 0, 0, -1))
        ts = M.logcat_ts("11-15", "10:23:45.101", now)
        self.assertEqual(time.localtime(ts)[:6], (2026, 11, 15, 10, 23, 45))
        # a December line read in January belongs to the previous year
        jan = time.mktime((2027, 1, 2, 0, 0, 0, 0, 0, -1))
        self.assertEqual(time.localtime(M.logcat_ts("12-31", "23:00:00.000", jan)).tm_year, 2026)

    def test_logcat_absent_is_reported_unavailable(self):
        out = M.collect_logcat(runner=FakeRunner({}))
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["code"], "unavailable")
        self.assertTrue(out[0]["ok"])
        self.assertIn("not checked", out[0]["message"])

    def test_logcat_empty_output_is_unavailable_not_healthy(self):
        r = FakeRunner({("logcat", "-d", "-v", "threadtime"): (0, "", "")})
        out = M.collect_logcat(runner=r)
        self.assertEqual(out[0]["code"], "unavailable")

    def test_logcat_clean_output_is_ok(self):
        r = FakeRunner({("logcat", "-d", "-v", "threadtime"):
                        (0, "11-15 10:00:00.000  1  1 I foo: hello\n", "")})
        out = M.collect_logcat(runner=r)
        self.assertEqual(len(out), 1)
        self.assertTrue(out[0]["ok"])
        self.assertIsNone(out[0]["code"])

    def test_logcat_crash_buffer_merged_and_deduped(self):
        r = FakeRunner({("logcat", "-d", "-v", "threadtime"): (0, LOGCAT, ""),
                        ("logcat", "-d", "-v", "threadtime", "-b", "crash"): (0, LOGCAT, "")})
        out = M.collect_logcat(runner=r)
        self.assertEqual(len(out), 3)


class FakeRootTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def meminfo(self, avail_kb):
        write(os.path.join(self.root, "proc/meminfo"),
              "MemTotal:        7864320 kB\nMemFree:          100000 kB\nMemAvailable:   %8d kB\n" % avail_kb)

    def test_memory_thresholds(self):
        for avail_mb, sev, code in ((2000, "info", None), (250, "warning", "mem_low"), (100, "error", "mem_critical")):
            self.meminfo(avail_mb * 1024)
            o = [x for x in M.collect_memory(self.root) if x["component"] == "resource.memory"][0]
            assert_contract(self, o)
            self.assertEqual((o["severity"], o["code"], o["ok"]), (sev, code, sev == "info"))

    def test_memory_unavailable(self):
        out = M.collect_memory(self.root)
        self.assertEqual(out[0]["code"], "unavailable")

    def test_loadavg(self):
        self.meminfo(2000000)
        write(os.path.join(self.root, "proc/loadavg"), "3.10 2.00 1.50 2/900 1234\n")
        o = [x for x in M.collect_memory(self.root) if x["component"] == "resource.load"][0]
        self.assertIn("load1=3.10", o["evidence"])

    def test_thermal(self):
        z = os.path.join(self.root, "sys/class/thermal")
        write(os.path.join(z, "thermal_zone0/temp"), "38000\n")
        write(os.path.join(z, "thermal_zone0/type"), "battery\n")
        write(os.path.join(z, "thermal_zone1/temp"), "51500\n")
        write(os.path.join(z, "thermal_zone1/type"), "cpu-1-0\n")
        write(os.path.join(z, "thermal_zone2/temp"), "-273000\n")  # bogus, ignored
        os.makedirs(os.path.join(z, "thermal_zone3"))              # no temp file
        o = M.collect_thermal(self.root)[0]
        assert_contract(self, o)
        self.assertEqual((o["severity"], o["code"]), ("warning", "thermal_high"))
        self.assertIn("cpu-1-0", o["message"])
        write(os.path.join(z, "thermal_zone1/temp"), "60000\n")
        self.assertEqual(M.collect_thermal(self.root)[0]["code"], "thermal_critical")

    def test_thermal_unavailable(self):
        o = M.collect_thermal(self.root)[0]
        self.assertEqual(o["code"], "unavailable")

    def test_storage(self):
        o = M.collect_storage([("HOME", self.root)])[0]
        assert_contract(self, o)
        self.assertEqual(o["component"], "resource.storage")
        huge = dict(M.DEFAULT_THRESHOLDS, storage_warn_mb=10 ** 12, storage_error_mb=0)
        o = M.collect_storage([("HOME", self.root)], huge)[0]
        self.assertEqual((o["severity"], o["code"], o["ok"]), ("warning", "storage_low", False))
        o = M.collect_storage([("PREFIX", os.path.join(self.root, "missing"))])[0]
        self.assertEqual(o["code"], "unavailable")

    def test_processes_and_ports(self):
        uid = 10234

        def proc(pid, argv, uid_, rss):
            d = os.path.join(self.root, "proc", str(pid))
            write(os.path.join(d, "status"),
                  "Name:\t%s\nUid:\t%d\t%d\t%d\t%d\nVmRSS:\t%d kB\n" % (argv[0][:15], uid_, uid_, uid_, uid_, rss))
            write(os.path.join(d, "cmdline"), "\0".join(argv) + "\0")

        proc(100, ["/data/data/com.termux/files/usr/bin/llama-server", "-m", "q.gguf", "--port", "8080"], uid, 900000)
        proc(101, ["python3.12", "orchestrator.py"], uid, 30000)
        proc(102, ["bash"], uid, 4000)
        proc(103, ["system_server"], 1000, 400000)   # other uid, ignored
        out = M.collect_processes(self.root, uid=uid, expect=["llama-server", "node"])
        for o in out:
            assert_contract(self, o)
        by = {o["component"]: o for o in out}
        self.assertTrue(by["proc.llama-server"]["ok"])
        self.assertIn("pid 100", by["proc.llama-server"]["message"])
        self.assertIn("orchestrator.py", by["proc.python"]["evidence"])
        self.assertEqual(by["proc.node"]["code"], "not_running")
        self.assertNotIn("proc.system_server", by)

        tcp = ("  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n"
               "   0: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000 10234 0 1 1\n"
               "   1: 0100007F:1F91 0100007F:9C40 01 00000000:00000000 00:00000000 00000000 10234 0 2 1\n")
        tcp6 = ("  sl  local_address                         remote_address                        st\n"
                "   0: 00000000000000000000000000000000:1F92 00000000000000000000000000000000:0000 0A 0 0 0\n")
        write(os.path.join(self.root, "proc/net/tcp"), tcp)
        write(os.path.join(self.root, "proc/net/tcp6"), tcp6)
        ports = {o["component"]: o for o in M.collect_ports([8080, 8081, 8082], self.root)}
        self.assertTrue(ports["net.port.8080"]["ok"])
        self.assertFalse(ports["net.port.8081"]["ok"])           # ESTABLISHED, not LISTEN
        self.assertEqual(ports["net.port.8081"]["code"], "port_closed")
        self.assertTrue(ports["net.port.8082"]["ok"])            # tcp6 listener

    def test_ports_unreadable_is_unavailable(self):
        o = M.collect_ports([8080], self.root)[0]
        self.assertEqual(o["code"], "unavailable")
        self.assertTrue(o["ok"])

    def test_battery(self):
        good = json.dumps({"health": "GOOD", "percentage": 80, "plugged": "UNPLUGGED",
                           "status": "DISCHARGING", "temperature": 31.2})
        low = json.dumps({"health": "GOOD", "percentage": 9, "plugged": "UNPLUGGED",
                          "status": "DISCHARGING", "temperature": 31.2})
        r = FakeRunner({("termux-battery-status",): (0, good, "")})
        o = M.collect_battery(r)[0]
        assert_contract(self, o)
        self.assertTrue(o["ok"])
        self.assertIn("percentage=80", o["evidence"])
        o = M.collect_battery(FakeRunner({("termux-battery-status",): (0, low, "")}))[0]
        self.assertEqual(o["code"], "battery_low")
        o = M.collect_battery(FakeRunner({("termux-battery-status",): (-1, "", "timed out after 15s")}))[0]
        self.assertEqual(o["code"], "unavailable")
        o = M.collect_battery(FakeRunner({}))[0]
        self.assertEqual(o["code"], "unavailable")


class LogFileTests(unittest.TestCase):
    def test_tail_and_incremental(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "core.log")
            write(p, "INFO start\nINFO model loaded\n")
            out = M.collect_logs([os.path.join(d, "*.log")])
            self.assertEqual(out[0]["component"], "log.core.log")
            self.assertTrue(out[0]["ok"])
            write(p, "ERROR llama-server exited with code 1\nTraceback (most recent call last):\n", "a")
            o = M.collect_logs([os.path.join(d, "*.log")])[0]
            assert_contract(self, o)
            self.assertEqual((o["ok"], o["severity"], o["code"]), (False, "error", "log_fatal"))
            # incremental: first scan sees errors, second sees nothing new
            state = {}
            self.assertFalse(M.collect_logs([os.path.join(d, "*.log")], state)[0]["ok"])
            self.assertTrue(M.collect_logs([os.path.join(d, "*.log")], state)[0]["ok"])
            write(p, "WARN slow\nerror: socket closed\n", "a")
            o = M.collect_logs([os.path.join(d, "*.log")], state)[0]
            self.assertEqual(o["code"], "log_errors")
            self.assertIn("1 error lines", o["message"])

    def test_no_files(self):
        o = M.collect_logs(["/nonexistent-dir-xyz/*.log"])[0]
        self.assertEqual((o["component"], o["code"]), ("log.none", "unavailable"))


class StoreTests(unittest.TestCase):
    def test_cap_deletes_oldest_own_files_only(self):
        with tempfile.TemporaryDirectory() as d:
            for day in ("2026-11-10", "2026-11-11", "2026-11-12"):
                write(os.path.join(d, day + ".jsonl"), "x" * 4000 + "\n")
            write(os.path.join(d, "notes.txt"), "y" * 50000)           # not ours: never deleted
            write(os.path.join(d, "2026-11-01.jsonl.bak"), "z" * 50000)  # not our pattern
            deleted = M.enforce_cap(d, 9000)
            self.assertEqual([os.path.basename(x) for x in deleted], ["2026-11-10.jsonl"])
            self.assertTrue(os.path.exists(os.path.join(d, "notes.txt")))
            self.assertTrue(os.path.exists(os.path.join(d, "2026-11-01.jsonl.bak")))
            total = sum(os.path.getsize(f) for f in M.store_files(d))
            self.assertLessEqual(total, 9000)

    def test_cap_trims_single_oversized_current_file(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "2026-11-15.jsonl")
            write(p, "".join('{"n": %d}\n' % i for i in range(2000)))
            M.enforce_cap(d, 4000, keep=p)
            self.assertLessEqual(os.path.getsize(p), 4000)
            with open(p) as f:
                lines = f.read().splitlines()
            self.assertEqual(json.loads(lines[-1])["n"], 1999)       # newest kept
            for l in lines:
                json.loads(l)                                         # no partial lines

    def test_watch_appends_and_dedups_crashes(self):
        with tempfile.TemporaryDirectory() as d:
            logf = os.path.join(d, "saved.txt")
            write(logf, LOGCAT)
            store = os.path.join(d, "store")
            os.makedirs(store)
            cfg = {"root": d, "logfile": logf, "battery": False, "storage_paths": [("HOME", d)],
                   "log_globs": [os.path.join(d, "none", "*.log")]}
            state = M.load_state(store)
            first = M.watch_once(cfg, store, state, 20 * 1048576)
            self.assertEqual(sum(1 for o in first if o["kind"] == "crash"), 3)
            state = M.load_state(store)                               # reload from disk like a restart
            second = M.watch_once(cfg, store, state, 20 * 1048576)
            self.assertEqual(sum(1 for o in second if o["kind"] == "crash"), 0)
            files = M.store_files(store)
            self.assertEqual(len(files), 1)
            with open(files[0]) as f:
                stored = [json.loads(l) for l in f]
            self.assertEqual(len(stored), len(first) + len(second))
            for o in stored:
                assert_contract(self, o)


class ReportTests(unittest.TestCase):
    def test_aggregation(self):
        now = int(time.time())
        o = M.obs
        data = [
            o("monitor:logcat", "app.com.meridian.core.crash", "crash", False, "error",
              "com.meridian.core crashed: java.lang.IllegalStateException: boom | top: a.b(C.java:1)", "e", "java_crash", now - 600),
            o("monitor:logcat", "app.com.meridian.core.crash", "crash", False, "error",
              "com.meridian.core crashed: java.lang.IllegalStateException: boom again", "e", "java_crash", now - 60),
            o("monitor:logcat", "app.com.meridian.core.crash", "crash", False, "error",
              "com.meridian.core crashed: java.lang.OutOfMemoryError: Failed to allocate", "e", "java_crash", now - 30),
            o("monitor:logcat", "app.com.meridian.chat.crash", "crash", False, "error",
              "com.meridian.chat not responding (ANR): Input dispatching timed out", "e", "anr", now - 100),
            o("monitor:logcat", "app.com.meridian.gaming.crash", "crash", False, "error",
              "com.meridian.gaming native crash: SIGSEGV (signal 11) | top: #00 pc ...", "e", "native_crash", now - 100),
            o("monitor:resource", "resource.memory", "resource", True, "info", "m",
              "mem_available_kb=1024000 mem_total_kb=8000000", None, now - 500),
            o("monitor:resource", "resource.memory", "resource", False, "warning", "m",
              "mem_available_kb=204800 mem_total_kb=8000000", "mem_low", now - 400),
            o("monitor:resource", "resource.thermal", "resource", False, "warning", "t",
              "max_c=48.5 zone=cpu", "thermal_high", now - 300),
            o("monitor:resource", "resource.thermal", "resource", True, "info", "t", "max_c=40.0 zone=cpu", None, now - 200),
            o("monitor:resource", "resource.thermal", "resource", True, "info", "x", "", "unavailable", now - 100),
            o("monitor:proc", "proc.llama-server", "process", True, "info", "p",
              "pid=1 rss_kb=1048576 cmd=llama-server", None, now - 100),
            # old: outside the window
            o("monitor:logcat", "app.old.crash", "crash", False, "error", "old crashed: x.Y: z", "e", "java_crash", now - 7200),
        ]
        with tempfile.TemporaryDirectory() as d:
            M.append_observations(d, data, 20 * 1048576)
            rep = M.build_report(M.load_observations(d, now - 3600), 3600)
            with redirect_stdout(io.StringIO()) as buf:
                rc = M.main(["report", "--store", d, "--since", "1h"])
            text = buf.getvalue()
        self.assertEqual(rc, 0)
        self.assertEqual(rep["observations"], len(data) - 1)
        groups = {(g["component"], g["exception"]): g["count"] for g in rep["crashes"]}
        self.assertEqual(groups, {
            ("app.com.meridian.core.crash", "java.lang.IllegalStateException"): 2,
            ("app.com.meridian.core.crash", "java.lang.OutOfMemoryError"): 1,
            ("app.com.meridian.chat.crash", "ANR"): 1,
            ("app.com.meridian.gaming.crash", "SIGSEGV (signal 11)"): 1,
        })
        self.assertEqual(rep["crashes"][0]["exception"], "java.lang.IllegalStateException")
        self.assertAlmostEqual(rep["peaks"]["min_mem_available_mb"]["value"], 200.0)
        self.assertAlmostEqual(rep["peaks"]["max_thermal_c"]["value"], 48.5)
        self.assertAlmostEqual(rep["peaks"]["max_rss_mb[llama-server]"]["value"], 1024.0)
        self.assertIn("java.lang.IllegalStateException x2", text)
        self.assertNotIn("app.old.crash", text)

    def test_parse_since(self):
        self.assertEqual(M.parse_since("1h"), 3600)
        self.assertEqual(M.parse_since("30m"), 1800)
        self.assertEqual(M.parse_since("2d"), 172800)
        self.assertEqual(M.parse_since("45"), 45)
        with self.assertRaises(ValueError):
            M.parse_since("yesterday")


class CliTests(unittest.TestCase):
    def test_once_json_with_fake_root_and_logfile(self):
        with tempfile.TemporaryDirectory() as d:
            write(os.path.join(d, "proc/meminfo"), "MemTotal: 8000000 kB\nMemAvailable: 100000 kB\n")
            logf = os.path.join(d, "saved.txt")
            write(logf, LOGCAT)
            with redirect_stdout(io.StringIO()) as buf:
                rc = M.main(["once", "--json", "--root", d, "--logfile", logf, "--no-battery",
                             "--ports", "8080", "--log-glob", os.path.join(d, "*.log")])
            out = json.loads(buf.getvalue())
        self.assertEqual(rc, 0)
        for o in out:
            assert_contract(self, o)
        comps = {o["component"]: o for o in out}
        self.assertEqual(comps["resource.memory"]["code"], "mem_critical")
        self.assertEqual(comps["net.port.8080"]["code"], "unavailable")
        self.assertIn("app.com.meridian.gaming.crash", comps)
        self.assertNotIn("resource.battery", comps)

    def test_no_network_imports_used(self):
        src = open(M.__file__).read()
        for bad in ("urllib", "http.client", "requests", "smtplib"):
            self.assertNotIn("import " + bad, src)


class InterleavedLogTest(unittest.TestCase):
    """A busy phone: other processes write between the lines of one crash."""

    def line(self, pid, tag, msg, sec=1):
        return "12-01 10:00:%02d.000 %5d %5d E %s: %s" % (sec, pid, pid, tag, msg)

    def test_anr_reason_after_many_other_lines(self):
        L = [self.line(1000, "ActivityManager", "ANR in com.a.b (com.a.b/.Main)")]
        L += [self.line(2000 + i, "Other", "noise") for i in range(40)]
        L += [self.line(3000, "Thing", "PID: 9"), self.line(1000, "Zygote", "Reason: not this one"),
              self.line(1000, "ActivityManager", "PID: 4321"), self.line(1000, "ActivityManager", "Reason: Input dispatching timed out")]
        c = M.parse_crashes("\n".join(L))
        self.assertEqual((len(c), c[0]["pid"], c[0]["message"]), (1, 4321, "Input dispatching timed out"))

    def test_two_tombstones_at_once(self):
        def tomb(w, pid, app):
            return [self.line(w, "DEBUG", "pid: %d, tid: %d, name: x  >>> %s <<<" % (pid, pid, app)),
                    self.line(w, "DEBUG", "signal 11 (SIGSEGV), code 1"), self.line(w, "DEBUG", "backtrace:"),
                    self.line(w, "DEBUG", "      #00 pc 0001  /lib/%s.so (f+1)" % app), self.line(w, "DEBUG", "      #01 pc 0002  /lib/%s.so (g+1)" % app)]
        a, b = tomb(10, 100, "com.one"), tomb(20, 200, "com.two")
        c = M.parse_crashes("\n".join(x for pair in zip(a, b) for x in pair))
        self.assertEqual([(x["package"], x["exception"], len(x["frames"])) for x in c],
                         [("com.one", "SIGSEGV (signal 11)", 2), ("com.two", "SIGSEGV (signal 11)", 2)])
        self.assertTrue(all("com.one" in f for f in c[0]["frames"]))

    def test_text_without_tags_ends_where_something_else_begins(self):
        c = M.parse_crashes("FATAL EXCEPTION: main\nProcess: com.a, PID: 7\njava.lang.IllegalStateException: x\nat com.a.B.c(B.java:1)\nStarting the server\nat com.other.D.e(D.java:2)\n")
        self.assertEqual((c[0]["package"], c[0]["frames"]), ("com.a", ["com.a.B.c(B.java:1)"]))

    def test_the_29th_of_february(self):
        now = time.mktime((2028, 1, 5, 0, 0, 0, 0, 0, -1))
        self.assertIsNone(M.logcat_ts("02-29", "10:00:00.0", now))
        self.assertEqual(time.localtime(M.logcat_ts("12-31", "10:00:00.0", now)).tm_year, 2027)


if __name__ == "__main__":
    unittest.main()
