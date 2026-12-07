package meridian.fixer.modelrepair;

import static org.junit.Assert.assertEquals;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import org.junit.Test;
import meridian.fixer.codeslice.CodeSlice;
import meridian.kernel.json.Json;

/**
 * Differential test: Parallel's meridian-diag-fix.js (with meridian-repair.js), run in node (golden.js) with a model that
 * answers from a list, prepared 225 cases (all ten languages, one and two files, locked files, earlier attempts, Core's
 * lessons, the three lines), read 3463 replies of every shape and ran the sampling ladder. This station must give exactly
 * the same prompts, grammars, edits, reasons and candidates (golden-repair.json).
 */
public class RepairSameAsOldTest {
    static Object res(String name) throws Exception {
        InputStream in = RepairSameAsOldTest.class.getResourceAsStream("/" + name);
        if (name.endsWith(".gz")) in = new GZIPInputStream(in);
        return Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8));
    }
    static String sha(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); StringBuilder o = new StringBuilder();
        for (int i = 0; i < 8; i++) o.append(String.format("%02x", d[i]));
        return o.toString();
    }
    static String str(Object o) { return o == null ? "" : (String) o; }
    @SuppressWarnings("unchecked") static List<Object> list(Object o) { return o == null ? new ArrayList<>() : (List<Object>) o; }
    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o) { return (Map<String, Object>) o; }
    static Map<String, String> files(Object fs, String textKey) { Map<String, String> m = new LinkedHashMap<>(); for (Object f : list(fs)) m.put(str(map(f).get("path")), str(map(f).get(textKey))); return m; }

    /** the harness's stand-in for Diagnose's reading: the first error line, and the family */
    static String reading(Repair.Case c) {
        String out = c.errorText + "\nexit " + (c.exit == null ? 1 : c.exit), key = "";
        for (String l : out.split("\n", -1)) if (l.contains("error") || l.contains("Error")) { key = l; break; }
        return key + " (failure family: code)";
    }

    @Test public void sameAnswers() throws Exception {
        Map<String, Object> in = map(res("repair-cases.json.gz")), g = map(res("golden-repair.json"));
        List<Object> cases = list(in.get("cases")), answers = list(g.get("answers"));
        assertEquals(cases.size(), answers.size());
        for (int i = 0; i < cases.size(); i++) {
            Map<String, Object> k = map(cases.get(i)), c = map(k.get("c")), o = map(k.get("o")), a = map(answers.get(i));
            Map<String, Object> err = map(c.get("error")), run = map(c.get("run"));
            Repair.Case cs = new Repair.Case(str(c.get("lang")), str(err.get("text")), err.get("exit") == null ? null : ((Number) err.get("exit")).intValue(), "", str(c.get("expect")), str(run.get("build")), str(run.get("cmd")), files(c.get("files"), "broken"));
            Repair.Options op = new Repair.Options();
            op.role = Role.of(str(o.get("role")));
            if (o.get("editable") != null) { op.editable = new ArrayList<>(); for (Object p : list(o.get("editable"))) op.editable.add(str(p)); }
            op.minimal = Boolean.TRUE.equals(o.get("minimal")); op.wide = Boolean.TRUE.equals(o.get("wide"));
            op.debug = str(o.get("debug")); op.goal = str(o.get("goal")); op.maxLines = o.get("maxLines") == null ? 0 : ((Number) o.get("maxLines")).intValue();
            for (Object h : list(o.get("history"))) { Map<String, Object> hm = map(h); op.history.add(new Repair.Attempt(files(hm.get("files"), "text"), str(hm.get("error")), str(hm.get("trace")), str(hm.get("by")))); }
            op.lessons = list(o.get("lessons"));
            List<Object> replies = list(k.get("replies"));
            String at = "case " + i + " (" + cs.lang + ", " + op.role.id + "): ";

            final int[] next = { 0 };
            Repair r = new Repair(req -> new ModelJob.Answer(str(replies.get(next[0]++ % replies.size())), "custom"), Repair.Knowledge.NONE, RepairSameAsOldTest::reading);
            Repair.Context ctx = r.prepare(cs, op);
            assertEquals(at + "system", a.get("system"), ctx.prompt.system);
            if (a.get("userText") != null) assertEquals(at + "user", a.get("userText"), ctx.prompt.user);
            assertEquals(at + "user", a.get("user"), sha(ctx.prompt.user));
            assertEquals(at + "grammar", a.get("grammar"), ctx.grammar);
            assertEquals(at + "think grammar", a.get("thinkGrammar"), sha(ctx.thinkGrammar));
            assertEquals(at + "max tokens", ((Number) a.get("maxTokens")).intValue(), ctx.maxTokens);
            assertEquals(at + "mode", a.get("mode"), ctx.whole ? "whole" : "region");
            List<Object> regs = new ArrayList<>(); for (CodeSlice.Region x : ctx.regions) regs.add(List.of(x.file, (double) x.a, (double) x.b, x.name));
            assertEquals(at + "regions", a.get("regions"), regs);

            List<Object> parsed = list(a.get("parsed"));
            for (int j = 0; j < replies.size(); j++) {
                Reply.Parsed p = Reply.parse(str(replies.get(j)), ctx); Map<String, Object> w = map(parsed.get(j));
                List<Object> edits = new ArrayList<>(); for (Reply.Edit e : p.edits) edits.add(List.of(e.file, (double) e.a, (double) e.b, sha(String.join("\n", e.lines)), (double) e.lines.size()));
                assertEquals(at + "reply " + j + " edits", w.get("edits"), edits);
                assertEquals(at + "reply " + j + " cause", w.get("cause"), p.cause);
                assertEquals(at + "reply " + j + " why", w.get("why"), p.why);
            }

            next[0] = 0;
            List<Repair.Candidate> got = r.candidates(cs, ((Number) k.get("n")).intValue(), op, null);
            List<Object> want = list(a.get("candidates"));
            assertEquals(at + "candidates", want.size(), got.size());
            for (int j = 0; j < want.size(); j++) {
                Map<String, Object> w = map(want.get(j)); Repair.Candidate x = got.get(j); String cj = at + "candidate " + j + " ";
                assertEquals(cj + "note", w.get("note"), x.note);
                assertEquals(cj + "changed", w.get("changed"), x.changed);
                assertEquals(cj + "temperature", (Double) w.get("temperature"), x.temperature, 0);
                assertEquals(cj + "model", w.get("model"), x.model);
                assertEquals(cj + "key", w.get("key"), x.key);
                assertEquals(cj + "format", w.get("format"), x.format);
                assertEquals(cj + "repeat", w.get("repeat"), x.repeat);
                List<Object> shas = new ArrayList<>(); for (String t : x.files.values()) shas.add(sha(t));
                assertEquals(cj + "files", w.get("files"), shas);
            }
        }

        Map<String, Object> one = map(g.get("one"));
        List<Object> texts = list(in.get("texts"));
        for (int i = 0; i < texts.size(); i++) {
            String t = str(texts.get(i));
            assertEquals("garbage " + i, list(one.get("garbage")).get(i), Reply.isGarbage(t));
            assertEquals("strip " + i, list(one.get("strip")).get(i), Reply.stripThink(t));
            assertEquals("unnumber " + i, list(one.get("unnumber")).get(i), new ArrayList<Object>(Reply.unnumber(t)));
            assertEquals("unusable " + i, list(one.get("unusable")).get(i), List.of(Reply.unusable(t, false), Reply.unusable(t, true)));
        }
        List<Object> profiles = list(in.get("profiles"));
        for (int i = 0; i < profiles.size(); i++) {
            Prompt.Profile p = Prompt.Profile.of(str(profiles.get(i))); Map<String, Object> w = map(list(one.get("profile")).get(i));
            assertEquals("profile " + i, w.get("isReason"), p.isReason); assertEquals("profile " + i, w.get("isCoder"), p.isCoder); assertEquals("profile " + i, w.get("preset"), p.preset);
            if (w.get("size") == null) assertEquals("profile " + i + " size", true, Double.isNaN(p.size)); else assertEquals("profile " + i + " size", (Double) w.get("size"), p.size, 0);
        }
        List<Object> fits = list(in.get("fits"));
        for (int i = 0; i < fits.size(); i++) {
            List<Object> f = list(fits.get(i)); Map<String, Object> e = f.get(0) == null ? null : map(f.get(0)), w = map(list(one.get("fit")).get(i));
            String name = e != null && e.get("name") != null ? str(e.get("name")) : "fixer";
            Prompt.Fit x = Prompt.fit("s", str(f.get(1)), 3000, e != null && e.get("ctx") != null ? ((Number) e.get("ctx")).doubleValue() : 0, name);
            assertEquals("fit " + i, w.get("ok"), x.ok);
            if (x.ok) { assertEquals("fit " + i, w.get("user"), sha(x.user)); assertEquals("fit " + i, ((Number) w.get("maxTokens")).intValue(), x.maxTokens); assertEquals("fit " + i, ((Number) w.get("context")).intValue(), x.context); assertEquals("fit " + i, ((Number) w.get("inputTokens")).intValue(), x.inputTokens); assertEquals("fit " + i, ((Number) w.get("maxInput")).intValue(), x.maxInput); }
            else assertEquals("fit " + i, w.get("why"), x.why);
        }
    }
}
