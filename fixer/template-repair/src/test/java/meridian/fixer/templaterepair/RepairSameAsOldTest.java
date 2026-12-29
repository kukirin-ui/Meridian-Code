package meridian.fixer.templaterepair;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.junit.Test;
import meridian.fixer.errorfacts.ErrorFacts;
import meridian.fixer.localize.Localize;
import meridian.fixer.program.Program;
import meridian.fixer.sbfl.Sbfl;
import meridian.fixer.templates.Priors;
import meridian.fixer.templates.Templates;
import meridian.kernel.json.Json;

/**
 * Differential test: Parallel's own generator made 108 real broken programs in 9 languages (python, javascript, c, cpp,
 * bash, go, rust, ruby, typescript; 1 to 100 lines, 1 or 2 faults, 1 or 2 files) and tests/localsandbox.js ran them for
 * real. For each, the old meridian-repair.js gave its localization, error class, budget and every candidate (with the
 * whole changed program), and for 81 of them ran the repair loop (52 fixed): every try, the result, and the learned
 * priors after each case. Every Sandbox result is recorded by the files it ran; here the same files must be asked for,
 * in the same order, and everything must come out the same (golden-repair.json).
 */
public class RepairSameAsOldTest {
    @SuppressWarnings("unchecked")
    @Test public void sameAnswers() throws Exception {
        Map<String, Object> g = (Map<String, Object>) Json.parse(new String(RepairSameAsOldTest.class.getResourceAsStream("/golden-repair.json").readAllBytes(), StandardCharsets.UTF_8));
        Map<String, Object> runs = (Map<String, Object>) g.get("runs");
        Priors priors = new Priors();
        int n = 0, repairs = 0;
        for (Object o : (List<Object>) g.get("cases")) {
            Map<String, Object> rec = (Map<String, Object>) o, lc = (Map<String, Object>) rec.get("case");
            Map<String, Object> error = (Map<String, Object>) lc.get("error");
            String at = "case " + n + " " + lc.get("id");
            List<Map<String, Object>> files = new ArrayList<>(); for (Object f : (List<Object>) lc.get("files")) files.add((Map<String, Object>) f);
            List<Sbfl.Location> loc = Localize.localize((String) lc.get("lang"), lc.get("expect"), error, Program.of(files), null);
            List<Object> wl = (List<Object>) rec.get("localize");
            assertEquals(at + " localize count", wl.size(), loc.size());
            for (int i = 0; i < wl.size(); i++) { Map<String, Object> w = (Map<String, Object>) wl.get(i); assertEquals(at + " loc " + i, w.get("file") + ":" + w.get("line") + " " + w.get("w"), loc.get(i).file + ":" + (double) loc.get(i).line + " " + loc.get(i).w); }
            /* the old engine called a missing ";" (g++: expected ',' or ';' before 'for') a crash. It is a syntax error, and is called one since
               28 December; what it did about it stays compared below */
            assertEquals(at + " class", "gen-cpp-25-1f-1x-1".equals(lc.get("id")) ? "syntax" : rec.get("errClass"), ErrorFacts.errClass(error));
            assertEquals(at + " budget", ((Double) rec.get("budget")).intValue(), TemplateRepair.budgetFor(lc));
            Map<String, Object> withK = new LinkedHashMap<>(lc); withK.put("cards", rec.get("cards")); withK.put("lessons", rec.get("lessons"));
            List<Templates.Candidate> cs = Templates.candidates(withK, error, priors);
            List<Object> wc = (List<Object>) rec.get("candidates");
            for (int i = 0; i < Math.min(wc.size(), cs.size()); i++) {
                List<Object> w = (List<Object>) wc.get(i); Templates.Candidate c = cs.get(i);
                assertEquals(at + " candidate " + i, w.get(0) + " " + w.get(1) + " " + w.get(2) + " " + w.get(3) + " " + w.get(4), c.file + " " + (double) c.line + " " + c.desc + " " + c.pattern + " " + key(c.files));
            }
            assertEquals(at + " candidates", wc.size(), cs.size());
            if (rec.get("repair") != null) {
                Map<String, Object> rp = (Map<String, Object>) rec.get("repair"), opts = (Map<String, Object>) rp.get("opts");
                List<Object> tries = new ArrayList<>();
                TemplateRepair.Sandbox sb = (c, fs) -> {
                    Object r = runs.get(key(fs));
                    if (r == null) fail(at + ": the Sandbox was asked for files the old engine never ran (try " + (tries.size() + 1) + ")");
                    return (Map<String, Object>) r;
                };
                Map<String, Object> res = new TemplateRepair(lc, opts, sb, priors, t -> tries.add(t), null).run();
                same(at + " tries", rp.get("tries"), tries);
                Map<String, Object> want = (Map<String, Object>) rp.get("res");
                same(at + " result", want, res);
                repairs++;
            }
            same(at + " priors", rec.get("priors"), Json.parse(priors.toJson()));
            n++;
        }
        assertEquals(108, n); assertEquals(81, repairs);
    }

    static String key(List<Map<String, Object>> files) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < files.size(); i++) { if (i > 0) b.append('\u0001'); b.append(files.get(i).get("path")).append('\u0000').append(files.get(i).get("text")); }
        byte[] d; try { d = MessageDigest.getInstance("SHA-256").digest(b.toString().getBytes(StandardCharsets.UTF_8)); } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
        StringBuilder h = new StringBuilder(); for (int i = 0; i < 12; i++) h.append(String.format(Locale.ROOT, "%02x", d[i] & 0xff));
        return h.toString();
    }

    @SuppressWarnings("unchecked")
    static void same(String at, Object want, Object got) {
        if (got instanceof TemplateRepair.Reach) { TemplateRepair.Reach r = (TemplateRepair.Reach) got; Map<String, Object> m = new LinkedHashMap<>(); m.put("pass", r.pass); m.put("cls", (double) r.cls); m.put("prefix", (double) r.prefix); m.put("sim", r.sim); got = m; }
        if (got instanceof ErrorFacts.Loc) { ErrorFacts.Loc l = (ErrorFacts.Loc) got; Map<String, Object> m = new LinkedHashMap<>(); m.put("file", l.file); m.put("line", (double) l.line); got = m; }
        if (want instanceof Map) {
            if (!(got instanceof Map)) fail(at + ": want an object " + want + ", got " + got);
            Map<String, Object> w = (Map<String, Object>) want, gm = (Map<String, Object>) got;
            for (String k : w.keySet()) same(at + "." + k, w.get(k), gm.get(k));
            for (String k : gm.keySet()) if (!w.containsKey(k) && gm.get(k) != null) fail(at + "." + k + ": not in the old answer, got " + gm.get(k));
        } else if (want instanceof List) {
            if (!(got instanceof List)) fail(at + ": want a list " + want + ", got " + got);
            List<Object> w = (List<Object>) want, gl = (List<Object>) got;
            for (int i = 0; i < Math.min(w.size(), gl.size()); i++) same(at + "[" + i + "]", w.get(i), gl.get(i));
            if (w.size() != gl.size()) fail(at + ": want " + w.size() + " items, got " + gl.size());
        } else if (want instanceof Double) {
            if (!(got instanceof Number) || ((Double) want).doubleValue() != ((Number) got).doubleValue()) fail(at + ": want " + want + ", got " + got);
        } else assertEquals(at, want, got);
    }
}
