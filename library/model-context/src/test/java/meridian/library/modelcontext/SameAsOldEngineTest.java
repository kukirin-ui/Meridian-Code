package meridian.library.modelcontext;

import static org.junit.Assert.assertEquals;
import static org.junit.Assume.assumeTrue;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.junit.BeforeClass;
import org.junit.Test;
import meridian.kernel.json.Json;
import meridian.library.index.Index;
import meridian.library.pack.Pack;
import meridian.library.search.Search;

/**
 * The search's recorded answers: 1347 questions (card titles, problems, verified questions, symptoms, Croatian, multi-part,
 * ids, greetings, edge cases) over the real 4541-card pack, in golden-meridian-knowledge.jsonl: the cards, their order and
 * scores (to 1e-9), the helper, the task decision and the model text (SHA-256) for five model sizes. The first record was the
 * old page engine's. A difference is a bug here, or an improvement: that one has to be argued with FindBenchTest's numbers,
 * then the record is made again:
 *   MERIDIAN_GOLDEN=write gradle :library:model-context:test
 * 2026-12-21: Croatian through 771 word starts (was 116), and a card without the question's rarest word counts half (it was
 * dropped). Of the questions here that are one card's own title, problem or verified question, 1191 of 1300 had that card first
 * before and 1190 have it now; what it gained is on questions in a person's own words (FindBenchTest).
 * 2026-12-28: the record was made again after 288 cards from Meridian's own history (cat "history") and 395 of the usual mistakes in ten
 * languages, each with a wrong and a right program (cat "pattern"), came into the pack.
 */
public class SameAsOldEngineTest {
    static Search search; static ModelContext mc;

    @BeforeClass public static void load() throws Exception {
        Pack p = Pack.builtIn();
        search = new Search(new Index(p.cards));
        mc = new ModelContext(p, search);
    }

    static final Path RECORD = Path.of("src/test/resources/golden-meridian-knowledge.jsonl");
    static List<Object> scored(List<Search.Hit> hs) { List<Object> o = new ArrayList<>(); for (Search.Hit h : hs) o.add(List.of(h.id(), h.score, h.rank)); return o; }

    /** the record made again, from the questions already in it (only when asked for) */
    @SuppressWarnings("unchecked")
    @Test public void writeTheRecord() throws Exception {
        assumeTrue("write".equals(System.getenv("MERIDIAN_GOLDEN")));
        StringBuilder out = new StringBuilder();
        for (String line : Files.readAllLines(RECORD)) {
            if (line.isEmpty()) continue;
            String q = (String) ((Map<String, Object>) Json.parse(line)).get("q");
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("q", q);
            g.put("search", scored(search.search(q, new Search.Options())));
            g.put("fix", scored(search.search(q, new Search.Options().kinds("fix").k(10).minScore(14).minCover(0.55).app("chat"))));
            g.put("gaming", ids(search.search(q, new Search.Options().app("gaming").helper("localai"))));
            g.put("route", search.route(q, "parallel")); g.put("task", mc.isTask(q));
            List<Object> model = new ArrayList<>();
            for (double b : new double[] { 0, 1.5, 3, 7, 14 }) {
                ModelContext.Options o = new ModelContext.Options(); o.app = "chat";
                ModelContext.Context c = mc.forModel(q, b, o);
                model.add(List.of(String.join(",", c.used), c.helper, sha(c.text)));
            }
            g.put("model", model);
            ModelContext.Options o = new ModelContext.Options(); o.app = "parallel"; o.brief = false; o.chars = 1200;
            ModelContext.Context c = mc.forModel(q, 3, o);
            g.put("brief", List.of(String.join(",", c.used), sha(c.text)));
            out.append(Json.json(g)).append("\n");
        }
        Files.writeString(RECORD, out.toString());
    }

    @SuppressWarnings("unchecked")
    @Test public void everyAnswerIsTheSame() throws Exception {
        InputStream in = SameAsOldEngineTest.class.getResourceAsStream("/golden-meridian-knowledge.jsonl");
        String[] lines = new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\n");
        int n = 0;
        for (String line : lines) {
            if (line.isEmpty()) continue;
            Map<String, Object> g = (Map<String, Object>) Json.parse(line);
            String q = (String) g.get("q");
            String at = "question " + (++n) + ": " + q;
            same(at + " / search", (List<Object>) g.get("search"), search.search(q, new Search.Options()));
            same(at + " / fix", (List<Object>) g.get("fix"), search.search(q, new Search.Options().kinds("fix").k(10).minScore(14).minCover(0.55).app("chat")));
            assertEquals(at + " / gaming", String.valueOf(g.get("gaming")), String.valueOf(ids(search.search(q, new Search.Options().app("gaming").helper("localai")))));
            assertEquals(at + " / route", g.get("route"), search.route(q, "parallel"));
            assertEquals(at + " / task", g.get("task"), mc.isTask(q));
            double[] bs = { 0, 1.5, 3, 7, 14 };
            List<Object> model = (List<Object>) g.get("model");
            for (int i = 0; i < bs.length; i++) {
                ModelContext.Options o = new ModelContext.Options(); o.app = "chat";
                ModelContext.Context c = mc.forModel(q, bs[i], o);
                List<Object> want = (List<Object>) model.get(i);
                assertEquals(at + " / model " + bs[i] + "B used", want.get(0), String.join(",", c.used));
                assertEquals(at + " / model " + bs[i] + "B helper", want.get(1), c.helper);
                assertEquals(at + " / model " + bs[i] + "B text", want.get(2), sha(c.text));
            }
            ModelContext.Options o = new ModelContext.Options(); o.app = "parallel"; o.brief = false; o.chars = 1200;
            ModelContext.Context c = mc.forModel(q, 3, o);
            List<Object> want = (List<Object>) g.get("brief");
            assertEquals(at + " / brief used", want.get(0), String.join(",", c.used));
            assertEquals(at + " / brief text", want.get(1), sha(c.text));
        }
        assertEquals(1347, n);
    }

    @SuppressWarnings("unchecked")
    static void same(String at, List<Object> want, List<Search.Hit> got) {
        assertEquals(at + " count " + got, want.size(), got.size());
        for (int i = 0; i < want.size(); i++) {
            List<Object> w = (List<Object>) want.get(i);
            assertEquals(at + " #" + i, w.get(0), got.get(i).id());
            assertEquals(at + " #" + i + " score", (Double) w.get(1), got.get(i).score, 1e-9);
            assertEquals(at + " #" + i + " rank", (Double) w.get(2), got.get(i).rank, 1e-9);
        }
    }
    static List<String> ids(List<Search.Hit> hs) { List<String> o = new ArrayList<>(); for (Search.Hit h : hs) o.add(h.id()); return o; }
    static String sha(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 8; i++) b.append(String.format(Locale.ROOT, "%02x", d[i] & 0xff));
        return b.toString();
    }
}
