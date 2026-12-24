package meridian.phone.termuxjobs;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import meridian.kernel.testtools.Programs;

/** The Termux job as the old Chat app ran it, its script run for real in bash with a temporary HOME. */
public final class PageJobTest {
    static String[] bash(String script, Path home) throws Exception {
        ProcessBuilder b = new ProcessBuilder("bash", "-c", script).redirectErrorStream(true);
        b.environment().put("HOME", home.toString()); b.environment().put("PREFIX", home.resolve("usr").toString());
        Process p = Programs.quiet(b, home).start(); String o = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(p.waitFor(60, TimeUnit.SECONDS)); return new String[] { o, String.valueOf(p.exitValue()) };
    }

    @Test public void theScriptRunsTheCommandAndGivesItsOutputAndCode() throws Exception {
        assumeTrue(Programs.has("bash"));
        Path home = Files.createTempDirectory("tjhome");
        String sc = PageJob.script("echo hello; echo 'it''s'; exit 3", 0, "tok", "MERIDIAN_RUN_abc");
        String[] r = bash(sc, home);
        assertEquals("hello\nits\n", r[0]); assertEquals("3", r[1]);
        assertFalse("the pid file is gone at the end", Files.exists(home.resolve(".meridian/pid")));
        assertEquals("3", Files.readString(home.resolve(".meridian/code")).trim());
        assertTrue(Files.readString(home.resolve("usr/etc/apt/apt.conf.d/99meridian")).contains("--force-confold"));
    }

    @Test public void aPreviousCodeIsNotThisCommand() throws Exception {
        assumeTrue(Programs.has("bash"));
        Path home = Files.createTempDirectory("tjhome");
        Files.createDirectories(home.resolve(".meridian"));
        Files.writeString(home.resolve(".meridian/code"), "0\n");
        String sc = PageJob.script("echo should-not-run", 0, "t", "M");
        sc = sc.replace("bash \"$HOME/.meridian/run.sh\" > \"$HOME/.meridian/live.log\" 2>&1; status=$?\n", "status=1\n");
        String[] r = bash(sc, home);
        assertFalse(r[0], r[0].contains("should-not-run"));
        assertEquals("a stale exit 0 is not this run", "1", r[1]);
        Path home2 = Files.createTempDirectory("tjhome");
        String missing = PageJob.script("echo nope", 0, "t", "M").replace("bash \"$HOME/.meridian/run.sh\" > \"$HOME/.meridian/live.log\" 2>&1; status=$?\n", "status=\n");
        assertEquals("a missing code is not exit 0", "1", bash(missing, home2)[1]);
    }

    @Test public void theLiveOutputComesToTheSocketAfterTheToken() throws Exception {
        assumeTrue(Programs.has("bash", "script"));
        assumeTrue(Programs.has("nc"));
        Path home = Files.createTempDirectory("tjhome");
        try (ServerSocket ss = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))) {
            StringBuilder got = new StringBuilder(); String tok = PageJob.token(new SecureRandom());
            Thread t = new Thread(() -> { try { while (true) { try (Socket s = ss.accept(); BufferedReader r = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8))) {
                String first = r.readLine(); if (!tok.equals(first)) continue; String l; while ((l = r.readLine()) != null) synchronized (got) { got.append(l).append('\n'); } } } } catch (Exception e) { /* accept() throws when the test closes the server; that ends the reader thread. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/net/ServerSocket.html#accept() */ } });
            t.setDaemon(true); t.start();
            /* toybox nc is Android's; this test has the system nc stand in for it */
            String sc = PageJob.script("echo one; sleep 1; echo two", ss.getLocalPort(), tok, "MERIDIAN_RUN_x").replace("/system/bin/toybox nc", "nc -N").replace("/system/bin/script", "/nonexistent/script").replace("elif command -v script", "elif false");
            String[] r = bash(sc, home);
            assertTrue(r[0], r[0].contains("one") && r[0].contains("two")); assertEquals("0", r[1]);
            Thread.sleep(500);
            synchronized (got) { assertTrue(got.toString(), got.toString().contains("one")); }
        }
    }

    @Test public void packageCommandsWaitForAnotherPackageCommand() {
        String a = PageJob.script("pkg install -y clang", 0, "t", "M"), b = PageJob.script("ls", 0, "t", "M");
        assertTrue(a.contains("Another package command is still running in Termux") && a.contains("dpkg --configure -a"));
        assertFalse(b.contains("Another package command")); assertTrue(b.contains("[ \"$alive\" = 0 ]"));
    }

    @Test public void theJobsLifeAsTheOldAppHadIt() {
        PageJob j = new PageJob(); int g = j.begin();
        assertEquals("{\"done\":false,\"out\":\"\",\"code\":-1}", j.status());
        j.live(new StringBuilder("working\n"), false); assertTrue(j.status().contains("\"out\":\"working\\n\""));
        j.result(g, -1, "", "all done", "a warning", 0, "8");
        assertEquals("{\"done\":true,\"out\":\"all done\\na warning\\nexit 0\",\"code\":0}", j.status());
        int g2 = j.begin(); assertFalse("a result of an old generation is ignored", false);
        j.result(g2 - 1, -1, "", "late", "", 0, "4"); assertTrue(j.status().contains("\"done\":false"));
        assertTrue(j.timeout(g2)); assertTrue(j.status().contains("the command never started"));
        int g3 = j.begin(); j.started = true; assertFalse("a job that sent a line is not timed out", j.timeout(g3));
        assertTrue(j.stopped(g3)); assertTrue(j.status().contains("[stopped by you]") && j.status().contains("\"code\":130"));
        int g4 = j.begin(); j.result(g4, 2, "Termux: allow-external-apps is not true", null, null, -1, null);
        assertTrue(j.status().contains("Termux blocked Parallel before the command started") && j.status().contains("\"code\":1"));
        assertEquals("external", PageJob.refusalKind("allow-external-apps")); assertEquals("refused", PageJob.refusalKind("x"));
    }

    @Test public void refusalsAndTrimming() {
        assertEquals("That command contains a character the shell cannot run.", PageJob.refuse("a\0b"));
        assertEquals("That command is too long to run from here.", PageJob.refuse("x".repeat(100001)));
        assertNull(PageJob.refuse("ls"));
        String big = "y".repeat(30000); String t = PageJob.trim(big);
        assertTrue(t.startsWith("[earlier output trimmed]\n")); assertEquals(24000, t.length());
        assertEquals("'it'\\''s'", PageJob.quote("it's"));
        assertTrue(PageJob.token(new SecureRandom()).matches("[0-9a-f]{24}"));
    }

    @Test public void theLiveReaderTakesOnlyItsTokenAndKeepsTheEnd() {
        PageJob j = new PageJob(); int g = j.begin(); j.token = "abc";
        PageJob.Live l = j.new Live();
        assertFalse(l.first("other")); assertFalse(j.started);
        assertTrue(l.first("abc")); assertTrue(j.started);
        for (int i = 0; i < 3000; i++) l.line("line " + i + " ........", i * 300L);
        l.end();
        String s = j.status();
        assertTrue(s, s.startsWith("{\"done\":false,\"out\":\"[earlier output trimmed]\\n")); assertTrue(s.contains("line 2999"));
        assertFalse(j.timeout(g));
    }

    @Test public void theLinkCheckAndNotices() {
        assertEquals("ok", PageJob.pingStatus(-1, "", "meridian-link-ok\n")); assertEquals("refused", PageJob.pingStatus(-1, "", ""));
        assertEquals("external", PageJob.pingStatus(1, "allow-external-apps is false", null));
        assertEquals(Boolean.TRUE, PageJob.linkAfter("ok")); assertEquals(Boolean.FALSE, PageJob.linkAfter("external")); assertNull(PageJob.linkAfter("refused"));
        assertEquals("setup", PageJob.told("external"));
        assertEquals("window.meridianTermux&&window.meridianTermux(\"timeout\",\"\")", PageJob.notice("timeout", ""));
        assertTrue(PageJob.visible("ls 'a'").contains("printf -- %s 'ls '\\''a'\\''' > \"$HOME/.meridian/open.sh\""));
    }

    private static boolean processAlive(long pid) throws Exception {
        Path stat = java.nio.file.Paths.get("/proc/" + pid + "/stat");
        if (!Files.exists(stat)) return false;
        String line;
        try { line = Files.readString(stat); } catch (Exception gone) { return false; }
        int close = line.lastIndexOf(')');
        String rest = close < 0 ? "" : line.substring(close + 1).trim();
        return !rest.isEmpty() && rest.charAt(0) != 'Z';
    }

    @Test public void theKillScriptStopsTheOwnedProcessTreeAndRejectsStalePidFiles() throws Exception {
        assumeTrue(Programs.has("bash"));
        Path home = Files.createTempDirectory("tjhome");
        Path meridian = Files.createDirectories(home.resolve(".meridian"));
        Path command = meridian.resolve("cmd.sh");
        Path childPidFile = meridian.resolve("child.pid");
        String childScript = "sleep 300 & echo $! > " + childPidFile + "; wait";
        Files.writeString(command, "bash -c " + PageJob.quote(childScript) + " & wait\n");
        Process parent = new ProcessBuilder("bash", command.toString()).start();
        long until = System.currentTimeMillis() + 3000L;
        while (!Files.exists(childPidFile) && System.currentTimeMillis() < until) Thread.sleep(25L);
        assertTrue("nested child started", Files.exists(childPidFile));
        long childPid = Long.parseLong(Files.readString(childPidFile).trim());
        Files.writeString(meridian.resolve("pid"), String.valueOf(parent.pid()));
        String[] result = bash(PageJob.KILL, home);
        assertEquals("0", result[1]);
        assertTrue(parent.waitFor(5, TimeUnit.SECONDS));
        long childUntil = System.currentTimeMillis() + 5000L;
        while (processAlive(childPid) && System.currentTimeMillis() < childUntil) Thread.sleep(50L);
        assertFalse("grandchild process must no longer be running", processAlive(childPid));

        Process unrelated = new ProcessBuilder("sleep", "300").start();
        try {
            Files.writeString(meridian.resolve("pid"), String.valueOf(unrelated.pid()));
            bash(PageJob.KILL, home);
            assertTrue("a stale pid file must not kill an unrelated process", unrelated.isAlive());
        } finally {
            unrelated.destroy();
            unrelated.waitFor(2, TimeUnit.SECONDS);
        }
        assertEquals("0", bash(PageJob.KILL, Files.createTempDirectory("tjhome"))[1]);
    }

    @Test public void ownerScopedJobsCannotBeStoppedByAnotherPage() {
        PageJob j = new PageJob();
        int lab = j.begin("lab-kit");
        assertTrue(j.owns("lab-kit", lab));
        assertFalse(j.owns("parallel", lab));
        assertFalse(j.stopped(lab, "parallel"));
        assertFalse(j.stopped(lab, "legacy"));
        assertTrue(j.owns("lab-kit", lab));
        assertTrue(j.stopped(lab, "lab-kit"));
        assertFalse(j.owns("lab-kit", lab));
        assertTrue("its page still hears how it ended", j.mayRead("lab-kit", lab)); assertFalse(j.mayRead("parallel", lab));
        j.begin("parallel"); assertFalse("until the next job", j.mayRead("lab-kit", lab));
    }

    @Test public void aLaterGenerationCannotBeStoppedByAStaleOwnerHandle() {
        PageJob j = new PageJob();
        int old = j.begin("lab-kit");
        j.end("done", 0);
        int current = j.begin("parallel");
        assertFalse(j.stopped(old, "lab-kit"));
        assertFalse(j.owns("lab-kit", old));
        assertTrue(j.owns("parallel", current));
        assertTrue(j.stopped(current, "parallel"));
    }

    @Test public void ownerNamesAreRestricted() {
        assertTrue(PageJob.validOwner("lab-kit"));
        assertFalse(PageJob.validOwner("lab kit"));
        assertFalse(PageJob.validOwner(new String(new char[49]).replace('\0', 'x')));
    }

    @Test public void cancelledOneSlotWaitsForKillGraceBeforeReuse() {
        PageJob j = new PageJob();
        int generation = j.begin("lab-kit");
        j.busy = true;
        assertTrue(j.stopped(generation, "lab-kit"));
        long stoppedAt = j.stoppedAtMs();
        assertFalse(j.releaseIfReady(stoppedAt + 1499L));
        assertTrue(j.busy);
        assertTrue(j.releaseIfReady(stoppedAt + 1500L));
        assertFalse(j.busy);
    }


    /* the one link line: allow-external-apps set once (never a second line), Termux's settings reloaded, the app brought back */
    @org.junit.Test public void theLinkLineSetsTheSwitchOnceAndBringsTheAppBack() throws Exception {
        String line = PageJob.linkLine("com.meridian.core/com.meridian.core.CoreActivity");
        org.junit.Assert.assertTrue(line, line.endsWith("; am start -n com.meridian.core/com.meridian.core.CoreActivity --ez meridian_linked true >/dev/null 2>&1"));
        org.junit.Assert.assertTrue(line.startsWith(PageJob.BOND));
        org.junit.Assert.assertEquals("not a component: the line only links Termux", PageJob.BOND, PageJob.linkLine("x; rm -rf ~"));
        org.junit.Assert.assertEquals(PageJob.BOND, PageJob.linkLine(null));
        java.io.File sh = new java.io.File("/bin/sh");
        org.junit.Assume.assumeTrue("needs a shell", sh.canExecute());
        java.io.File home = java.nio.file.Files.createTempDirectory("bond").toFile();
        java.io.File props = new java.io.File(home, ".termux/termux.properties");
        props.getParentFile().mkdirs();
        java.nio.file.Files.write(props.toPath(), "extra-keys = []\nallow-external-apps = false\n".getBytes("UTF-8"));
        /* run it twice, with the temp dir as HOME, and read the file */
        for (int run = 0; run < 2; run++) {
            ProcessBuilder b = new ProcessBuilder("/bin/sh", "-c", PageJob.BOND.replace("termux-reload-settings", "true")).redirectErrorStream(true);
            b.environment().put("HOME", home.getAbsolutePath());
            org.junit.Assert.assertEquals(0, b.start().waitFor());
        }
        String after = new String(java.nio.file.Files.readAllBytes(props.toPath()), "UTF-8");
        org.junit.Assert.assertTrue(after, after.contains("allow-external-apps=true") && !after.contains("allow-external-apps = false"));
        org.junit.Assert.assertEquals("one line, however often it runs", 1, after.split("allow-external-apps", -1).length - 1);
        org.junit.Assert.assertTrue("the owner's other settings stay", after.contains("extra-keys = []"));
        java.io.File fresh = java.nio.file.Files.createTempDirectory("bond2").toFile();
        ProcessBuilder b = new ProcessBuilder("/bin/sh", "-c", PageJob.BOND.replace("termux-reload-settings", "true"));
        b.environment().put("HOME", fresh.getAbsolutePath());
        org.junit.Assert.assertEquals(0, b.start().waitFor());
        org.junit.Assert.assertEquals("a fresh Termux gets the file", "allow-external-apps=true\n",
            new String(java.nio.file.Files.readAllBytes(new java.io.File(fresh, ".termux/termux.properties").toPath()), "UTF-8"));
    }
}
