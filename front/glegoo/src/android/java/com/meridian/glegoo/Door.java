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
    /** what Meridian itself answers through Core: a translation, or what its library knows */
    Map<String, Object> family(String tool, String args) {
        Bundle b = of("meridian", tool, "read"); b.putString("args", args); Map<String, Object> m = ask("family", b);
        if (m != null) return m;
        m = new LinkedHashMap<>(); m.put("why", "Meridian Core does not answer."); return m;
    }
    /** Meridian's own voice reads it (Core); "" stops it. null, or why not */
    String say(String text) {
        Bundle b = new Bundle(); b.putString("text", text); Map<String, Object> m = ask("say", b);
        return m == null ? "Meridian Core does not answer." : Boolean.TRUE.equals(m.get("ok")) ? null : m.get("why") instanceof String ? (String) m.get("why") : "Meridian's voice is not ready. Set it up in Core, under Aurora.";
    }
    /** what the owner told Aurora to give to GleGoo; "" when there is nothing */
    String handed() { Map<String, Object> m = ask("handed", new Bundle()); return m != null && m.get("text") instanceof String ? (String) m.get("text") : ""; }
    /** kept in Core for the offline apps; mine: it holds something of the owner's own mail, files or messages */
    boolean keep(String title, String text, String from, boolean mine) { Bundle b = new Bundle(); b.putString("title", title); b.putString("text", text); b.putString("from", from); b.putBoolean("mine", mine); Map<String, Object> m = ask("keep", b); return m != null && Boolean.TRUE.equals(m.get("ok")); }
    /** a fall of GleGoo, written down by Core; true when it was */
    boolean fault(String text) { Bundle b = new Bundle(); b.putString("text", text); Map<String, Object> m = ask("fault", b); return m != null && Boolean.TRUE.equals(m.get("ok")); }
    void done(String service, String tool, String kind, long out, long in, String end) { Bundle b = of(service, tool, kind); b.putLong("out", out); b.putLong("in", in); b.putString("end", end); ask("done", b); }
}
