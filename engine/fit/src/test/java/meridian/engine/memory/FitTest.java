package meridian.engine.memory;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.io.File;
import java.io.InputStream;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import meridian.kernel.json.Json;
import java.nio.charset.StandardCharsets;
import java.util.Random;
import java.util.concurrent.TimeUnit;
import meridian.engine.gguf.Gguf;
import org.junit.Test;

/** The one Fit: its answers, and that the phone's decide.sh decides as Fit.status does. */
public final class FitTest {
    static Fit.Request q(Memory.Model m, double gpu, boolean cpuMoe, long avail) {
        Fit.Request q = new Fit.Request(); q.model = m; q.run = new Memory.Run(); q.run.ctx = 8192; q.run.spec = "off";
        q.gpuShare = gpu; q.cpuMoe = cpuMoe; q.availMb = avail; return q;
    }
    static Memory.Model dense(double bytes) {
        Gguf.Meta g = new Gguf.Meta(); g.layers = 36; g.nEmb = 2560; g.nHead = 32; g.nKv = 8; g.kDim = 128; g.vDim = 128; g.ffn = 9728;
        Memory.Model m = new Memory.Model(); m.bytes = bytes; m.meta = g; m.params = 4; return m;
    }

    @Test public void theMoeThatTheOldWakeRefusedFits() {
        // 2026-12-07: 8080's 18.6 GB MoE, 6,087 MB free; the old rule wanted 1.2 x the file + 400 = 22,700 MB
        Fit.Result r = Fit.evaluate(q(MemoryTest.qwen30(), 1, true, 6087));
        assertEquals(r.json(), Fit.Status.FIT, r.status); assertTrue(r.canStart);
        assertTrue(r.json(), r.needMb < 3700 && r.weightsMapped > 15e9);
        assertEquals(r.kv + r.work + r.weightsInRam, r.need, 1);
    }

    @Test public void lockedOrUnmappedTheWholeFileCounts() {
        Fit.Request a = q(MemoryTest.qwen30(), 1, true, 6087); a.run.mlockOn = true;
        Fit.Result r = Fit.evaluate(a);
        assertEquals(Fit.Status.NO_FIT, r.status); assertFalse(r.canStart); assertEquals(0, r.weightsMapped, 0);
        assertEquals(18.6e9, r.weightsInRam, 1);
    }

    @Test public void aDenseModelOnTheGpuCountsItsWeights() {
        Fit.Result r = Fit.evaluate(q(dense(2.5e9), 1, false, 6000));
        assertEquals(2.5e9, r.weightsInRam, 1); assertEquals(Fit.Status.FIT, r.status);
        assertEquals(0, Fit.evaluate(q(dense(2.5e9), 0, false, 6000)).weightsInRam, 0);      // on the CPU it is mapped
    }

    @Test public void tightStartsOnlyWhenTheOwnerAllowsIt() {
        Fit.Request a = q(dense(2.5e9), 1, false, 0); long need = Fit.evaluate(a).needMb;
        a.availMb = need + 100;
        Fit.Result r = Fit.evaluate(a); assertEquals(Fit.Status.TIGHT, r.status); assertFalse(r.canStart);
        a.policy.allowTight = true; assertTrue(Fit.evaluate(a).canStart);
        a.availMb = need - 1; a.policy.allowTight = true; r = Fit.evaluate(a); assertEquals(Fit.Status.NO_FIT, r.status); assertFalse(r.canStart);
    }

    @Test public void theOwnersCapIsTheBudgetWhenLower() {
        Fit.Request a = q(dense(2.5e9), 1, false, 11000); a.policy.capMb = 3000;
        Fit.Result r = Fit.evaluate(a); assertEquals(3000, r.budgetMb); assertNotEquals(Fit.Status.FIT, r.status);
        a.policy.capMb = 20000; assertEquals(11000, Fit.evaluate(a).budgetMb);
    }

    @Test public void whatIsNotKnownIsSaidNeverGuessed() {
        Fit.Request a = q(dense(2.5e9), 1, false, -1); Fit.Result r = Fit.evaluate(a);
        assertEquals(Fit.Status.UNKNOWN, r.status); assertEquals("NO_MEMORY_READING", r.reason); assertTrue(r.needMb > 0); assertFalse(r.canStart);
        Memory.Model m = dense(2.5e9); m.meta = null;
        assertEquals("NO_HEADER", Fit.evaluate(q(m, 1, false, 9000)).reason);
        m = dense(0); m.params = 0;
        assertEquals("NO_SIZE", Fit.evaluate(q(m, 1, false, 9000)).reason);
        m = MemoryTest.qwen30(); m.meta.expFfn = 0;
        r = Fit.evaluate(q(m, 1, true, 9000));
        assertEquals("MOE_SHARED_UNKNOWN", r.reason); assertEquals(-1, r.needMb); assertFalse(r.canStart);
        assertTrue(r.json(), r.json().contains("\"weightsInRam\":null"));
        assertEquals("on the CPU the same model is known", Fit.Status.FIT, Fit.evaluate(q(m, 0, true, 9000)).status);
    }

    @Test public void theSameQuestionGivesTheSameAnswer() {
        assertEquals(Fit.evaluate(q(MemoryTest.qwen30(), 1, true, 6087)).json(), Fit.evaluate(q(MemoryTest.qwen30(), 1, true, 6087)).json());
    }

    /** the wake decides on the phone with script/decide.sh: 4,000 random cases, the same answer as Fit.status */
    @Test public void thePhonesScriptDecidesAsFitStatus() throws Exception {
        assumeTrue(new File("/bin/sh").canExecute());
        Random rnd = new Random(20261208); StringBuilder in = new StringBuilder(), want = new StringBuilder();
        long[] edge = { -1, 0, 1, 1023, 1024, 3000, 6087, 11000 };
        for (int i = 0; i < 4000; i++) {
            long n = rnd.nextInt(4) == 0 ? edge[rnd.nextInt(edge.length)] : rnd.nextInt(14000) - 50, m = rnd.nextInt(3) == 0 ? edge[rnd.nextInt(edge.length)] : rnd.nextInt(2100) - 50;
            long c = rnd.nextInt(2) == 0 ? 0 : rnd.nextInt(12000), a = rnd.nextInt(4) == 0 ? edge[rnd.nextInt(edge.length)] : rnd.nextInt(12000) - 50;
            if (rnd.nextInt(3) == 0) a = n + m + rnd.nextInt(3) - 1;
            in.append(n).append(' ').append(m).append(' ').append(c).append(' ').append(a).append('\n');
            Fit.Status s = Fit.status(n, m, c, a); want.append(s == Fit.Status.NO_FIT ? "NOFIT" : s.name()).append('\n');
        }
        ProcessBuilder b = new ProcessBuilder("sh", "-c", "while read n m c a; do ( set -- $n $m $c $a; . ./script/decide.sh ); done").redirectErrorStream(true);
        Process p = b.start(); p.getOutputStream().write(in.toString().getBytes(StandardCharsets.US_ASCII)); p.getOutputStream().close();
        String got = new String(p.getInputStream().readAllBytes(), StandardCharsets.US_ASCII);
        assertTrue(p.waitFor(300, TimeUnit.SECONDS));
        String[] g = got.split("\n"), w = want.toString().split("\n"), l = in.toString().split("\n");
        assertEquals(w.length, g.length);
        for (int i = 0; i < w.length; i++) assertEquals(l[i], w[i], g[i]);
        assertEquals("UNKNOWN", run("x 1 0 5")); assertEquals("UNKNOWN", run(""));
    }
    static String run(String args) throws Exception {
        Process p = new ProcessBuilder("sh", "-c", "sh script/decide.sh " + args).start();
        String o = new String(p.getInputStream().readAllBytes(), StandardCharsets.US_ASCII).trim(); p.waitFor(); return o;
    }

    /**
     * The shared part of a MoE as Chat's MoE card counted it (moe.js info, cut unchanged and run in node: golden/moe-run.sh),
     * where the card had a real basis. Where it had none it guessed (no shape: a part of 0, the whole file shared; a size
     * below its experts: 1.08 x the experts; no size: 0.9); here those are not known, never guessed.
     */
    @SuppressWarnings("unchecked")
    @Test public void theExpertsPartIsTheMoeCardsWhereTheCardHadABasis() throws Exception {
        Map<String, Object> g;
        try (InputStream in = new GZIPInputStream(FitTest.class.getResourceAsStream("/golden-moe-fit.json.gz"))) { g = (Map<String, Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        int same = 0, guessed = 0, notMoe = 0;
        for (Object o : (List<Object>) g.get("cases")) {
            Map<String, Object> c = (Map<String, Object>) o, mm = (Map<String, Object>) c.get("m"), mt = (Map<String, Object>) mm.get("meta"), info = (Map<String, Object>) c.get("info");
            if (mt != null && mt.get("experts") instanceof String) continue;           // a text count: the card read it with Number(); not a header's
            Gguf.Meta meta = MemoryTest.meta(mt);
            double params = Gguf.paramsOf(mm.get("params"), meta, MemoryTest.d(mm.get("bytes")), (String) mm.get("name"), (String) mm.get("file"));
            double s = Memory.expertShare(meta, params);
            if (info == null) { assertTrue(Double.isNaN(s)); notMoe++; continue; }
            if (Double.isNaN(s)) { guessed++; continue; }
            assertEquals(c.toString(), (Double) info.get("share"), s, 0); same++;
        }
        assertTrue(same + " " + guessed + " " + notMoe, same > 500 && guessed > 500 && notMoe > 500);
    }

    /** the S26 on 27 December: 5,484 MB needed, 5,530 free, 12.8 GB of virtual RAM free: it ran. Refused until 4.2.3 */
    @Test public void theOtherAppsMoveIntoVirtualRam() {
        assertEquals(1024, Fit.margin(1024, -1)); assertEquals("a little virtual RAM is no room", 1024, Fit.margin(1024, 3000));
        assertEquals(256, Fit.margin(1024, 12837)); assertEquals("the owner's smaller margin stays", 100, Fit.margin(100, 12837));
        assertEquals(Fit.Status.TIGHT, Fit.status(5484, Fit.margin(1024, -1), 0, 5760)); assertEquals(Fit.Status.FIT, Fit.status(5484, Fit.margin(1024, 12837), 0, 5760));
        assertEquals("never the model itself", Fit.Status.NO_FIT, Fit.status(5484, Fit.margin(1024, 16000), 0, 5000));
        assertEquals(256, new Fit.Policy().virtual(12837).marginMb);
    }
}
