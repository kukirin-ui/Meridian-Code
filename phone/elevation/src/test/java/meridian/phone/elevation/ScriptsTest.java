package meridian.phone.elevation;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

/** Core's script catalog: fixed text, arguments only as checked positional parameters, every entry valid sh. */
public class ScriptsTest {
    /** one accepted argument list per entry */
    static final Map<String, String[]> SAMPLE = new HashMap<>();
    static {
        String[] none = new String[0];
        for (String n : new String[] { "tune.mon", "tune.thr", "tune.freqs", "tune.top", "tune.battery", "tune.profile.now", "tune.again", "tune.loadstop",
            "tune.fixperf.now", "tune.therm.now", "tune.therm.reset", "tune.heatguard.now", "tune.heatguard.off", "tune.freeram", "tune.sync",
            "tune.power.now", "tune.bench.now", "tune.restrict.now", "tune.gos.now", "tune.siop.now", "tune.samstop", "tune.phantom.now", "tune.resetAll",
            "disp.refresh.now", "disp.refresh.reset", "disp.anim.now", "disp.res.now", "game.mode.now", "iso.stop", "rec.list", "rec.pid",
            "fp.policies", "tune.keep.now", "tune.prime.now", "tune.clocks", "mode.state", "mode.list", "mode.restore" }) SAMPLE.put(n, none);
        SAMPLE.put("mode.apply", new String[] { "" });
        for (String n : new String[] { "doctor.netState", "doctor.termuxKeepState", "doctor.heatState", "doctor.batteryState", "doctor.coreState", "doctor.permState", "doctor.wifiCycle", "doctor.dataCycle", "doctor.forgetWifi", "doctor.wifiOn", "doctor.dataOn", "doctor.airplaneOff", "doctor.airplaneCycle", "doctor.pdnsAuto", "doctor.pdnsRestore", "doctor.proxyClear", "doctor.portal", "doctor.phantomOff", "doctor.termuxKeep", "doctor.heatCool", "doctor.heatNormal", "doctor.saverOn", "doctor.permRunCommand" }) SAMPLE.put(n, none);
        SAMPLE.put("apps.stop", new String[] { "kill", "0", "1", "0" });
        SAMPLE.put("ram.move", new String[] { "6500" });
        SAMPLE.put("mem.top", none);
        SAMPLE.put("mode.keep", new String[] { "" });
        SAMPLE.put("qa.top", new String[0]);
        SAMPLE.put("sf.timestats", new String[0]);
        SAMPLE.put("sf.timestats.enable", new String[0]);
        SAMPLE.put("sf.timestats.dump", new String[0]);
        SAMPLE.put("sf.timestats.disable", new String[0]);
        for (String n : new String[] { "gfx.frames", "gfx.info", "game.modes" }) SAMPLE.put(n, new String[] { "com.mobile.legends" });
        SAMPLE.put("game.set", new String[] { "com.mobile.legends", "2" });
        SAMPLE.put("tune.keep", new String[] { "on" });
        SAMPLE.put("tune.policy", new String[] { "4" });
        SAMPLE.put("tune.gpuLive", new String[] { "/sys/kernel/gpu", "gpu_clock", "gpu_min_clock", "gpu_max_clock", "/sys/kernel/gpu/gpu_governor" });
        SAMPLE.put("tune.tele", new String[] { "1" });
        SAMPLE.put("tune.profile", new String[] { "model" });
        SAMPLE.put("tune.loadtest", new String[] { "20" });
        SAMPLE.put("tune.fixperf", new String[] { "true" });
        SAMPLE.put("tune.setting.now", new String[] { "enhcpu" });
        SAMPLE.put("tune.setting", new String[] { "gametemp", "1" });
        SAMPLE.put("tune.therm", new String[] { "3" });
        SAMPLE.put("tune.heatguard", new String[] { "90", "80", "60", "gentle" });
        SAMPLE.put("tune.power", new String[] { "1" });
        SAMPLE.put("tune.bench", new String[] { "on" });
        SAMPLE.put("tune.restrict", new String[] { "0,0" });
        SAMPLE.put("tune.siop", new String[] { "off" });
        SAMPLE.put("tune.gos", new String[] { "false" });
        SAMPLE.put("tune.phantom", new String[] { "off" });
        SAMPLE.put("disp.refresh", new String[] { "90" });
        SAMPLE.put("disp.anim", new String[] { "0.5" });
        SAMPLE.put("disp.res", new String[] { "0.75" });
        SAMPLE.put("game.mode", new String[] { "com.mobile.legends", "2", "0.8", "60" });
        SAMPLE.put("game.mode.reset", new String[] { "com.mobile.legends" });
        SAMPLE.put("iso.run", new String[] { "1", "0", "com.mobile.legends" });
        SAMPLE.put("rec.size", new String[] { "/data/local/tmp/meridian-rec/com.mobile.legends.1765684800.rec" });
        SAMPLE.put("rec.part", new String[] { "/data/local/tmp/meridian-rec/com.mobile.legends.1765684800.rec", "400001" });
        SAMPLE.put("fp.run", new String[] { "134217728", "4", "5" });
        SAMPLE.put("app.launch", new String[] { "com.mobile.legends" });
        SAMPLE.put("app.background", new String[] { "com.mobile.legends", "ignore" });
        SAMPLE.put("iso.watch", new String[] { "0", "1", "com.mobile.legends", "com.discord" });
        SAMPLE.put("qa.tap", new String[] { "540", "1200" });
        SAMPLE.put("qa.swipe", new String[] { "540", "1800", "540", "600", "300" });
        SAMPLE.put("qa.text", new String[] { "2+2" });
        SAMPLE.put("qa.key", new String[] { "KEYCODE_WAKEUP" });
        SAMPLE.put("qa.dump", new String[0]);
        SAMPLE.put("qa.shot", new String[] { "selftest-20261220-0412-chat-answer" });
        SAMPLE.put("qa.stop", new String[] { "com.meridian.chat" });
        SAMPLE.put("qa.log", new String[] { "com.meridian.chat" });
        SAMPLE.put("qa.screen", new String[0]);
        SAMPLE.put("far.tap", new String[] { "family", "540", "1200" });
        SAMPLE.put("far.swipe", new String[] { "family", "540", "1800", "540", "600", "300" });
        SAMPLE.put("far.text", new String[] { "com.meridian.chat", "2+2" });
        SAMPLE.put("far.key", new String[] { "family", "KEYCODE_BACK" });
        SAMPLE.put("far.dump", new String[] { "family" });
        SAMPLE.put("far.shot", new String[] { "family" });
        SAMPLE.put("far.film", new String[] { "family", "30", "chat-menu" });
        SAMPLE.put("far.cut", new String[0]);
        SAMPLE.put("far.keep", new String[] { "family", "chat-menu" });
        SAMPLE.put("far.films", new String[0]);
        SAMPLE.put("far.open", new String[] { "com.meridian.chat", "fresh" });
        SAMPLE.put("far.stop", new String[] { "com.meridian.chat" });
        SAMPLE.put("far.apps", new String[] { "family" });
        SAMPLE.put("far.remove", new String[] { "org.example.app" });
        SAMPLE.put("far.link", new String[] { "https://example.org/a?b=c" });
    }

    /* Self-Test: every qa.* entry is Core's alone, and each argument is a whole value of its own kind */
    @Test public void selfTestEntriesAreCoreOnly() {
        int n = 0;
        for (String op : Scripts.names()) {
            if (!op.startsWith("qa.")) continue;
            n++;
            assertTrue(op, Scripts.allowed(op, Ops.CORE));
            for (String other : new String[] { Ops.PARALLEL, Ops.GAMING, "com.meridian.chat", "com.meridian.nullcloud", "com.termux", "" }) {
                assertFalse(op + " for " + other, Scripts.allowed(op, other));
                assertThrows(op + " for " + other, Ops.Rejected.class, () -> Scripts.command(op, SAMPLE.get(op), other));
            }
            assertThrows(op + " with no caller", Ops.Rejected.class, () -> Scripts.command(op, SAMPLE.get(op), null));
        }
        assertEquals(10, n);
        assertEquals(Scripts.command("qa.tap", new String[] { "1", "2" }), Scripts.command("qa.tap", new String[] { "1", "2" }, Ops.CORE));
    }

    @Test public void selfTestArgumentsAreRefusedWhenBad() {
        for (String bad : new String[] { "-1", "1.5", "01", "100000", "1 2", "x", "", "1;id" })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("qa.tap", new String[] { bad, "10" }));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("qa.swipe", new String[] { "1", "2", "3", "4", "0" }));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("qa.swipe", new String[] { "1", "2", "3", "4", "10000" }));
        for (String bad : new String[] { "it's", "say \"hi\"", "a\nb", "$(id)", "`id`", "a\\b", "", "\u00e9", new String(new char[201]).replace('\0', 'a') })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("qa.text", new String[] { bad }));
        for (String bad : new String[] { "KEYCODE_HOME; reboot", "keycode_home", "1234", "HOME", "" })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("qa.key", new String[] { bad }));
        for (String bad : new String[] { "../x", "shot", "selftest-2026-0412-x", "selftest-20261220-0412-A", "selftest-20261220-0412-x/y" })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("qa.shot", new String[] { bad }));
        for (String bad : new String[] { "chat", "com.x y", "com.x;id", "../com.x" }) {
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("qa.stop", new String[] { bad }));
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("qa.log", new String[] { bad }));
        }
        assertThrows(Ops.Rejected.class, () -> Scripts.command("qa.dump", new String[] { "/sdcard/x.xml" }));   /* no path of the caller's */
        assertThrows(Ops.Rejected.class, () -> Scripts.command("qa.tap", new String[] { "1" }));
    }

    @Test public void everyEntryHasASampleAndBuildsFromFixedText() {
        assertEquals(Scripts.names(), SAMPLE.keySet());
        for (String n : Scripts.names()) {
            String cmd = Scripts.command(n, SAMPLE.get(n));
            int nl = cmd.indexOf('\n');
            StringBuilder want = new StringBuilder("set --");
            for (String a : SAMPLE.get(n)) want.append(" '").append(a).append('\'');
            assertEquals(n, want.toString(), cmd.substring(0, nl));
            /* after the first line comes only Core's own text, the same whatever the arguments */
            assertEquals(n, Scripts.PRELUDE + Scripts.text(n), cmd.substring(nl + 1));
        }
    }

    @Test public void stopAndWorkstationUseOneNeverTouchAndPackagePolicy() {
        String stop = Scripts.text("apps.stop");
        String workstation = Scripts.text("mode.apply");
        assertTrue(stop.contains("VPN=") && workstation.contains("VPN="));
        assertTrue(stop.contains("enabled_accessibility_services") && workstation.contains("enabled_accessibility_services"));
        assertTrue(stop.contains("com.google.android.gms") && workstation.contains("com.google.android.gms"));
        assertTrue(stop.contains("com.samsung.android.bixby.agent") && workstation.contains("com.samsung.android.bixby.agent"));
        /* one list, not a second copy: both scripts carry the shared lists, and the never-touch names appear once in each */
        assertTrue(stop.contains(Scripts.ISO_LISTS) && workstation.contains(Scripts.ISO_LISTS));
        assertEquals(1, stop.split("com\\.android\\.server\\.telecom", -1).length - 1);
        assertEquals(1, workstation.split("com\\.android\\.server\\.telecom", -1).length - 1);
    }

    @Test public void quotesNewlinesAndShellTextAreRefused() {
        for (String bad : new String[] { "model'", "model\n", "model; reboot", "$(id)", "model ", "", "MODEL" })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("tune.profile", new String[] { bad }));
        for (String bad : new String[] { "com.x'y", "com.x y", "com.x;id", "x", "../com.x", "com.x\n" })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("iso.run", new String[] { "1", "1", bad }));
        for (String bad : new String[] { "/sys/../data", "/sys/kernel/../../data", "/data/local/tmp", "/sys/a b", "/sys/a'b", "/sys/." })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("tune.gpuLive", new String[] { bad, "a", "b", "c", "d" }));
        for (String bad : new String[] { "..", ".", "a/b", "/proc/x", "a$b" })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("tune.gpuLive", new String[] { "/sys/kernel/gpu", bad, "b", "c", "d" }));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("tune.heatguard", new String[] { "29", "80", "60", "gentle" }));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("tune.heatguard", new String[] { "90", "80", "96", "gentle" }));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("tune.setting", new String[] { "low_power", "1" }));   /* only the two keys */
        for (String bad : new String[] { "/data/local/tmp/meridian-rec/../x.1.rec", "/data/local/tmp/meridian-rec/a.rec", "/data/local/tmp/x.1.rec", "/data/local/tmp/meridian-rec/a b.1.rec" })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("rec.size", new String[] { bad }));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("rec.part", new String[] { "/data/local/tmp/meridian-rec/a.1.rec", "0" }));
    }

    @Test public void countsAreExact() {
        assertThrows(Ops.Rejected.class, () -> Scripts.command("tune.mon", new String[] { "x" }));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("tune.profile", new String[0]));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("iso.run", new String[] { "1", "1" }));   /* at least one app */
        String[] many = new String[2 + 65];
        many[0] = "1"; many[1] = "1";
        for (int i = 2; i < many.length; i++) many[i] = "com.app.a" + i;
        assertThrows(Ops.Rejected.class, () -> Scripts.command("iso.run", many));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("no.such", new String[0]));
        assertThrows(Ops.Rejected.class, () -> Scripts.command(null, new String[0]));
    }

    @Test public void opsSendsCatalogEntriesToTheCatalog() {
        assertEquals(Scripts.command("tune.therm", new String[] { "2" }), Ops.command("tune.therm", new String[] { "2" }, "com.meridian.shell.gaming", p -> p));
    }

    /* sh -n parses without running; the entries are run by Android's mksh, which reads the same POSIX grammar */
    @Test public void everyEntryIsValidShell() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        for (String n : Scripts.names()) {
            Process p = new ProcessBuilder("/bin/sh", "-n").redirectErrorStream(true).start();
            try (OutputStream o = p.getOutputStream()) { o.write(Scripts.command(n, SAMPLE.get(n)).getBytes(StandardCharsets.UTF_8)); }
            assertTrue(n + " did not finish", p.waitFor(10, TimeUnit.SECONDS));
            String err = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            assertEquals(n + ": " + err, 0, p.exitValue());
        }
    }

    /* room for a model: other apps' memory moves to virtual RAM, only as much as is missing, and what was measured is said */
    /** a script's text with a folder of this test for its own: /data/local/tmp belongs to Core's helper, and an app such as Termux may not write there */
    private static String at(Path d, String script) throws java.io.IOException {
        Files.createDirectories(d.resolve("home")); String s = script.replace("HOME=/data/local/tmp;", "HOME=" + d + "/home;"); assertNotEquals("the script names its folder", script, s); return s;
    }
    static String move(String until, long avail, long swap) throws Exception {
        Path d = Files.createTempDirectory("ram"); String log = d + "/log", mem = d + "/mem";
        Files.write(Paths.get(mem), ("MemAvailable: " + avail * 1024 + " kB\nSwapFree: " + swap * 1024 + " kB\n").getBytes(StandardCharsets.UTF_8));
        String[][] fake = { { "dumpsys", "echo '  topResumedActivity=ActivityRecord{1 u0 com.meridian.chat/com.meridian.shell.MainActivity t9}'" }, { "settings", "echo com.samsung.android.honeyboard/.Ime" }, { "sleep", ":" },
            { "ps", "printf '%s\\n' 'RSS NAME' '900000 com.big.app' '800000 com.meridian.chat' '700000 com.samsung.android.honeyboard' '600000 com.meridian.core' '500000 com.termux' '400000 com.mid.app:web' '300000 /data/x/llama-server' '200000 system_server' '100000 com.small.app' '900 com.tiny.app'" },
            { "am", "echo \"$*\" >> " + log + "; awk '/^MemAvailable/ {print $1, $2 + 300*1024, $3} /^SwapFree/ {print $1, $2 - 400*1024, $3}' " + mem + " > " + mem + ".n && mv " + mem + ".n " + mem } };
        for (String[] f : fake) { Path x = d.resolve(f[0]); Files.write(x, ("#!/bin/sh\n" + f[1] + "\n").getBytes(StandardCharsets.UTF_8)); x.toFile().setExecutable(true); }
        ProcessBuilder b = new ProcessBuilder("/bin/sh", "-c", at(d, Scripts.command("ram.move", new String[] { until }, Ops.CHAT))); b.environment().put("PATH", d + ":" + System.getenv("PATH")); b.environment().put("MERIDIAN_MEMINFO", mem); b.redirectErrorStream(true);
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim(); p.waitFor();
        return out + "|" + (new File(log).exists() ? new String(Files.readAllBytes(Paths.get(log)), StandardCharsets.UTF_8).trim().replace("\n", ",") : "");
    }
    @Test public void otherAppsMakeRoomInVirtualRam() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        assertEquals("one is enough", "MOVED 1 5000 5300 400|compact full com.big.app", move("5200", 5000, 9000));
        assertEquals("the app in front, the keyboard, Core and Termux stay", "MOVED 3 5000 5900 1200|compact full com.big.app,compact full com.mid.app:web,compact full com.small.app", move("99999", 5000, 9000));
        assertEquals("room already", "MOVED 0 7000 7000 0|", move("6500", 7000, 9000));
        assertEquals("no virtual RAM: nothing is touched", "MOVED 0 5000 5000 0\nNOSWAP|", move("6500", 5000, 200));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("ram.move", new String[] { "6500", "x" }, Ops.CHAT));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("ram.move", new String[] { "1; reboot" }, Ops.CHAT));
        assertThrows(Ops.Rejected.class, () -> Scripts.command("ram.move", new String[] { "6500" }, "com.meridian.nullcloud"));
    }

    /* the owner's rule: while Meridian works, only Meridian and the basics run, and it stays that way */
    @Test public void whatWasOpenedLaterIsStoppedAgain() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        Path d = Files.createTempDirectory("keep"); Path core = Files.createDirectories(d.resolve("home/.meridian/core")); String log = d + "/log";
        Files.write(core.resolve("workstation-mode.tsv"), "# Workstation mode snapshot v1\ncom.a.shop|default|10\ncom.b.music|default|10\ncom.c.front|default|10\ncom.d.asleep|default|10\ncom.anthropic.claude|default|10\n".getBytes(StandardCharsets.UTF_8));
        String[][] fake = { { "dumpsys", "case \"$*\" in *media_session*) printf '  package=com.b.music\\n  state=PlaybackState {state=PLAYING(3), position=1}\\n  package=com.a.shop\\n  state=PlaybackState {state=PAUSED(2)}\\n';; *) echo '  topResumedActivity=ActivityRecord{1 u0 com.c.front/.Main t9}';; esac" },
            { "ps", "printf '%s\\n' NAME com.a.shop com.a.shop:push com.b.music com.c.front com.anthropic.claude com.whatsapp" }, { "am", "echo \"$*\" >> " + log } };
        for (String[] f : fake) { Path x = d.resolve(f[0]); Files.write(x, ("#!/bin/sh\n" + f[1] + "\n").getBytes(StandardCharsets.UTF_8)); x.toFile().setExecutable(true); }
        ProcessBuilder b = new ProcessBuilder("/bin/sh", "-c", at(d, Scripts.command("mode.keep", new String[] { "com.anthropic.claude" }, Ops.CORE))); b.environment().put("PATH", d + ":" + System.getenv("PATH")); b.redirectErrorStream(true);
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim(); p.waitFor();
        assertEquals("KEPT 1 com.a.shop", out);
        assertEquals("force-stop com.a.shop", new String(Files.readAllBytes(Paths.get(log)), StandardCharsets.UTF_8).trim());
        assertThrows(Ops.Rejected.class, () -> Scripts.command("mode.keep", new String[] { "" }, Ops.CHAT));
    }

    /* who holds the memory: one app's processes added up, small ones left out, only the PSS section read, no name that is not a name */
    @Test public void whoHoldsTheMemoryIsNamed() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        Path d = Files.createTempDirectory("top"); Path x = d.resolve("dumpsys");
        Files.write(x, ("#!/bin/sh\ncat <<'E'\nTotal RSS by process:\n  9,000,000K: com.wrong (pid 1)\n\nTotal PSS by process:\n    512,000K: com.big.app (pid 11 / activities)\n    307,200K: com.big.app:web (pid 12)\n    900,000K: system (pid 13)\n    204,800K: $(reboot) (pid 14)\n    61,000K: com.small (pid 15)\n\nTotal PSS by OOM adjustment:\n  8,000,000K: Native\nE\n").getBytes(StandardCharsets.UTF_8));
        x.toFile().setExecutable(true);
        ProcessBuilder b = new ProcessBuilder("/bin/sh", "-c", at(d, Scripts.command("mem.top", new String[0], "com.meridian.nullcloud"))); b.environment().put("PATH", d + ":" + System.getenv("PATH")); b.redirectErrorStream(true);
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim(); p.waitFor();
        assertEquals("HELD 878 system\nHELD 800 com.big.app", out);
        assertThrows(Ops.Rejected.class, () -> Scripts.command("mem.top", new String[] { "x" }, Ops.CHAT));
    }

    /* extra injection and system-package cases for qa.* */
    @Test public void selfTestRejectsUnicodeLookalikesAndLongValues() {
        for (String bad : new String[] { "１", "\u2212", "\u2018hi\u2019", "a\u0000b", new String(new char[300]).replace('\0', 'x') })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("qa.text", new String[] { bad }));
        for (String bad : new String[] { "540; reboot", "540\n", "$(id)", "`id`", "540' ; id" })
            assertThrows(bad, Ops.Rejected.class, () -> Scripts.command("qa.tap", new String[] { bad, "10" }));
    }

    @Test public void selfTestStopRefusesEveryAppButTheFamilys() {
        /* SELFTEST-SECURITY.md finding 4, fixed: qa.stop (Self-Test's Recovery) stops only com.meridian.* */
        for (String pkg : new String[] { "com.android.settings", "com.android.systemui", "android", "com.termux", "com.meridianx.evil", "com.meridian" })
            assertThrows(pkg, Ops.Rejected.class, () -> Scripts.command("qa.stop", new String[] { pkg }, Ops.CORE));
        for (String pkg : new String[] { "com.meridian.shell.gaming", "com.meridian.chat", "com.meridian.parallel", "com.meridian.nullcloud" }) {
            String cmd = Scripts.command("qa.stop", new String[] { pkg }, Ops.CORE);
            assertTrue(cmd, cmd.contains("am force-stop \"$1\"") || cmd.contains(pkg));
        }
    }

    /* TASK1 case 4, expected ALLOW: Self-Test's qa.* runs on Core's own native path (Elevation.runOp -> this catalog) with
       Core as the caller Android names; no page and no confirm is in that path. Any other caller is refused, and Core's
       page bridge has no route to qa.* at all (front/shell NativeConfirmTest.case2: qa.tap through the bridge is DENY). */
    @Test public void task1SelfTestsQaRunsNativelyForCoreAndForNobodyElse() {
        String cmd = Scripts.command("qa.tap", new String[] { "540", "1200" }, Ops.CORE);
        assertTrue(cmd, cmd.contains("input tap"));
        assertTrue(cmd, cmd.contains("540") && cmd.contains("1200"));
        for (String caller : new String[] { "com.meridian.chat", "com.meridian.parallel", "com.meridian.nullcloud", "com.evil.app" })
            assertThrows(caller, Ops.Rejected.class, () -> Scripts.command("qa.tap", new String[] { "540", "1200" }, caller));
    }

    @Test public void appLaunchUsesResolveActivityAndNeverMonkey() throws Exception {
        String cmd = Scripts.command("app.launch", new String[] { "com.meridian.chat" }, Ops.CORE);
        assertTrue("app.launch must resolve launcher activity via cmd package resolve-activity: " + cmd,
            cmd.contains("cmd package resolve-activity"));
        assertTrue("app.launch must launch via am start -n: " + cmd,
            cmd.contains("am start -n"));
        assertFalse("app.launch must never invoke monkey: " + cmd,
            Pattern.compile("\\bmonkey\\b").matcher(cmd).find());

        /* Scan phone/elevation, update/setup and front/core sources so monkey can never return */
        Path root = Paths.get("").toAbsolutePath();
        while (root != null && !Files.exists(root.resolve("settings.gradle"))) root = root.getParent();
        assertTrue("repo root not found", root != null);
        Pattern monkeyRx = Pattern.compile("\\bmonkey\\b");
        for (String rel : new String[] {
                "phone/elevation/src/main", "phone/elevation/src/android",
                "update/setup/src/main", "update/setup/src/android",
                "front/core/src/main", "front/core/src/android", "front/core/web" }) {
            Path dir = root.resolve(rel);
            if (!Files.isDirectory(dir)) continue;
            try (Stream<Path> walk = Files.walk(dir)) {
                for (Path p : (Iterable<Path>) walk.filter(Files::isRegularFile)::iterator) {
                    String name = p.getFileName().toString();
                    if (!(name.endsWith(".java") || name.endsWith(".js") || name.endsWith(".sh"))) continue;
                    String text = Files.readString(p, StandardCharsets.UTF_8);
                    assertFalse("monkey must not appear in " + root.relativize(p), monkeyRx.matcher(text).find());
                }
            }
        }
    }

    @Test public void qaTopIsCoreOnlyAndRejectsExtraArguments() {
        String cmd = Scripts.command("qa.top", new String[0], Ops.CORE);
        assertTrue("qa.top must emit PKG=: " + cmd, cmd.contains("PKG="));
        for (String caller : new String[] { "com.meridian.chat", "com.meridian.parallel", "com.meridian.shell.gaming", "com.meridian.nullcloud", "com.evil.app", "", null })
            assertThrows("non-Core caller must be denied: " + caller, Ops.Rejected.class,
                () -> Scripts.command("qa.top", new String[0], caller));
        assertThrows("qa.top must reject 1 arg", Ops.Rejected.class,
            () -> Scripts.command("qa.top", new String[] { "com.meridian.core" }, Ops.CORE));
        assertThrows("qa.top must reject empty string arg", Ops.Rejected.class,
            () -> Scripts.command("qa.top", new String[] { "" }, Ops.CORE));
        assertThrows("qa.top must reject multiple args", Ops.Rejected.class,
            () -> Scripts.command("qa.top", new String[] { "a", "b" }, Ops.CORE));
    }

    /** one tune.* operation in a real shell; server: the number of Android's system process, another one after a restart. What was asked of Android */
    private static String tune(Path d, String server, String op, String... args) throws Exception {
        Path log = d.resolve("did"); Files.deleteIfExists(log);
        for (String n : new String[] { "cmd", "settings", "am" }) { Path x = d.resolve(n); Files.write(x, ("#!/bin/sh\necho \"" + n + " $*\" >> " + log + "\n").getBytes(StandardCharsets.UTF_8)); x.toFile().setExecutable(true); }
        Path x = d.resolve("pidof"); Files.write(x, ("#!/bin/sh\necho " + server + "\n").getBytes(StandardCharsets.UTF_8)); x.toFile().setExecutable(true);
        x = d.resolve("dumpsys"); Files.write(x, "#!/bin/sh\n:\n".getBytes(StandardCharsets.UTF_8)); x.toFile().setExecutable(true);
        ProcessBuilder b = new ProcessBuilder("/bin/sh", "-c", Scripts.command(op, args, Ops.CORE).replace("/data/local/tmp", d.toString()).replace("sleep 5", ":")); b.environment().put("PATH", d + ":" + System.getenv("PATH")); b.redirectErrorStream(true);
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim(); p.waitFor();
        return out.substring(out.lastIndexOf('\n') + 1) + "|" + (Files.exists(log) ? new String(Files.readAllBytes(log), StandardCharsets.UTF_8) : "");
    }
    @Test public void aRestartDoesNotTakeAwayWhatTheOwnerChose() throws Exception {
        Path d = Files.createTempDirectory("again");
        assertEquals("nothing was ever chosen: nothing is done", "AGAIN=|", tune(d, "900", "tune.again"));
        assertTrue(tune(d, "900", "tune.profile", "perf").contains("cmd thermalservice override-status 0"));
        assertEquals("the same life of the system: it still holds", "SAME|", tune(d, "900", "tune.again"));
        String after = tune(d, "1200", "tune.again");
        assertTrue(after, after.startsWith("AGAIN=profile=perf|") && after.contains("cmd thermalservice override-status 0"));
        assertEquals("once is enough", "SAME|", tune(d, "1200", "tune.again"));
        tune(d, "1200", "tune.therm", "2"); after = tune(d, "1300", "tune.again");
        assertTrue("the last thing said counts: " + after, after.startsWith("AGAIN=profile=perf thermal=2|") && after.trim().endsWith("cmd thermalservice override-status 2"));
        tune(d, "1300", "tune.profile", "normal");
        after = tune(d, "1300", "tune.profile", "free"); assertTrue(after, after.contains("override-status 0") && after.lastIndexOf("sem_enhanced_cpu_responsiveness 0") > after.lastIndexOf("sem_enhanced_cpu_responsiveness 1") && !after.contains("fixed-performance-mode-enabled true"));
        after = tune(d, "1350", "tune.again"); assertTrue(after, after.startsWith("AGAIN=profile=free|")); tune(d, "1350", "tune.profile", "normal");
        assertEquals("back to normal stays normal", "AGAIN=|", tune(d, "1400", "tune.again"));
        /* the heat guard: a program that ended with the phone, its number now somebody else's */
        Path g = Files.createDirectories(d.resolve(".meridian/heatguard")); Files.write(g.resolve("guard.sh"), "echo \"$2 $3 $4 $5\" > \"$1/ran\"; sleep 3\n".getBytes(StandardCharsets.UTF_8));
        Files.write(g.resolve("limits"), "90 80 60 gentle\n".getBytes(StandardCharsets.UTF_8)); Files.write(g.resolve("pid"), (ProcessHandle.current().pid() + "\n").getBytes(StandardCharsets.UTF_8));
        assertEquals("AGAIN=guard=on|", tune(d, "1500", "tune.again")); Thread.sleep(400);
        assertEquals("90 80 60 gentle", new String(Files.readAllBytes(g.resolve("ran")), StandardCharsets.UTF_8).trim());
        assertFalse(new String(Files.readAllBytes(g.resolve("pid")), StandardCharsets.UTF_8).trim().equals("" + ProcessHandle.current().pid()));
        assertTrue("another program's number is not killed", Scripts.HG_STOP.contains("grep -qa guard.sh"));
    }

    /** far.*: run in a real shell with a played Android; the focus decides, not the activity on top */
    /** the windows as dumpsys window windows lists them: the shade's window, not on screen */
    private static final String SHADE_HIDDEN = "\n  Window #3 Window{9a1 u0 NotificationShade}:\n    mViewVisibility=0x8 mHaveFrame=true mObscured=false\n    isOnScreen=false\n    isVisible=false\n";
    private static String far(String op, String focus, String notes, String... args) throws Exception { return farWindows(op, focus, notes, SHADE_HIDDEN, args); }
    private static String farWindows(String op, String focus, String notes, String wins, String... args) throws Exception {
        Path d = Files.createTempDirectory("far"); String log = d + "/did";
        String[][] fake = { { "dumpsys", "case \"$1\" in window) echo '  mCurrentFocus=Window{4e3f u0 " + focus + "}'; printf '%s' \"$WINS\";; activity) echo '  topResumedActivity=ActivityRecord{1 u0 com.meridian.chat/com.meridian.shell.MainActivity t9}';; esac" }, { "cmd", "echo '" + notes + "'" }, { "input", "echo \"input $*\" >> " + log },
            { "pm", "case \"$1\" in list) echo package:org.example.app;; *) echo \"pm $*\" >> " + log + "; echo Success;; esac" }, { "screencap", "echo \"cap\" >> " + log + "; echo png > \"$2\"" } };
        for (String[] f : fake) { Path x = d.resolve(f[0]); Files.write(x, ("#!/bin/sh\n" + f[1] + "\n").getBytes(StandardCharsets.UTF_8)); x.toFile().setExecutable(true); }
        ProcessBuilder b = new ProcessBuilder("/bin/sh", "-c", "sdcard() { :; }; " + Scripts.command(op, args, Ops.CORE).replace("HOME=/data/local/tmp;", "HOME=" + d + ";")); b.environment().put("PATH", d + ":" + System.getenv("PATH")); b.environment().put("WINS", wins); b.redirectErrorStream(true);
        Process p = b.start(); String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim(); int e = p.waitFor();
        return e + "|" + out + "|" + (new File(log).exists() ? new String(Files.readAllBytes(Paths.get(log)), StandardCharsets.UTF_8).trim() : "");
    }
    @Test public void anAgentsTouchLandsOnlyOnTheAppItIsFor() throws Exception {
        String chat = "com.meridian.chat/com.meridian.shell.MainActivity";
        assertEquals("0|DONE com.meridian.chat|input tap 10 20", far("far.tap", chat, "", "family", "10", "20"));
        assertEquals("0|DONE com.meridian.chat|input tap 10 20", far("far.tap", chat, "", "com.meridian.chat", "10", "20"));
        assertEquals("3|FRONT com.meridian.chat|", far("far.tap", chat, "", "com.android.chrome", "10", "20"));
        assertEquals("3|FRONT com.whatsapp|", far("far.tap", "com.whatsapp/com.whatsapp.Main", "", "family", "10", "20"));
        assertEquals("the notifications are down over the app", "3|FRONT (NotificationShade)|", far("far.tap", "NotificationShade", "", "family", "10", "20"));
        assertEquals("another Meridian that is not ours", "3|FRONT com.meridian.evil|", far("far.tap", "com.meridian.evil/x.Y", "", "family", "10", "20"));
        assertEquals("a list the app opened is the app", "0|DONE com.meridian.chat|input keyevent KEYCODE_BACK", far("far.key", "PopupWindow:4f2a", "", "family", "KEYCODE_BACK"));
        for (String n : new String[] { "0|com.meridian.core|7461|null|10412", "0|com.meridian.core|7460|null|10412", "0|com.meridian.core|7462|null|10412", "0|com.meridian.parallel|7440|null|10413" })
            assertEquals("a question of Meridian's waits: no finger but the owner's", "4|ASKING|", far("far.tap", chat, n, "family", "10", "20"));
        assertEquals("news that is only to be read stops nothing", "0|DONE com.meridian.chat|input tap 10 20", far("far.tap", chat, "0|com.meridian.core|7463|null|10412", "family", "10", "20"));
        assertEquals("0|DONE com.meridian.chat|input tap 10 20", far("far.tap", chat, "0|com.example|7461|null|1", "family", "10", "20"));
        assertEquals("3|FRONT com.whatsapp|", far("far.shot", "com.whatsapp/x.Y", "", "family"));
        assertEquals("0|cG5nCg==|cap", far("far.shot", chat, "", "family"));
        /* a heads-up lies over the app and does not take the focus: its picture is not sent */
        String shown = "\n  Window #3 Window{9a1 u0 NotificationShade}:\n    mViewVisibility=0x0 mHaveFrame=true mObscured=false\n    isOnScreen=true\n    isVisible=true\n";
        assertEquals("a heads-up is on screen", "6|COVERED|", farWindows("far.shot", chat, "", shown, "family"));
        assertEquals("a heads-up is on screen", "6|COVERED|", farWindows("far.keep", chat, "", shown, "family", "chat-menu"));
        String typed = "\n  Window #3 Window{9a1 u0 StatusBar}:\n    mAttrs={(0,0)(fillxfill) ty=NOTIFICATION_SHADE}\n    isVisible=true\n";
        assertEquals("the shade's window known by its type", "6|COVERED|", farWindows("far.shot", chat, "", typed, "family"));
        String unsure = "\n  Window #3 Window{9a1 u0 NotificationShade}:\n    mViewVisibility=0x0 mHaveFrame=true\n";
        assertEquals("the shade's window without a word on isVisible, and shown", "6|COVERED|", farWindows("far.shot", chat, "", unsure, "family"));
        assertEquals("the windows could not be read: no picture", "6|COVERED|", farWindows("far.shot", chat, "", "", "family"));
        String other = "\n  Window #3 Window{9a1 u0 com.meridian.chat/.Main}:\n    isVisible=true\n";
        assertEquals("no shade window recognised: no picture", "6|COVERED|", farWindows("far.shot", chat, "", other, "family"));
    }
    @Test public void anAgentRemovesOnlyWhatWasAddedAndNeverItsOwnGround() throws Exception {
        assertEquals("0|Success|pm uninstall org.example.app", far("far.remove", "x/y", "", "org.example.app"));
        assertEquals("2|NOT_ADDED|", far("far.remove", "x/y", "", "com.android.phone"));
        assertEquals("3|REFUSED|", far("far.remove", "x/y", "", "com.meridian.core")); assertEquals("3|REFUSED|", far("far.remove", "x/y", "", "com.termux"));
    }
    @Test public void onlyCoreHasTheAgentsScripts() {
        for (String op : Scripts.names()) if (op.startsWith("far.")) for (String who : new String[] { Ops.CHAT, Ops.PARALLEL, Ops.GAMING, "com.meridian.nullcloud" }) assertFalse(op + who, Scripts.allowed(op, who));
    }
}
