package meridian.library.modelcontext;

import static org.junit.Assert.assertEquals;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.ArrayList;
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
 * Differential test: the old knowledge engine (meridian-knowledge.js, run in node over the real 3559-card pack) answered
 * 1347 questions (card titles, problems, verified questions, symptoms, Croatian, multi-part, ids, greetings, edge cases);
 * golden-meridian-knowledge.jsonl holds those answers. These stations must give the same: the same cards, in the same order,
 * with the same scores (to 1e-9), the same helper, the same task decision and the same model text (SHA-256) for five model
 * sizes. A difference is a bug here, or an improvement that has to be argued and the golden file made again
 * (tools/golden-knowledge.js).
 */
public class SameAsOldEngineTest {
    static Search search; static ModelContext mc;

    @BeforeClass public static void load() throws Exception {
        File f = new File("../pack/data/knowledge-pack.json");
        Pack p = new Pack(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8));
        search = new Search(new Index(p.cards));
        mc = new ModelContext(p, search);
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
