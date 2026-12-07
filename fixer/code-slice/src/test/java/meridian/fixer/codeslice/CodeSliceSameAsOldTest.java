package meridian.fixer.codeslice;

import static org.junit.Assert.assertEquals;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import org.junit.Test;
import meridian.kernel.json.Json;

/**
 * Differential test: Parallel's meridian-diag-fix.js, run in node (golden.js), sliced 702 generated programs in all ten
 * languages (40 to 3200 lines, one or two files) for errors in every form it reads, names only, wrong output and none.
 * This station must give exactly the same places, slice, regions and numbered text (golden-slice.json).
 */
public class CodeSliceSameAsOldTest {
    static Object res(String name) throws Exception {
        InputStream in = CodeSliceSameAsOldTest.class.getResourceAsStream("/" + name);
        if (name.endsWith(".gz")) in = new GZIPInputStream(in);
        return Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8));
    }
    static String sha(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); StringBuilder o = new StringBuilder();
        for (int i = 0; i < 8; i++) o.append(String.format("%02x", d[i]));
        return o.toString();
    }
    static int num(Object o) { return ((Number) o).intValue(); }

    @SuppressWarnings("unchecked")
    @Test public void sameAnswers() throws Exception {
        List<Object> cases = (List<Object>) ((Map<String, Object>) res("cases.json.gz")).get("cases");
        List<Object> answers = (List<Object>) ((Map<String, Object>) res("golden-slice.json")).get("answers");
        assertEquals(cases.size(), answers.size());
        for (int i = 0; i < cases.size(); i++) {
            Map<String, Object> k = (Map<String, Object>) cases.get(i), g = (Map<String, Object>) answers.get(i);
            List<CodeSlice.Source> files = new ArrayList<>();
            for (Object fo : (List<Object>) k.get("files")) {
                Map<String, Object> f = (Map<String, Object>) fo; List<String> L = new ArrayList<>();
                for (Object l : (List<Object>) f.get("lines")) L.add((String) l);
                files.add(new CodeSlice.Source((String) f.get("path"), L));
            }
            CodeSlice.Failure c = new CodeSlice.Failure((String) k.get("lang"), (String) k.get("error"), num(k.get("exit")), (String) k.get("expect"));
            String at = "case " + i + " (" + c.lang + ", " + files.size() + " files): ";

            assertEquals(at + "locations", g.get("locations"), hits(CodeSlice.locations(c.error, files)));
            CodeSlice.Slice sl = CodeSlice.slice(c, files);
            assertEquals(at + "whole", g.get("whole"), sl.whole);
            assertEquals(at + "total", num(g.get("total")), sl.total);
            assertEquals(at + "hits", g.get("hits"), hits(sl.hits));
            List<Object> segs = new ArrayList<>(); for (CodeSlice.Seg s : sl.segs) segs.add(List.of(s.file, (double) s.a, (double) s.b));
            assertEquals(at + "segments", g.get("segs"), segs);
            assertEquals(at + "regions", g.get("regions"), regions(CodeSlice.regions(c, files, sl, p -> true)));
            if (files.size() > 1) { String locked = files.get(0).path; assertEquals(at + "regions with " + locked + " locked", g.get("regionsLocked"), regions(CodeSlice.regions(c, files, sl, p -> !p.equals(locked)))); }
            List<Object> shown = new ArrayList<>(); for (CodeSlice.Seg s : sl.segs) shown.add(sha(CodeSlice.numbered(CodeSlice.fileOf(files, s.file), s)));
            assertEquals(at + "numbered", g.get("numbered"), shown);
        }
    }
    static List<Object> hits(List<CodeSlice.Hit> hs) { List<Object> o = new ArrayList<>(); for (CodeSlice.Hit h : hs) o.add(List.of(h.file, (double) h.line)); return o; }
    static List<Object> regions(List<CodeSlice.Region> rs) { List<Object> o = new ArrayList<>(); for (CodeSlice.Region r : rs) o.add(List.of(r.file, (double) r.a, (double) r.b, r.name)); return o; }
}
