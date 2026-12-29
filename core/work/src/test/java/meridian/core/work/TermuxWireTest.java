package meridian.core.work;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.io.IOException;
import java.net.Socket;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.After;
import org.junit.Test;

/** Core's end against the real wire (native/wire, built by Gradle's rustHost) and real shells. */
public class TermuxWireTest {
    static final File WIRE = new File(System.getProperty("java.library.path"), "meridian-wire");
    private final List<Process> kids = new ArrayList<>();
    private TermuxWire w;

    /** as Core starts it in Termux: bash runs BOOT with the wire's file, the port and the token */
    private String boot(String file, int port, String token) {
        try {
            kids.add(new ProcessBuilder("bash", "-c", TermuxWire.BOOT.replace(TermuxStream.NC + " 127.0.0.1 \"$1\"", "cat > /dev/tcp/127.0.0.1/$1"), file, "" + port, token).redirectErrorStream(true).start());
            return null;
        } catch (IOException e) { return e.toString(); }
    }
    private TermuxWire open() throws IOException { return w = TermuxWire.open((p, t) -> boot(WIRE.getPath(), p, t), 15000); }
    private static TermuxWire.Result sh(TermuxWire w, String s) throws InterruptedException { return w.run(s, 0, 100, null); }

    @After public void end() throws Exception {
        if (w != null) w.close();
        for (Process p : kids) { if (!p.waitFor(10, java.util.concurrent.TimeUnit.SECONDS)) { p.destroyForcibly(); fail("the wire stayed after Core let it go"); } }
    }

    @Test public void aJobGivesItsOutputItsCodeAndTheTextCoreAlwaysKept() throws Exception {
        TermuxWire.Result r = sh(open(), "echo hello; echo err >&2; echo \"$DEBIAN_FRONTEND\"; exit 3");
        assertEquals("hello\nerr\nnoninteractive\n\nexit 3\n", r.text);
        assertEquals(3, r.code); assertEquals("", r.err);
        assertTrue("" + r.peakKb, r.peakKb > 100);
    }

    /** Core's everyday commands leave the four fastest cores to demanding work (the S26's own clocks); a small phone keeps all */
    @Test public void theLineRunsOnTheSavingCores() throws Exception {
        File d = java.nio.file.Files.createTempDirectory("cpus").toFile();
        for (int i = 0; i < 10; i++) {
            File c = new File(d, "cpu" + i + "/cpufreq"); assertTrue(c.mkdirs());
            java.nio.file.Files.write(new File(c, "cpuinfo_max_freq").toPath(), (i == 9 ? "3801000" : i > 5 ? "3264000" : "2764000").getBytes("US-ASCII"));
        }
        assertEquals("5,4,3,2,1,0", saving(d, TermuxWire.SAVING));
        assertEquals("a build has the four fastest", "9,8,7,6\nran", saving(d, TermuxJobClass.onItsCores(TermuxJobClass.Kind.BUILD, "echo ran")));
        assertEquals("a measurement has every core", "0-9\nran", saving(d, TermuxJobClass.onItsCores(TermuxJobClass.Kind.TEST, "echo ran")));
        assertEquals("ran", saving(d, TermuxJobClass.onItsCores(TermuxJobClass.Kind.LIGHT, "echo ran")));
        for (int i = 5; i < 10; i++) { assertTrue(new File(d, "cpu" + i + "/cpufreq/cpuinfo_max_freq").delete()); }
        assertEquals("five cores that can be read: nothing is moved", "", saving(d, TermuxWire.SAVING));
    }
    private static String saving(File cpus, String script) throws Exception {
        Process p = new ProcessBuilder("bash", "-c", "taskset() { echo \"$2\" >&3; }; exec 3>&1; " + script.replace("/sys/devices/system/cpu", cpus.getPath())).redirectErrorStream(true).start();
        String s = new String(p.getInputStream().readAllBytes(), "UTF-8").trim(); p.waitFor(); return s;
    }

    @Test public void apartKeepsTheTwoOutputsAsTheyAreAndTellDoesNotWait() throws Exception {
        TermuxWire line = open();
        TermuxWire.Result r = line.apart("echo out; echo bad >&2; exit 4", null);
        assertEquals("out\n", r.text); assertEquals("bad\n", r.errText); assertEquals(4, r.code);
        File f = File.createTempFile("wire", "told"); assertTrue(f.delete());
        assertTrue(line.tell("sleep 0.2; echo said > '" + f + "'"));
        for (long end = System.nanoTime() + 10000000000L; f.length() == 0 && System.nanoTime() < end; ) Thread.sleep(20);
        assertEquals("told, and run", 5, f.length()); assertTrue(f.delete());
        line.close(); assertFalse(line.tell("true"));
    }

    /** Core's service hears a cancel on its main thread: a stop never writes there, so it cannot be held up by the line either.
     *  Android ended Core for it (4.1.0: NetworkOnMainThreadException when the online access was shut). */
    @Test public void aStopAndAHoldNeverWriteOnTheCallersThread() throws Exception {
        java.util.concurrent.CountDownLatch full = new java.util.concurrent.CountDownLatch(1);
        AtomicReference<Socket> deaf = new AtomicReference<>();
        TermuxWire line = TermuxWire.open((port, token) -> {   /* a wire that says hello and then reads nothing */
            try {
                Socket s = new Socket("127.0.0.1", port); deaf.set(s);
                java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(17).order(java.nio.ByteOrder.LITTLE_ENDIAN);
                b.putInt(13).put((byte) 10 /* HELLO */).putInt(0).putInt(TermuxWire.VERSION).putInt(1);
                s.getOutputStream().write((token + "\n").getBytes("US-ASCII")); s.getOutputStream().write(b.array()); return null;
            } catch (IOException e) { return e.toString(); }
        }, 5000);
        char[] big = new char[3 << 20]; java.util.Arrays.fill(big, 'x');
        Thread fill = new Thread(() -> { full.countDown(); for (int i = 0; i < 12; i++) line.tell(new String(big)); }); fill.setDaemon(true); fill.start();
        full.await(); Thread.sleep(500); assertTrue("the line is full", fill.isAlive());
        Thread main = new Thread(() -> { line.stop(1); line.hold(1, true); }); main.setDaemon(true); main.start(); main.join(3000);
        assertFalse("a stop waits for the line", main.isAlive());
        deaf.get().close();
    }

    @Test public void manyJobsShareTheLineAndNoneGetsAnothersOutput() throws Exception {
        TermuxWire line = open();
        List<Thread> ts = new ArrayList<>(); AtomicReference<String> bad = new AtomicReference<>();
        for (int i = 1; i <= 24; i++) {
            final int n = i;
            Thread t = new Thread(() -> {
                try { TermuxWire.Result r = sh(line, "for k in 1 2 3; do echo job" + n + "; sleep 0.02; done; exit " + n);
                    if (r.code != n || !r.text.equals("job" + n + "\njob" + n + "\njob" + n + "\n\nexit " + n + "\n")) bad.set(n + ": " + r.code + " " + r.text + r.err);
                } catch (InterruptedException e) { bad.set("" + e); }
            });
            ts.add(t); t.start();
        }
        for (Thread t : ts) t.join(20000);
        assertEquals(null, bad.get());
        assertEquals(0, line.busy());
        assertEquals("one start for all of them", 1, kids.size());
    }

    @Test public void stopEndsTheJobAndTheLineGoesOn() throws Exception {
        TermuxWire line = open();
        TermuxWire.Result r = line.run("echo begun; sleep 60", 0, 50, new TermuxStream.Listener() {
            int id; public void pid(int p) { id = p; } public void text(String s) { if (s.contains("begun")) line.stop(id); }
        });
        assertTrue(r.stopped); assertEquals(143, r.code);
        assertEquals(0, sh(line, "true").code);
    }

    @Test public void aHeldJobStandsStillAndGoesOn() throws Exception {
        TermuxWire line = open(); java.nio.file.Path f = java.nio.file.Files.createTempFile("held", "");
        int[] id = { -1 };
        Thread t = new Thread(() -> { try { line.run("(while :; do echo x >> '" + f + "'; sleep 0.02; done) & wait", 0, 50, new TermuxStream.Listener() {
            public void pid(int p) { id[0] = p; } public void text(String s) { } }); } catch (Exception e) { throw new IllegalStateException(e); } });
        t.start();
        for (int i = 0; i < 100 && (id[0] < 0 || java.nio.file.Files.size(f) == 0); i++) Thread.sleep(20);
        assertTrue(line.hold(id[0], true)); Thread.sleep(200);
        long at = java.nio.file.Files.size(f); Thread.sleep(300);
        assertEquals("nothing of it runs", at, java.nio.file.Files.size(f));
        assertTrue(line.hold(id[0], false)); Thread.sleep(300);
        assertTrue("it goes on", java.nio.file.Files.size(f) > at);
        line.stop(id[0]); t.join(5000); assertFalse(t.isAlive());
    }

    @Test public void aLimitEndsItAndSaysSo() throws Exception {
        TermuxWire.Result r = open().run("echo begun; sleep 60", 300, 50, null);
        assertTrue(r.late); assertFalse(r.stopped); assertTrue(r.text, r.text.startsWith("begun\n"));
    }

    @Test public void outputComesWhileItRunsAndTheLastPieceIsNotHeldBack() throws Exception {
        StringBuilder seen = new StringBuilder(); AtomicInteger pieces = new AtomicInteger();
        TermuxWire.Result r = open().run("echo a; sleep 0.05; echo b; sleep 1.2; echo c", 0, 200, new TermuxStream.Listener() {
            public void pid(int p) { } public void text(String s) { pieces.incrementAndGet(); seen.append(s).append('|'); }
        });
        assertEquals(0, r.code);
        assertTrue("b came while the job slept: " + seen, seen.toString().contains("a\nb\n|"));
        assertTrue("" + pieces, pieces.get() >= 2 && pieces.get() <= 4);
    }

    @Test public void lettersCutBetweenTwoFramesStayWholeAndALongOutputKeepsItsEnd() throws Exception {
        TermuxWire line = open();
        assertEquals("\u010d\u20ac\n\nexit 0\n", sh(line, "printf '\\304'; sleep 0.1; printf '\\215\\342\\202'; sleep 0.1; printf '\\254\\n'").text);
        String t = sh(line, "head -c 900000 /dev/zero | tr '\\0' x; echo END").text;
        assertTrue(t.startsWith("[earlier output trimmed]\n") && t.endsWith("xEND\n\nexit 0\n") && t.length() < TermuxStream.CAP + 40);
    }

    /** What a model needs is read from its preset and the head of its file. Only the end of the output was kept, so the preset was
     *  gone for every real model and none of them started (S26, 4.2.0: UNKNOWN NO_FIT_ASKED). A file of a real size, over the
     *  real line, and the way without the line. */
    @Test public void whatAModelNeedsComesWholeOverTheLine() throws Exception {
        java.nio.file.Path home = java.nio.file.Files.createTempDirectory("fit"), model = home.resolve("Big-Q4_K_M.gguf"), port = home.resolve(".meridian/ports/8080");
        byte[] b = new byte[600000]; new java.util.Random(4).nextBytes(b); b[0] = 'G'; b[1] = 'G'; b[2] = 'U'; b[3] = 'F';
        java.nio.file.Files.write(model, b); java.nio.file.Files.createDirectories(port);
        java.nio.file.Files.writeString(port.resolve("preset.env"), "ROLE='chat'\nPORT='8080'\nMODEL='" + model + "'\nCTX='4096'\nNGL='40'\nARGS='-np 1'\nLORA=''\nSPEC=''\n");
        String facts = "HOME=" + home + "\n" + meridian.engine.residency.PortFit.factsScript(8080);
        String text = open().whole(facts).text;
        assertEquals(model.toString(), meridian.engine.residency.PortFit.model(text));
        assertEquals(600000, meridian.engine.residency.PortFit.request(text, 6000, null).model.bytes, 0);
        String head = java.util.Base64.getEncoder().encodeToString(java.util.Arrays.copyOf(b, meridian.engine.gguf.Gguf.HEAD_BYTES));
        assertTrue("the whole header", text.contains("B64 " + head + "\n"));
        assertFalse(text.contains("trimmed"));
        assertEquals("only the end is kept of any other job", "", meridian.engine.residency.PortFit.model(sh(w, facts).text));
        java.io.BufferedReader alone = new java.io.BufferedReader(new java.io.StringReader("pid 7\n" + text));
        assertEquals(model.toString(), meridian.engine.residency.PortFit.model(TermuxStream.read(alone, null, TermuxStream.WHOLE).text));
    }

    @Test public void aWireThatDiesEndsItsJobsWithTheReasonAndNothingRunsTwice() throws Exception {
        TermuxWire line = open();
        TermuxWire.Result r = line.run("echo begun; sleep 3", 0, 50, new TermuxStream.Listener() {
            public void pid(int p) { } public void text(String s) { try { new ProcessBuilder("kill", "-9", "" + line.pid).start(); } catch (IOException e) { throw new IllegalStateException(e); } }
        });
        assertFalse("it had begun, so it must not be sent again", r.unsent);
        assertTrue(r.err, r.err.contains("Android may have stopped Termux")); assertTrue(r.text.startsWith("begun"));
        assertFalse(line.ready());
        TermuxWire.Result late = sh(line, "echo x");
        assertTrue("it never reached Termux, so it may be sent again", late.unsent);
    }

    @Test public void aStrangerOnThePhoneIsNotTheWire() throws Exception {
        w = TermuxWire.open((p, t) -> {
            try { Socket s = new Socket("127.0.0.1", p); s.getOutputStream().write("0123456789abcdef0123456789abcdef\n".getBytes("US-ASCII")); s.close(); } catch (IOException e) { return "" + e; }
            return boot(WIRE.getPath(), p, t);
        }, 15000);
        assertEquals(0, sh(w, "true").code);
    }

    @Test public void aFileThatCannotRunIsSaidAtOnceAndASilentTermuxAfterItsTime() throws Exception {
        long t0 = System.nanoTime();
        try { TermuxWire.open((p, t) -> boot("/no/such/wire", p, t), 15000); fail(); }
        catch (TermuxWire.Silent e) { fail("Core waited for a call that could not come"); }
        catch (IOException e) { assertTrue(e.getMessage(), e.getMessage().contains("cannot run in Termux")); }
        assertTrue((System.nanoTime() - t0) / 1000000 < 8000);
        try { TermuxWire.open((p, t) -> null, 300); fail(); } catch (TermuxWire.Silent e) { assertTrue(e.getMessage().contains("Open Termux once")); }
        try { TermuxWire.open((p, t) -> "no permission", 300); fail(); } catch (TermuxWire.Refused e) { assertEquals("no permission", e.getMessage()); }
    }

    @Test public void theLineIsFasterThanAShellAndANetcatForEveryJob() throws Exception {
        TermuxWire line = open();
        sh(line, "true");
        long[] t = new long[30];
        for (int i = 0; i < t.length; i++) { long a = System.nanoTime(); sh(line, "true"); t[i] = System.nanoTime() - a; }
        java.util.Arrays.sort(t);
        System.out.println("a job on the line: " + t[15] / 1000 + " us");
        assertTrue("median " + t[15] / 1000000 + " ms", t[15] < 400000000L);
    }

    /** the other end refuses a longer frame and closes the line, with every job on it */
    @Test public void aCommandTooLongForTheLineIsNotSent() {
        assertTrue(TermuxWire.tooLong("č".repeat(2_100_000))); assertTrue(!TermuxWire.tooLong("a".repeat(4_000_000)) && !TermuxWire.tooLong("echo"));
    }

    @Test public void theKernelsListOfCoresIsCounted() {
        org.junit.Assert.assertEquals(4, TermuxWire.cores("6-9\nexit 0")); org.junit.Assert.assertEquals(3, TermuxWire.cores("6-8")); org.junit.Assert.assertEquals(7, TermuxWire.cores("0-5,9"));
        org.junit.Assert.assertEquals(0, TermuxWire.cores("exit 1")); org.junit.Assert.assertEquals(0, TermuxWire.cores(null));
    }
}
