package meridian.fixer.templaterepair;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;
import meridian.fixer.program.Program;
import meridian.fixer.templates.Priors;
import meridian.fixer.templates.Templates;
import meridian.kernel.json.Json;

/**
 * Cross-engine parity test: runs the exact same 96 programs (12 languages x 8 programs each)
 * through both meridian-repair.js (Node) and the Java stations (Program, Templates, TemplateRepair),
 * comparing mask, functions, identifiers, candidates (same candidates in the same order), and skillsFor.
 */
public class EngineParityTest {

    static final String[] LANGS = {
        "python", "javascript", "typescript", "bash", "c", "cpp",
        "go", "rust", "lua", "ruby", "java", "kotlin"
    };

    static File findRepairJs() {
        File f = new File("web/meridian-repair.js");
        if (f.exists()) return f;
        f = new File("fixer/template-repair/web/meridian-repair.js");
        if (f.exists()) return f;
        throw new IllegalStateException("Cannot find meridian-repair.js from " + new File(".").getAbsolutePath());
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> runJsEngine(List<Map<String, Object>> cases) throws Exception {
        File jsFile = findRepairJs();
        String runner =
            "const fs = require('fs'), vm = require('vm');\n" +
            "const src = fs.readFileSync(process.argv[1], 'utf8');\n" +
            "const patched = src.replace('W.MeridianRepair = API;', 'API._int = { mask, functions, idsIn, progOf }; W.MeridianRepair = API;');\n" +
            "const w = { MeridianPage: { provide() {} }, localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, console, Date, Math, Object, Array, String, Number, RegExp, Error, JSON };\n" +
            "w.window = w; w.globalThis = w;\n" +
            "vm.runInNewContext(patched, w);\n" +
            "const R = w.MeridianRepair, I = R._int;\n" +
            "const input = JSON.parse(fs.readFileSync(0, 'utf8'));\n" +
            "const out = { cases: [], skills: {} };\n" +
            "for (const lang of input.langs) out.skills[lang] = R.skillsFor(lang, 'syntax', 'template:syntax');\n" +
            "for (const c of input.cases) {\n" +
            "  const prog = I.progOf(c);\n" +
            "  const F = prog[0];\n" +
            "  const masks = F.L.map(l => I.mask(l, c.lang));\n" +
            "  const fns = I.functions(F, c.lang).map(f => ({ name: f.name, a: f.a, b: f.b }));\n" +
            "  const ids = masks.map(m => I.idsIn(m, c.lang));\n" +
            "  const cands = R.candidates(c, c.error).map(x => ({ file: x.file, line: x.line, desc: x.desc, pattern: x.pattern, text: x.files[0].text }));\n" +
            "  out.cases.push({ id: c.id, lang: c.lang, masks, fns, ids, cands });\n" +
            "}\n" +
            "process.stdout.write(JSON.stringify(out));\n";

        ProcessBuilder pb = new ProcessBuilder("node", "-e", runner, jsFile.getAbsolutePath());
        pb.redirectErrorStream(false);
        Process p = pb.start();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("langs", Arrays.asList(LANGS));
        payload.put("cases", cases);
        byte[] inBytes = Json.json(payload).getBytes(StandardCharsets.UTF_8);
        try (OutputStream os = p.getOutputStream()) {
            os.write(inBytes);
        }
        ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
        ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
        try (InputStream is = p.getInputStream(); InputStream es = p.getErrorStream()) {
            is.transferTo(outBuf);
            es.transferTo(errBuf);
        }
        int code = p.waitFor();
        if (code != 0) throw new IllegalStateException("Node parity runner failed (" + code + "): " + errBuf.toString(StandardCharsets.UTF_8));
        return (Map<String, Object>) Json.parse(outBuf.toString(StandardCharsets.UTF_8));
    }

    @SuppressWarnings("unchecked")
    @Test
    public void crossEngineParityAcrossAll12Languages() throws Exception {
        String raw = new String(EngineParityTest.class.getResourceAsStream("/parity-cases.json").readAllBytes(), StandardCharsets.UTF_8);
        List<Map<String, Object>> cases = (List<Map<String, Object>>) Json.parse(raw);
        assertTrue("Expected at least 96 parity cases, got " + cases.size(), cases.size() >= 96);
        Map<String, Integer> perLang = new LinkedHashMap<>();
        for (Map<String, Object> c : cases) perLang.merge((String) c.get("lang"), 1, Integer::sum);
        assertEquals("Expected all 12 languages", 12, perLang.size());
        for (String l : LANGS) assertTrue("Expected >= 8 cases for " + l, perLang.getOrDefault(l, 0) >= 8);

        Map<String, Object> jsRes = runJsEngine(cases);
        List<Object> jsCases = (List<Object>) jsRes.get("cases");
        Map<String, Object> jsSkills = (Map<String, Object>) jsRes.get("skills");

        List<String> diffs = new ArrayList<>();

        for (String lang : LANGS) {
            List<String> jSk = TemplateRepair.skillsFor(lang, "syntax", "template:syntax");
            List<Object> jsSk = (List<Object>) jsSkills.get(lang);
            if (!jSk.equals(jsSk)) {
                diffs.add("[skillsFor] " + lang + ": JS=" + jsSk + " vs Java=" + jSk);
            }
        }

        for (int i = 0; i < cases.size(); i++) {
            Map<String, Object> c = cases.get(i);
            String id = (String) c.get("id");
            String lang = (String) c.get("lang");
            Map<String, Object> jc = (Map<String, Object>) jsCases.get(i);

            List<Map<String, Object>> files = (List<Map<String, Object>>) c.get("files");
            Map<String, Object> err = (Map<String, Object>) c.get("error");
            List<Program.File> prog = Program.of(files);
            Program.File F = prog.get(0);

            List<String> javaMasks = new ArrayList<>();
            for (String line : F.L) javaMasks.add(Program.mask(line, lang));
            List<Object> jsMasks = (List<Object>) jc.get("masks");
            if (!javaMasks.equals(jsMasks)) {
                for (int ln = 0; ln < Math.max(javaMasks.size(), jsMasks.size()); ln++) {
                    String jm = ln < javaMasks.size() ? javaMasks.get(ln) : "<missing>";
                    String sm = ln < jsMasks.size() ? String.valueOf(jsMasks.get(ln)) : "<missing>";
                    if (!jm.equals(sm)) {
                        diffs.add("[mask] " + id + " line " + (ln + 1) + " (len JS=" + sm.length() + " Java=" + jm.length() + "): JS=" + Json.json(sm) + " vs Java=" + Json.json(jm));
                    }
                }
            }

            List<Map<String, Object>> javaFns = new ArrayList<>();
            for (Program.Fn fn : Program.functions(F, lang)) {
                Map<String, Object> fm = new LinkedHashMap<>();
                fm.put("name", fn.name);
                fm.put("a", (double) fn.a);
                fm.put("b", (double) fn.b);
                javaFns.add(fm);
            }
            List<Object> jsFns = (List<Object>) jc.get("fns");
            if (!javaFns.equals(jsFns)) {
                diffs.add("[functions] " + id + ": JS=" + jsFns + " vs Java=" + javaFns);
            }

            List<List<String>> javaIds = new ArrayList<>();
            for (String m : javaMasks) javaIds.add(Program.idsIn(m, lang));
            List<Object> jsIds = (List<Object>) jc.get("ids");
            if (!javaIds.equals(jsIds)) {
                diffs.add("[idsIn] " + id + ": JS=" + jsIds + " vs Java=" + javaIds);
            }

            List<Templates.Candidate> javaCands = Templates.candidates(c, err, new Priors());
            List<Object> jsCands = (List<Object>) jc.get("cands");
            boolean candDiff = javaCands.size() != jsCands.size();
            StringBuilder detail = new StringBuilder();
            if (candDiff) detail.append("count JS=").append(jsCands.size()).append(" vs Java=").append(javaCands.size());
            for (int k = 0; k < Math.min(javaCands.size(), jsCands.size()); k++) {
                Map<String, Object> sc = (Map<String, Object>) jsCands.get(k);
                Templates.Candidate tc = javaCands.get(k);
                String jText = String.valueOf(tc.files.get(0).get("text"));
                String sText = String.valueOf(sc.get("text"));
                if (!tc.file.equals(sc.get("file")) || (double) tc.line != ((Number) sc.get("line")).doubleValue()
                    || !tc.desc.equals(sc.get("desc")) || !tc.pattern.equals(sc.get("pattern")) || !jText.equals(sText)) {
                    candDiff = true;
                    detail.append(" first diff at #").append(k)
                        .append(" JS=(").append(sc.get("pattern")).append(" L").append(sc.get("line")).append(" ").append(sc.get("desc")).append(")")
                        .append(" vs Java=(").append(tc.pattern).append(" L").append(tc.line).append(" ").append(tc.desc).append(")");
                    break;
                }
            }
            if (candDiff) {
                diffs.add("[candidates] " + id + ": " + detail);
            }
        }

        if (!diffs.isEmpty()) {
            System.out.println("=== CROSS-ENGINE PARITY DIFFS (" + diffs.size() + ") ===");
            for (String d : diffs) System.out.println(d);
        }
        assertEquals("Cross-engine parity differences found (" + diffs.size() + "):\n" + String.join("\n", diffs.subList(0, Math.min(30, diffs.size()))), 0, diffs.size());
    }
}
