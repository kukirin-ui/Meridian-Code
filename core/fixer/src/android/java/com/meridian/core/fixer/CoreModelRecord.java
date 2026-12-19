package com.meridian.core.fixer;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.fixer.modelrecord.ModelRecord;
import meridian.kernel.json.Json;

/**
 * The model record (fixer/model-record) kept once, in Core, for every app: how each model did on fixes, judged only by
 * the Sandbox. Before this each page kept its own in its WebView storage, so Chat never knew what Parallel had learned
 * about a model. Kept as model-record.json in Core's own files, written whole (at most 64 rows) after each outcome.
 *   fixer.recordOutcome {role, model, passed, changed, tries} -> {ok, row}
 *   fixer.calibration   {}                                    -> {ok, rows}   (most reliable first)
 *   fixer.importCalibration {rows: {key: row}}                -> {ok, added}  (a page's own rows, once; known keys stay)
 */
final class CoreModelRecord {
    private CoreModelRecord() { }

    private static ModelRecord rec;
    private static File file;

    static synchronized void open(Context c) {
        if (rec != null) return;
        file = new File(c.getApplicationContext().getFilesDir(), "model-record.json");
        Map<String, Object> saved = null;
        try { if (file.isFile()) { Object o = Json.parse(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8)); if (o instanceof Map) saved = cast(o); } }
        catch (Throwable e) { android.util.Log.w("core.modelrecord", "the saved model record was not read; starting empty", e); }
        rec = ModelRecord.fromJson(saved, System::currentTimeMillis);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> cast(Object o) { return (Map<String, Object>) o; }

    private static volatile String PROBLEM;
    static String problem() { return rec == null ? "it was not opened" : PROBLEM; }
    static synchronized int size() { return rec == null ? 0 : rec.rows().size(); }

    static boolean handles(String method) {
        return "fixer.recordOutcome".equals(method) || "fixer.calibration".equals(method) || "fixer.importCalibration".equals(method);
    }

    static synchronized String answer(String method, Map<String, Object> a) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (rec == null) { out.put("ok", false); out.put("why", "the model record is not open yet"); return Json.json(out); }
        if ("fixer.recordOutcome".equals(method)) {
            double tries = a.get("tries") instanceof Number ? ((Number) a.get("tries")).doubleValue() : 1;
            ModelRecord.Row r = rec.record(new ModelRecord.Outcome(str(a.get("role")), str(a.get("model")), Boolean.TRUE.equals(a.get("passed")), Boolean.TRUE.equals(a.get("changed")), tries));
            save();
            out.put("ok", true); out.put("row", row(r));
        } else if ("fixer.calibration".equals(method)) {
            List<Object> rows = new ArrayList<>(); for (ModelRecord.Row r : rec.rows()) rows.add(row(r));
            out.put("ok", true); out.put("rows", rows);
        } else {
            Map<String, Object> have = rec.toJson(); int added = 0;
            if (a.get("rows") instanceof Map) for (Map.Entry<String, Object> e : cast(a.get("rows")).entrySet())
                if (!have.containsKey(e.getKey()) && e.getValue() instanceof Map && have.size() < ModelRecord.KEEP) { have.put(e.getKey(), e.getValue()); added++; }
            if (added > 0) { rec = ModelRecord.fromJson(have, System::currentTimeMillis); save(); }
            out.put("ok", true); out.put("added", added);
        }
        return Json.json(out);
    }

    /** the same row the page's calibrationRow() gives */
    private static Map<String, Object> row(ModelRecord.Row m) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("role", m.role); r.put("model", m.model); r.put("attempts", m.attempts); r.put("passed", m.passed); r.put("failed", m.failed);
        r.put("changed", m.changed); r.put("reliability", m.reliability()); r.put("evidence", m.evidence()); r.put("lastAt", m.lastAt);
        return r;
    }

    private static String str(Object o) { return o == null ? "" : String.valueOf(o); }

    private static void save() {
        File tmp = new File(file.getPath() + ".tmp");
        try (FileOutputStream f = new FileOutputStream(tmp)) { f.write(Json.json(rec.toJson()).getBytes(StandardCharsets.UTF_8)); f.getFD().sync(); }
        catch (Throwable e) { PROBLEM = "it could not be saved (" + e.getClass().getSimpleName() + ")"; android.util.Log.w("core.modelrecord", "the model record was not saved", e); return; }
        if (!tmp.renameTo(file)) { PROBLEM = "its file could not be replaced"; android.util.Log.w("core.modelrecord", "the model record file was not replaced"); return; }
        PROBLEM = null;
    }
}
