package com.meridian.glegoo;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;

import java.util.LinkedHashMap;
import java.util.Map;

import meridian.kernel.json.Json;

/** GleGoo's only way into Meridian: Core's door for Google (core/google GoogleDoor). Without Core's answer nothing goes out. */
final class Door {
    private static final Uri AT = Uri.parse("content://com.meridian.core.google");
    private final Context c;
    Door(Context c) { this.c = c; }

    @SuppressWarnings("unchecked")
    private Map<String, Object> ask(String method, Bundle in) {
        try {
            Bundle b = c.getContentResolver().call(AT, method, null, in);
            Object o = b == null ? null : Json.parse(b.getString("json", ""));
            return o instanceof Map ? (Map<String, Object>) o : null;
        } catch (RuntimeException e) { android.util.Log.w("glegoo", "Core did not answer", e); return null; }
    }
    private static Bundle of(String service, String tool, String kind) { Bundle b = new Bundle(); b.putString("service", service); b.putString("tool", tool); b.putString("kind", kind); return b; }

    /** Core's rules and its internet switch; null when Core is not there */
    Map<String, Object> state() { return ask("state", null); }
    Map<String, Object> may(String service, String tool, String kind) {
        Map<String, Object> m = ask("may", of(service, tool, kind));
        if (m != null) return m;
        m = new LinkedHashMap<>(); m.put("answer", "no"); m.put("why", "Meridian Core does not answer. GleGoo sends nothing without it."); return m;
    }
    void done(String service, String tool, String kind, long out, long in, String end) { Bundle b = of(service, tool, kind); b.putLong("out", out); b.putLong("in", in); b.putString("end", end); ask("done", b); }
}
