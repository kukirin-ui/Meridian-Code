package com.meridian.core.data;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.Bundle;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.bus.ports.AskDesk;
import meridian.bus.ports.PortRules;

import org.json.JSONObject;

/**
 * The ask ports for Core's AskDesk: cmd.ask.APP and Core's own cmd.ask.core, in the provider's database. Every write goes
 * through the port rules as Core; "from" of an answer is the package Android named when the app wrote it. The provider
 * wakes a waiting desk when something lands on Core's ask port (FamilyDataProvider.port), so the pause is an upper bound.
 */
public final class AskLine implements AskDesk.Line {
    private static final Object BELL = new Object();
    private final Context ctx;
    public AskLine(Context c) { ctx = c; }

    /** Core's desk, once Core's composition root joined it (front/core CoreAsks); null before */
    public static volatile AskDesk DESK;

    /** the reply to an ask of app (null: Android did not name the sender); always a reply, on the calling thread */
    public static String answer(String app, String body, java.util.function.BooleanSupplier stopped) {
        AskDesk d = DESK;
        if (d == null) return "{\"state\":\"failed\",\"output\":null,\"why\":\"Core is still starting. Ask again in a moment.\"}";
        return d.answer(app, body, stopped);
    }
    /** a method of the provider ("lib.put", "mind.episode") with app as the caller Android named: its JSON answer, or null */
    public static String as(Context c, String app, String method, String json) {
        Bundle x = new Bundle(); x.putString("v", json);
        Bundle r = FamilyDataProvider.handle(c, method, null, x, app);
        return r == null ? null : r.getString("v");
    }

    static void ring() { synchronized (BELL) { BELL.notifyAll(); } }
    private SQLiteDatabase db() { android.database.sqlite.SQLiteOpenHelper h = FamilyDataProvider.open(ctx); return h.getWritableDatabase(); }
    private static String ns(String app) { return "port." + PortRules.ASK_PORT + app; }

    @Override public String send(String app, String json) {
        Bundle x = new Bundle(); x.putString("v", json);
        Bundle r = FamilyDataProvider.handle(ctx, "send", ns(app), x, "core");
        String err = r == null ? "no answer from the port" : r.getString("err");
        return err;
    }
    @Override public boolean waiting(String app, String id) { return key(app, id) != null; }
    @Override public boolean withdraw(String app, String id) {
        String k = key(app, id);
        if (k == null) return false;
        SQLiteDatabase d = db();
        return d.delete("data", "ns=? AND k=?", new String[] { ns(app), k }) > 0;
    }
    /** the row of this ask on the app's port, or null */
    private String key(String app, String id) {
        try (Cursor c = db().rawQuery("SELECT k, substr(v, 1, 400) FROM data WHERE ns=?", new String[] { ns(app) })) {
            while (c.moveToNext()) { String v = c.getString(1); if (v.contains("\"kind\":\"" + PortRules.ASK + "\"") && v.contains("\"id\":\"" + id + "\"")) return c.getString(0); }
        }
        return null;
    }
    @Override public List<Map<String, Object>> answers() {
        List<Map<String, Object>> out = new ArrayList<>(); List<String> keys = new ArrayList<>();
        SQLiteDatabase d = db();
        try (Cursor c = d.rawQuery("SELECT k FROM data WHERE ns=? ORDER BY k", new String[] { ns("core") })) { while (c.moveToNext()) keys.add(c.getString(0)); }
        for (String k : keys) {
            String v = FamilyDataProvider.read(ctx, ns("core"), k);
            d.delete("data", "ns=? AND k=?", new String[] { ns("core"), k });
            if (v == null) continue;
            try {
                JSONObject env = new JSONObject(v), m = env.getJSONObject("data");
                Map<String, Object> a = new LinkedHashMap<>();
                a.put("id", m.optString("id")); a.put("from", env.optString("from")); a.put("body", m.optString("body"));
                out.add(a);
            } catch (org.json.JSONException e) { android.util.Log.w("bus.ports", "an answer on Core's ask port was not JSON", e); /* Log.w records it: https://developer.android.com/reference/android/util/Log */ }
        }
        return out;
    }
    @Override public void pause(long ms) throws InterruptedException { synchronized (BELL) { BELL.wait(ms); } }
}
