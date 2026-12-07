package meridian.fixer.struct;

import static org.junit.Assert.assertEquals;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.Test;
import meridian.fixer.sbfl.Sbfl;
import meridian.kernel.json.Json;

/**
 * Differential test: Parallel's meridian-struct.js, run in node, ranked 452 cards (built from the knowledge pack's code,
 * with renamed variants so shapes and templates repeat) for 257 questions, compared pairs, mined templates and gave Ochiai
 * values. This station must give exactly the same (golden-struct.json; cases.json is the input).
 */
public class StructSameAsOldTest {
    @SuppressWarnings("unchecked")
    static Object res(String name) throws Exception { return Json.parse(new String(StructSameAsOldTest.class.getResourceAsStream("/" + name).readAllBytes(), StandardCharsets.UTF_8)); }

    @SuppressWarnings("unchecked")
    @Test public void sameAnswers() throws Exception {
        Map<String, Object> in = (Map<String, Object>) res("cases.json"), g = (Map<String, Object>) res("golden-struct.json");
        List<Map<String, Object>> cards = new ArrayList<>();
        for (Object c : (List<Object>) in.get("cards")) cards.add((Map<String, Object>) c);
        List<Map<String, Object>> proven = new ArrayList<>();
        for (Map<String, Object> c : cards) if (Boolean.TRUE.equals(c.get("proven"))) proven.add(c);
        List<Object> qs = (List<Object>) in.get("queries"), ab = (List<Object>) g.get("abstract"), rank = (List<Object>) g.get("rank"), top = (List<Object>) g.get("top"), sim = (List<Object>) g.get("sim");
        for (int i = 0; i < qs.size(); i++) {
            String q = (String) qs.get(i), at = "question " + i + ": " + q;
            assertEquals(at + " abstract", ab.get(i), Struct.abstractText(q));
            List<Object> want = (List<Object>) rank.get(i);
            List<Struct.Ranked> got = Struct.rankCards(q, cards);
            assertEquals(at + " count", want.size(), got.size());
            for (int j = 0; j < want.size(); j++) {
                List<Object> w = (List<Object>) want.get(j); Struct.Ranked r = got.get(j);
                assertEquals(at + " #" + j, w.get(0), r.card.get("id"));
                assertEquals(at + " #" + j + " score", (Double) w.get(1), r.m.score, 0);
                assertEquals(at + " #" + j + " shape", (Double) w.get(2), r.m.shape, 0);
                assertEquals(at + " #" + j + " tfidf", (Double) w.get(3), r.m.tfidf, 0);
                assertEquals(at + " #" + j + " bm25", (Double) w.get(4), r.m.bm25, 0);
            }
            List<Object> ids = new ArrayList<>(); for (Struct.Ranked r : Struct.topSimilar(q, proven, 2)) ids.add(r.card.get("id"));
            assertEquals(at + " top", top.get(i), ids);
        }
        for (int i = 0, k = 0; i + 1 < qs.size(); i += 2, k++) assertEquals("pair " + k, (Double) sim.get(k), Struct.similarity((String) qs.get(i), (String) qs.get(i + 1)), 0);
        for (int i = 0; i < 120; i++) { Object w = cards.get(i).get("wrong"); assertEquals("card " + i, ab.get(qs.size() + i), Struct.abstractText(w == null ? "" : (String) w)); }
        List<Object> t = (List<Object>) g.get("templates"); List<Struct.Template> mt = Struct.mineTemplates(cards);
        assertEquals(t.size(), mt.size());
        for (int i = 0; i < t.size(); i++) {
            List<Object> w = (List<Object>) t.get(i);
            assertEquals(w.get(0), mt.get(i).id); assertEquals(w.get(1), mt.get(i).template); assertEquals(w.get(2), mt.get(i).covered); assertEquals((Double) w.get(3), mt.get(i).confidence, 0);
        }
        List<Object> o = (List<Object>) g.get("ochiai"); int n = 0;
        for (int f = 0; f < 6; f++) for (int p = 0; p < 6; p++) for (int tf : new int[] { 0, 3, 7 }) assertEquals("ochiai " + f + " " + p + " " + tf, (Double) o.get(n++), Sbfl.ochiai(f, p, tf), 0);
    }
}
