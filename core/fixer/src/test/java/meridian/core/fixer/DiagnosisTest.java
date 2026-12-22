package meridian.core.fixer;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import meridian.fixer.templates.Priors;
import meridian.fixer.templates.Templates;
import meridian.kernel.json.Json;
import org.junit.Test;

/** repair.diagnose in Core, with the Fixer's real Java engine behind it */
public class DiagnosisTest {
    @SuppressWarnings("unchecked") static Map<String, Object> m(String s) { return (Map<String, Object>) Json.parse(s); }
    @SuppressWarnings("unchecked") static List<Object> engine(Map<String, Object> c) {
        List<Object> out = new ArrayList<>();
        for (Templates.Candidate k : Templates.candidates(c, (Map<String, Object>) c.get("error"), new Priors())) { Map<String, Object> x = m("{}"); x.put("file", k.file); x.put("line", k.line); x.put("desc", k.desc); x.put("pattern", k.pattern); x.put("files", k.files); out.add(x); }
        return out;
    }
    static final String BROKEN = "{\"files\":[{\"path\":\"main.py\",\"text\":\"total = 3\\nprint(totl)\\n\"}],\"error\":\"Traceback (most recent call last):\\n  File \\\"main.py\\\", line 2, in <module>\\n    print(totl)\\nNameError: name 'totl' is not defined\"%s}";

    @Test public void readsTheErrorAndSaysWhereToLook() {
        Map<String, Object> r = Diagnosis.of(m(String.format(BROKEN, "")), DiagnosisTest::engine);
        assertEquals("NameError: name 'totl' is not defined", r.get("summary")); assertEquals("name", r.get("kind")); assertEquals("python", r.get("lang")); assertEquals("core", r.get("by"));
        Map<?, ?> w = (Map<?, ?>) ((List<?>) r.get("where")).get(0); assertEquals("main.py", w.get("file")); assertEquals(2.0, w.get("line")); assertEquals("print(totl)", w.get("text"));
        assertTrue(String.valueOf(r.get("tries")).contains("undefined-name")); assertFalse("the rewritten files are not a fix: nothing ran", String.valueOf(r.get("tries")).contains("files="));
        assertEquals("nothing was run, so there is no verdict", "", r.get("verdict"));
        Json.json(r);
    }
    @Test public void whatNeedsParallelIsLeftToIt() {
        assertNull(Diagnosis.of(m(String.format(BROKEN, ",\"deep\":true")), DiagnosisTest::engine));
        assertNull(Diagnosis.of(m("{\"error\":\"bash: foo: command not found\"}"), DiagnosisTest::engine));
        assertNull(Diagnosis.of(m("{\"files\":[{\"path\":\"a.py\",\"text\":\"print(1)\"}]}"), DiagnosisTest::engine));
    }
}
