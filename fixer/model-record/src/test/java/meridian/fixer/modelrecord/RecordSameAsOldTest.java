package meridian.fixer.modelrecord;

import static org.junit.Assert.assertEquals;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.Test;
import meridian.fixer.modelrepair.Role;
import meridian.kernel.json.Json;

/**
 * Differential test: the old model records of Parallel's fix step, run in node (golden.js) with a clock that ticks one
 * second a call, took 400 outcomes (bad roles, empty and long names, passes that are not true, odd tries, more than 64
 * models), sized six tasks and advised three line set-ups. This station must give exactly the same (golden-record.json).
 */
public class RecordSameAsOldTest {
    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o) { return (Map<String, Object>) o; }
    @SuppressWarnings("unchecked") static List<Object> list(Object o) { return o instanceof List ? (List<Object>) o : new ArrayList<>(); }
    static String str(Object o) { return o == null ? "" : String.valueOf(o); }

    static void same(String at, Map<String, Object> w, ModelRecord.Row r) {
        assertEquals(at + " role", w.get("role"), r.role); assertEquals(at + " model", w.get("model"), r.model);
        assertEquals(at + " attempts", ((Number) w.get("attempts")).intValue(), r.attempts); assertEquals(at + " passed", ((Number) w.get("passed")).intValue(), r.passed);
        assertEquals(at + " failed", ((Number) w.get("failed")).intValue(), r.failed); assertEquals(at + " changed", ((Number) w.get("changed")).intValue(), r.changed);
        assertEquals(at + " reliability", (Double) w.get("reliability"), r.reliability(), 0); assertEquals(at + " evidence", w.get("evidence"), r.evidence());
        assertEquals(at + " lastAt", ((Number) w.get("lastAt")).longValue(), r.lastAt);
    }
    /* the old task shape, read the way the old code read it */
    static ModelRecord.Complexity complexity(Map<String, Object> t) {
        List<String> texts = new ArrayList<>();
        for (Object f : list(t.get("files"))) { Map<String, Object> m = map(f); Object b = m.get("broken"); texts.add(b == null ? (m.get("text") == null ? "" : str(m.get("text"))) : str(b)); }
        Object e = t.get("error"); String error = e instanceof Map ? str(map(e).get("text")) : str(e);
        boolean build = t.get("run") instanceof Map && map(t.get("run")).get("build") != null && !str(map(t.get("run")).get("build")).isEmpty();
        return ModelRecord.complexity(texts, error, build);
    }

    @Test public void sameAnswers() throws Exception {
        Map<String, Object> g = map(Json.parse(new String(RecordSameAsOldTest.class.getResourceAsStream("/golden-record.json").readAllBytes(), StandardCharsets.UTF_8)));
        final long[] clock = { 1700000000000L };
        ModelRecord rec = new ModelRecord(() -> clock[0] += 1000);
        List<Object> steps = list(g.get("steps"));
        for (int i = 0; i < steps.size(); i++) {
            Map<String, Object> s = map(steps.get(i)), in = map(s.get("info"));
            Object tries = in.get("tries"); double t = tries instanceof Number ? ((Number) tries).doubleValue() : Double.NaN;
            ModelRecord.Row r = rec.record(new ModelRecord.Outcome(str(in.get("role")), str(in.get("model")), Boolean.TRUE.equals(in.get("passed")), Boolean.TRUE.equals(in.get("changed")), t));
            same("step " + i, map(s.get("row")), r);
            if (s.get("calibration") != null) {
                List<Object> want = list(s.get("calibration")); List<ModelRecord.Row> got = rec.rows();
                assertEquals("step " + i + " rows", want.size(), got.size());
                for (int j = 0; j < want.size(); j++) same("step " + i + " row " + j, map(want.get(j)), got.get(j));
            }
        }
        assertEquals("kept rows", g.get("store"), rec.toJson());
        assertEquals("kept rows come back", rec.toJson(), ModelRecord.fromJson(rec.toJson(), () -> 0).toJson());

        List<Object> models = list(g.get("models")), names = list(g.get("names"));
        for (int i = 0; i < models.size(); i++) {
            String m = str(models.get(i));
            assertEquals("name " + i, list(names.get(i)).get(0), ModelRecord.modelName(m));
            assertEquals("key " + i, list(names.get(i)).get(1), ModelRecord.key("helper", m));
        }
        List<Object> tasks = list(g.get("tasks")), cx = list(g.get("complexity"));
        for (int i = 0; i < tasks.size(); i++) {
            ModelRecord.Complexity c = complexity(map(tasks.get(i))); Map<String, Object> w = map(cx.get(i));
            assertEquals("task " + i, ((Number) w.get("score")).intValue(), c.score); assertEquals("task " + i, w.get("level"), c.level);
            assertEquals("task " + i, ((Number) w.get("files")).intValue(), c.files); assertEquals("task " + i, ((Number) w.get("lines")).intValue(), c.lines);
            assertEquals("task " + i, ((Number) w.get("errorChars")).intValue(), c.errorChars);
        }
        List<Object> engines = list(g.get("engines")), advice = list(g.get("recommend")); int k = 0;
        for (Object eo : engines) for (Object to : tasks) {
            List<ModelRecord.Line> lines = new ArrayList<>();
            if (eo instanceof Map) {
                Map<String, Object> e = map(eo);
                lines.add(new ModelRecord.Line(Role.FIXER, e.get("name") == null ? "custom" : str(e.get("name")), e.get("ctx") == null ? 0 : ((Number) e.get("ctx")).doubleValue()));
                for (Role r : new Role[] { Role.HELPER, Role.JUDGE }) if (e.get(r.id) instanceof Map) { Map<String, Object> x = map(e.get(r.id)); lines.add(new ModelRecord.Line(r, str(x.get("name")), x.get("ctx") == null ? 0 : ((Number) x.get("ctx")).doubleValue())); }
            }
            List<ModelRecord.Advice> got = rec.recommend(complexity(map(to)), lines); List<Object> want = list(map(advice.get(k)).get("models"));
            assertEquals("advice " + k, want.size(), got.size());
            for (int j = 0; j < want.size(); j++) {
                Map<String, Object> w = map(want.get(j)); ModelRecord.Advice a = got.get(j); String at = "advice " + k + " line " + j;
                assertEquals(at, w.get("role"), a.role); assertEquals(at, w.get("model"), a.model); assertEquals(at, w.get("preset"), a.preset);
                assertEquals(at, w.get("context"), a.context); assertEquals(at, w.get("measuredReliability"), a.measuredReliability);
                assertEquals(at, w.get("calibration"), a.calibration); assertEquals(at, w.get("recommended"), a.recommended);
            }
            k++;
        }
    }
}
