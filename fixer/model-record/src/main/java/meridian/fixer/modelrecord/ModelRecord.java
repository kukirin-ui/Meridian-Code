package meridian.fixer.modelrecord;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import meridian.fixer.modelrepair.Prompt;
import meridian.fixer.modelrepair.Role;
import meridian.kernel.jscompat.Js;

/**
 * How each model did on fixes, per line: attempts, Sandbox passes and failures, how often it changed anything, and a
 * reliability (passes + 1) / (attempts + 2) that counts as measured from 5 attempts. Only the Sandbox's verdict is a pass;
 * the records are advice, never proof, and never a card. At most 64 rows (model and line); the oldest go.
 *
 *   record(outcome)        one more outcome; returns the model's row
 *   rows()                 every row, most reliable first
 *   complexity(task)       how big a task is (files, lines, a long error, a build): low, medium, high
 *   recommend(task, lines) which lines to ask for this task, with what each model has shown so far
 *
 * The rows are plain values (toJson / fromJson), kept wherever the station keeps its data; the clock is given.
 */
public final class ModelRecord {
    public static final int KEEP = 64;

    /** one model on one line */
    public static final class Row {
        public final String role, model; public int attempts, passed, failed, changed, lastTries; public long lastAt; public String lastOutcome = "";
        Row(String role, String model) { this.role = role; this.model = model; }
        public double reliability() { return (passed + 1.0) / (attempts + 2.0); }
        public String evidence() { return attempts >= 5 ? "measured" : "provisional"; }
    }
    /** what the Sandbox said about one attempt */
    public static final class Outcome {
        public final String role, model; public final boolean passed, changed; public final double tries;
        /** tries: how many the attempt took (NaN or 0 = 1) */
        public Outcome(String role, String model, boolean passed, boolean changed, double tries) { this.role = role; this.model = model; this.passed = passed; this.changed = changed; this.tries = tries; }
    }

    private final Map<String, Row> rows = new LinkedHashMap<>();
    private final LongSupplier clock;
    public ModelRecord(LongSupplier clock) { this.clock = clock; }

    private static final Pattern PREFIX = Js.re("^(?:chat|fixer|helper|judge):", Js.I), NOT_NAME = Pattern.compile("[^a-z0-9._:+-]");
    /** a model's name as recorded: without the line's prefix, lower case, safe characters, at most 100 */
    public static String modelName(String name) {
        String n = Js.trim(name == null || name.isEmpty() ? "unknown" : name);
        n = NOT_NAME.matcher(Js.replace(PREFIX, n, "", false).toLowerCase(Locale.ROOT)).replaceAll("_");
        n = n.length() > 100 ? n.substring(0, 100) : n;
        return n.isEmpty() ? "unknown" : n;
    }
    public static String key(String role, String name) { return (role == null || role.isEmpty() ? "fixer" : role) + "|" + modelName(name); }
    private static String line(String role) { return "fixer".equals(role) || "helper".equals(role) || "judge".equals(role) ? role : "fixer"; }

    public Row record(Outcome o) {
        String role = line(o.role), name = o.model == null || o.model.isEmpty() ? "unknown" : o.model;
        if (name.length() > 120) name = name.substring(0, 120);
        String k = key(role, name); Row m = rows.get(k);
        if (m == null) { m = new Row(role, modelName(name)); rows.put(k, m); }
        m.attempts = Math.max(0, m.attempts) + 1;
        if (o.passed) m.passed++; else m.failed++;
        if (o.changed) m.changed++;
        m.lastAt = clock.getAsLong(); m.lastOutcome = o.passed ? "sandbox-pass" : "sandbox-fail";
        double t = Double.isNaN(o.tries) || o.tries == 0 ? 1 : o.tries;
        m.lastTries = (int) Math.max(1, Math.min(100, Math.floor(t + 0.5)));
        if (rows.size() > KEEP) {
            List<String> keys = new ArrayList<>(rows.keySet());
            keys.sort((a, b) -> Long.compare(rows.get(a).lastAt, rows.get(b).lastAt));   /* stable: the same age keeps its order */
            for (String old : keys.subList(0, keys.size() - KEEP)) rows.remove(old);
        }
        return m;
    }

    /** every row, most reliable first, then the most tried */
    public List<Row> rows() {
        List<Row> o = new ArrayList<>(rows.values());
        o.sort((a, b) -> { int r = Double.compare(b.reliability(), a.reliability()); return r != 0 ? r : Integer.compare(b.attempts, a.attempts); });
        return o;
    }

    /** how big a task is */
    public static final class Complexity {
        public final int score, files, lines, errorChars; public final String level;
        Complexity(int score, String level, int files, int lines, int errorChars) { this.score = score; this.level = level; this.files = files; this.lines = lines; this.errorChars = errorChars; }
    }
    /** fileTexts: each file's text; error: what the run printed; build: whether it has a build step */
    public static Complexity complexity(List<String> fileTexts, String error, boolean build) {
        int lines = 0; for (String t : fileTexts) lines += t.split("\n", -1).length;
        int n = fileTexts.size(), e = error == null ? 0 : error.length();
        int score = (n > 1 ? 2 : 0) + (lines > 300 ? 2 : lines > 100 ? 1 : 0) + (e > 1200 ? 1 : 0) + (build ? 1 : 0);
        return new Complexity(score, score >= 4 ? "high" : score >= 2 ? "medium" : "low", n, lines, e);
    }

    /** a line that has a model now: its role, the model's name, its declared context (0 = not declared) */
    public static final class Line {
        public final Role role; public final String model; public final double context;
        public Line(Role role, String model, double context) { this.role = role; this.model = model; this.context = context; }
    }
    /** a line's advice for a task */
    public static final class Advice {
        public final String role, model, preset, calibration; public final Double context, measuredReliability; public final boolean recommended;
        Advice(String role, String model, String preset, Double context, Double measured, String calibration, boolean recommended) { this.role = role; this.model = model; this.preset = preset; this.context = context; this.measuredReliability = measured; this.calibration = calibration; this.recommended = recommended; }
    }

    /**
     * Which lines to ask: the fixer always; the helper for a task that is not small; the judge for a big one. What each
     * model has shown so far goes with it (measured from 5 attempts). The ladder's order itself never changes.
     */
    public List<Advice> recommend(Complexity c, List<Line> lines) {
        List<Advice> out = new ArrayList<>(); List<Row> all = rows();
        for (Line l : lines) {
            Row row = null; String k = key(l.role.id, l.model);
            for (Row r : all) if (r.role.equals(l.role.id) && key(l.role.id, r.model).equals(k)) { row = r; break; }
            boolean rec = l.role == Role.FIXER || (!c.level.equals("low") && l.role == Role.HELPER) || (c.level.equals("high") && l.role == Role.JUDGE);
            out.add(new Advice(l.role.id, l.model, Prompt.Profile.of(l.model).preset, l.context > 0 ? l.context : null,
                row != null && row.evidence().equals("measured") ? row.reliability() : null, row != null ? row.evidence() : "unmeasured", rec));
        }
        return out;
    }

    /* ---------------------------------------------------------------- kept as plain values */
    public Map<String, Object> toJson() {
        Map<String, Object> o = new LinkedHashMap<>();
        for (Map.Entry<String, Row> e : rows.entrySet()) {
            Row m = e.getValue(); Map<String, Object> r = new LinkedHashMap<>();
            r.put("role", m.role); r.put("model", m.model); r.put("attempts", (double) m.attempts); r.put("passed", (double) m.passed); r.put("failed", (double) m.failed);
            r.put("changed", (double) m.changed); r.put("lastAt", (double) m.lastAt); r.put("lastOutcome", m.lastOutcome); r.put("lastTries", (double) m.lastTries);
            o.put(e.getKey(), r);
        }
        return o;
    }
    @SuppressWarnings("unchecked")
    public static ModelRecord fromJson(Map<String, Object> o, LongSupplier clock) {
        ModelRecord rec = new ModelRecord(clock);
        if (o != null) for (Map.Entry<String, Object> e : o.entrySet()) {
            if (!(e.getValue() instanceof Map)) continue; Map<String, Object> r = (Map<String, Object>) e.getValue();
            Row m = new Row(Js.string(r.get("role")), Js.string(r.get("model")));
            m.attempts = num(r.get("attempts")); m.passed = num(r.get("passed")); m.failed = num(r.get("failed")); m.changed = num(r.get("changed"));
            m.lastAt = (long) numD(r.get("lastAt")); m.lastOutcome = r.get("lastOutcome") == null ? "" : Js.string(r.get("lastOutcome")); m.lastTries = num(r.get("lastTries"));
            rec.rows.put(e.getKey(), m);
        }
        return rec;
    }
    private static double numD(Object o) { return o instanceof Number ? ((Number) o).doubleValue() : 0; }
    private static int num(Object o) { return (int) numD(o); }
}
