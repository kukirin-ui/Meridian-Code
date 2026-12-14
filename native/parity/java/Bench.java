import java.util.*;
import meridian.kernel.text.Text;
import meridian.library.cardsearch.CardSearch;
import meridian.voice.aurora.Dsp;
import meridian.voice.aurora.Learning;
import meridian.voice.aurora.SpeechGate;

/** The Java side of native/meridian_jni/examples/bench.rs: the same workloads, built from VectorGen's seeded inputs. */
public final class Bench {
    @SuppressWarnings("unchecked")
    public static void main(String[] a) {
        VectorGen.learning();
        List<Object> sum = VectorGen.summarise(), text = VectorGen.text(), score = VectorGen.score();
        List<String> strings = new ArrayList<>(); for (Object o : text) strings.add((String) ((Map<String, Object>) o).get("s"));
        List<Object[]> turns = new ArrayList<>();
        for (Object o : sum) { Map<String, Object> c = (Map<String, Object>) o; List<Dsp.Frame> fr = new ArrayList<>();
            for (Object f : (List<Object>) c.get("frames")) { Map<String, Object> x = (Map<String, Object>) f;
                fr.add(new Dsp.Frame((Long) x.get("atMs"), (Float) x.get("rms"), 0f, (Float) x.get("clipped"), 0f, (Float) x.get("pitchHz"), (Float) x.get("pitchConf"), (Float) x.get("centroidHz"), null)); }
            turns.add(new Object[] { new SpeechGate.Turn((Long) c.get("startMs"), fr, (List<Integer>) c.get("pausesMs"), (Long) c.get("endMs")), c.get("floor"), c.get("echo"), c.get("routeChanged") }); }
        for (int round = 0; round < 3; round++) {   /* the first rounds warm the JIT up; the last is reported */
            long t0 = System.nanoTime(); long n = 0;
            for (int r = 0; r < 100; r++) for (Object o : score) { Map<String, Object> c = (Map<String, Object>) o;
                n += (long) CardSearch.score((List<String>) c.get("terms"), (String) c.get("sig"), (String) c.get("etext"), (String) c.get("file"), (String) c.get("code"), (Double) c.get("count")); }
            long t1 = System.nanoTime();
            for (int r = 0; r < 100; r++) for (String s : strings) { n += Text.tokens(s).size() + CardSearch.terms(s).size(); }
            long t2 = System.nanoTime();
            for (int r = 0; r < 50; r++) for (Object[] t : turns) n += Learning.summarise((SpeechGate.Turn) t[0], (Float) t[1], (Boolean) t[2], (Boolean) t[3]).ms;
            long t3 = System.nanoTime();
            if (round == 2) System.out.printf(Locale.ROOT, "java cardScore %.1f ms (300000 calls), tokens+terms %.1f ms (300000 strings), summarise %.1f ms (20000 turns) [%d]%n", (t1 - t0) / 1e6, (t2 - t1) / 1e6, (t3 - t2) / 1e6, n);
        }
    }
}
