package meridian.voice.aurora;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import meridian.kernel.rust.RustCore;
import org.junit.Test;

/**
 * Auralis's pure logic (the old tests/auralis Kotlin checks that need no recordings or word list): numbers made sayable,
 * which sentences are said to Aurora, pitch on known tones, silence is no speech, the candidates for a name, learning's
 * gate and rollback. The recording and word-list checks stay a desk run (tests/auralis in the old repository's history).
 */
public class AuralisLogicTest {
    @Test public void numbersBecomeWords() {
        assertEquals("twenty five", AuralisText.number(25));
        assertEquals("one thousand two hundred fifty", AuralisText.number(1250));
        assertEquals("twenty twenty six", AuralisText.year(2026)); assertEquals("nineteen oh five", AuralisText.year(1905)); assertEquals("two thousand five", AuralisText.year(2005));
        assertEquals("twenty second", AuralisText.ordinal(22)); assertEquals("fortieth", AuralisText.ordinal(40)); assertEquals("third", AuralisText.ordinal(3));
        assertEquals("Parallel fixed twenty five of thirty at three forty , ninety two percent passed; v three point zero point zero zero on the four B model, two point five gigabytes, one thousand twenty four cases, twenty first try, port eight thousand eighty .",
            AuralisText.normalise("Parallel fixed 25 of 30 at 3:40, 92% passed; v3.0.00 on the 4B model, 2.5 GB, 1,024 cases, 21st try, port 8080."));
        assertEquals(Arrays.asList("q", "z", "x"), AuralisText.split("qzx", w -> false));
        assertEquals(Arrays.asList("termux", "app"), AuralisText.split("termuxapp", w -> w.equals("termux") || w.equals("app")));
        assertEquals("Null Cloud", AuralisText.sayable("NullCloud", w -> w.equals("null") || w.equals("cloud")));
        assertEquals("o o m", AuralisText.sayable("OOM", w -> false));
    }

    @Test public void whichSentencesAreForHer() {
        for (String t : new String[] { "AURORA OPENED GAMING", "AURORA WHAT TIME IS IT", "O K AURORA READ THE BRIEFS", "AURORA STAR", "AURORAS", "HE AURORA HOW HOT IS THE PHONE" })
            assertTrue(t, AuralisAddress.addressed(-1, 1000, 3000, -1, t, false));
        assertTrue(AuralisAddress.addressed(2000, 1000, 3000, -1, "OPEN GAMING AURORA", false));
        assertFalse(AuralisAddress.addressed(-1, 1000, 3000, -1, "OPEN GAMING AURORA", false));
        for (String t : new String[] { "THE AURORE OF THE ROOM WAS CALM", "WE FLEW TO EUROPE IN THE MORNING", "SHE WAS A ROWER ON THE RIVER", "I'LL CALL HER OR A FRIEND TO MORROW", "OUR AURAL EXAM IS ON MONDAY", "OPEN THE GAMING AP AND START THE LAST LEVEL" })
            assertFalse(t, AuralisAddress.addressed(-1, 1000, 3000, -1, t, false));
        assertFalse(AuralisAddress.addressed(168500, 165000, 171000, -1, "AND DORA WENT TO THESE STORE FOR BREAD AND MILK LAURA AND DORA WENT TO THE STORE FOR BREAD AND MILK", false));
        assertTrue(AuralisAddress.alone("HEY AURORA") && AuralisAddress.alone("AURORA") && !AuralisAddress.alone("AURORA OPEN GAMING"));
        assertTrue(AuralisAddress.addressed(-1, 10000, 12000, 6000, "OPEN GAMING", false));
        assertFalse(AuralisAddress.addressed(-1, 20000, 22000, 6000, "OPEN GAMING", false));
        assertTrue(AuralisAddress.addressed(-1, 1000, 3000, -1, "OPEN GAMING", true));
    }

    static List<SpeechGate.Turn> turns(float[] x, SpeechGate gate) {
        Dsp.Analyzer a = new Dsp.Analyzer(); List<SpeechGate.Turn> out = new ArrayList<>(); long t = 0;
        for (int i = 0; i + 320 <= x.length; i += 320, t += 20) { SpeechGate.Event e = gate.feed(a.analyze(Arrays.copyOfRange(x, i, i + 320), t)); if (e != null && e.kind == SpeechGate.Event.Kind.END) out.add(e.turn); }
        SpeechGate.Event e = gate.flush(t); if (e != null && e.kind == SpeechGate.Event.Kind.END) out.add(e.turn);
        return out;
    }

    @Test public void pitchOnKnownTonesAndSilenceIsNoSpeech() {
        for (int f : new int[] { 90, 120, 220 }) {
            float[] x = new float[16000]; for (int i = 0; i < x.length; i++) x[i] = (float) (0.3 * Math.sin(2 * Math.PI * f * i / 16000.0));
            Dsp.Analyzer a = new Dsp.Analyzer(); Dsp.Frame last = null;
            for (int i = 0; i + 320 <= 16000; i += 320) last = a.analyze(Arrays.copyOfRange(x, i, i + 320), i / 16L);
            assertNotNull(last.pitchHz); assertTrue(f + " Hz: " + last.pitchHz, Math.abs(last.pitchHz - f) / f < 0.02f);
        }
        assertTrue(turns(new float[16000 * 3], new SpeechGate()).isEmpty());
        assertEquals(0, new Dsp.Spectrum(512).analyze(new float[512], 0).mags[3], 0);
        float[] quiet = new float[320]; Arrays.fill(quiet, 0.001f);
        Dsp.InputGain g = new Dsp.InputGain(); for (int i = 0; i < 2000; i++) g.apply(quiet.clone());
        assertTrue(g.gain() > 5f && g.gain() <= 10f);
    }

    @Test public void candidatesAndTheirStress() {
        List<AuralisG2P.Way> w = AuralisG2P.ways("Alen");
        assertTrue(w.size() >= 3);
        assertEquals("hr", w.get(0).how);
        assertTrue(w.get(0).text().contains("ˈ"));
        List<List<String>> s = AuralisG2P.stresses(w.get(0).tokens);
        assertEquals(2, s.size());
        assertEquals("ˈ ɑ ː l ɛ n", AuralisLexicon.ipaTokens("/ˈɑːlɛn/", new java.util.HashSet<>(Arrays.asList("ˈ", "ɑ", "ː", "l", "ɛ", "n"))));
        assertEquals("d ə v ˈ I s ɪ z", AuralisLexicon.inflect("d ə v ˈ I s", "s")); assertEquals("s t ˈ ɑ p t", AuralisLexicon.inflect("s t ˈ ɑ p", "ed"));
        AuralisLexicon lex = new AuralisLexicon(new String[] { "box", "device", "make", "stop" });
        assertEquals("device", lex.base("devices").base); assertEquals("ed", lex.base("stopped").suffix); assertEquals("make", lex.base("making").base); assertEquals("box", lex.base("boxes").base);
    }
    static float[] tone() { float[] x = new float[16000]; for (int i = 4000; i < 12000; i++) x[i] = (float) (0.3 * Math.sin(2 * Math.PI * 150 * i / 16000.0)); return x; }

    @Test public void learningAppliesOnlyWhatYouApproveAndGoesBack() {
        try (RustCore.Learner L = new RustCore.Learner("{}", "")) {
            assertEquals("{\"session\":null}", L.call("finishSession", "{\"atMs\":1000}"));
            assertTrue(L.call("profile", "").contains("\"identity\":{}"));
            L.call("approve", "{\"key\":\"endSilenceMs\",\"value\":900,\"atMs\":2000}");
            assertTrue(L.call("status", "").endsWith("\"applied\":{\"endSilenceMs\":900}}"));
            assertEquals("{\"ok\":true}", L.call("rollback", "{\"to\":0,\"atMs\":3000}"));
            assertTrue(L.call("status", "").matches("\\{\"revision\":2,.*\"applied\":\\{\\}\\}"));
            L.call("reset", "{\"atMs\":4000}");
            assertTrue(L.call("ledger", "{\"last\":1}").contains("\"type\":\"RESET\""));
        }
        assertTrue(AuralisMatch.dtw(AuralisMatch.logmel(tone()), AuralisMatch.logmel(tone())) < 1e-3f);
    }

    @Test public void aTurnReachesTheLearningKernelAsTheSameFloats() {
        List<Dsp.Frame> fr = new java.util.ArrayList<>();
        for (int i = 0; i < 50; i++) fr.add(new Dsp.Frame(1000 + 20L * i, 0.05f + i * 1e-3f, 0.2f, i == 7 ? 0.01f : 0f, 0.1f, i % 3 == 0 ? null : 120f + i * 0.37f, 0.9f, 1500.25f, 0.3f));
        SpeechGate.Turn turn = new SpeechGate.Turn(1000, fr, Arrays.asList(240, 410), 2000);
        String sum = RustCore.call("summarise", TurnJson.summariseArgs(turn, 0.003f, false, false));
        assertTrue(sum, sum.startsWith("{\"atMs\":1000,\"ms\":1000,"));
        /* one clipped frame of 50: the float 1/50 and the centroid come back as the very same floats */
        assertTrue(sum, sum.contains("\"clipped\":" + (double) (1f / 50) + ",") && sum.contains("\"centroidHz\":1500.25,"));
        assertTrue(sum, sum.endsWith("\"pausesMs\":[240,410],\"decision\":\"REJECT\",\"reasons\":[\"CLIPPED\"]}"));
        assertTrue(TurnJson.summariseArgs(turn, Float.NaN, false, false).contains("\"floor\":null"));
    }
}
