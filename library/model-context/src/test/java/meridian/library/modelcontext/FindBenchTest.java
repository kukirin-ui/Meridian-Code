package meridian.library.modelcontext;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.BeforeClass;
import org.junit.Test;
import meridian.library.index.Index;
import meridian.library.pack.Pack;
import meridian.library.search.Search;

/** The question set (FindTune): the words alone may not get worse than measured on 2026-12-21, and the tuner chooses rightly. */
public class FindBenchTest {
    static Search search; static ModelContext mc; static Map<String, FindTune.Case> byQ = new HashMap<>();
    @BeforeClass public static void load() throws Exception {
        Pack p = Pack.builtIn(); search = new Search(new Index(p.cards)); mc = new ModelContext(p, search);
        for (FindTune.Case c : FindTune.questions()) byQ.put(c.q, c);
    }

    @Test public void theWordsAloneKeepWhatTheyFind() {
        FindTune.Result r = FindTune.run(mc, search, null, "");
        /* 2026-12-28: 288 cards from Meridian's own history came in. One question (npm keeps an old cached package) now gets the
           neighbouring npm card, in both languages; the exam questions, never tuned on, stayed at 11 and 11. Then 395 cards of
           the usual mistakes in ten languages: one more tune question (PowerShell scripts blocked) gets no card */
        String[][] floor = { { "tune en", "21" }, { "tune hr", "26" }, { "exam en", "11" }, { "exam hr", "11" } };
        for (String[] f : floor) assertTrue(f[0] + " was " + f[1] + "\n" + r.report, r.right(f[0]) >= Integer.parseInt(f[1]));
        assertTrue("a card where none fits\n" + r.report, r.words.get("tune none").wrong + r.words.get("exam none").wrong <= 1);
        assertEquals("nothing is tuned without the servers", FindTune.Bars.DEFAULT, r.bars);
    }

    /** a stand-in reranker: the right card gets "right", every other card "other" */
    static FindTune.Meaning reads(double right, double other) {
        return (q, also) -> {
            FindTune.Case c = byQ.get(q); List<Search.Hit> l = new ArrayList<>();
            if (!c.kind.equals("none")) l.add(FindTune.hit(search, c.card, 0.5, right));
            l.add(FindTune.hit(search, "qa-1.4-1013", 0.6, other));
            return l;
        };
    }

    @Test public void aRerankerSurerThanItsDefaultBarIsLeftAlone() {
        FindTune.Result r = FindTune.run(mc, search, reads(0.9, 0.1), "m");
        assertEquals(r.report, 0.5, r.bars.yes, 0); assertEquals("m", r.bars.of);
        assertEquals(r.report, r.examAsked, r.examRight); assertEquals(66, r.examAsked);
    }
    @Test public void aRerankerWithLowScoresGetsALowerBar() {
        FindTune.Result r = FindTune.run(mc, search, reads(0.35, 0.02), "m");
        assertTrue(r.report, r.bars.yes < 0.35 && r.bars.yes > 0.02 && r.examRight == r.examAsked);
    }
    @Test public void aRerankerSureOfEverythingGetsAHigherBar() {
        FindTune.Result r = FindTune.run(mc, search, reads(0.97, 0.85), "m");
        assertTrue(r.report, r.bars.yes > 0.85); assertTrue(r.report, r.falseCards <= 1);
    }
    @Test public void withoutAnAnswerNothingIsTuned() {
        FindTune.Result r = FindTune.run(mc, search, (q, also) -> { throw new java.io.IOException("connection refused"); }, "m");
        assertEquals(FindTune.Bars.DEFAULT, r.bars); assertTrue(r.report, r.report.contains("nothing was tuned"));
    }
}
