// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.settings;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Map;

import meridian.core.settings.FamilyPrefsShape;

/**
 * Single source of shared settings for the Meridian family.
 * Accent colour is per-app and is NOT stored here.
 *
 * Shared keys consumed by family apps: theme, lang, motion, haptics, notices, refresh and vpnOnly (the canonical list is FamilyPrefsShape.KEYS).
 */
public final class FamilyPrefs {
    public static final String AUTHORITY = FamilyPrefsShape.AUTHORITY;
    public static final String PATH = FamilyPrefsShape.PATH;
    public static final String COL_JSON = "json";
    public static final String COL_TS = "ts";
    public static final String ACTION_CHANGED = FamilyPrefsShape.ACTION_CHANGED;
    public static final String EXTRA_FROM = "from";
    public static final String PERMISSION_FAMILY = FamilyPrefsShape.PERMISSION;
    public static final String PERMISSION_CORE = "com.meridian.permission.CORE";

    /** Keys family apps sync. The list lives once, in FamilyPrefsShape. */
    public static final String[] SHARED_KEYS = FamilyPrefsShape.KEYS;

    private static final String STORE = "familyprefs";
    private final SharedPreferences sp;
    private final Context app;

    public FamilyPrefs(@NonNull Context context) {
        this.app = context.getApplicationContext();
        this.sp = app.getSharedPreferences(STORE, Context.MODE_PRIVATE);
    }

    @NonNull
    public synchronized String json() {
        String j = sp.getString(COL_JSON, null);
        return j == null ? defaultJson() : j;
    }

    public synchronized long ts() {
        return sp.getLong(COL_TS, 0L);
    }

    public synchronized void put(@NonNull String json, long ts) {
        // Store booleans / short strings. Family clients still filter to SHARED_KEYS
        // on read; Core may keep extras (textSize, highContrast) in the same blob.
        // Merge: a family app sends only the keys it knows, so keys it does not send
        // (Core's textSize, highContrast, the shared vpnOnly) keep their current value.
        JSONObject out = sanitize(sp.getString(COL_JSON, defaultJson()));
        JSONObject in = sanitize(json);
        for (java.util.Iterator<String> it = in.keys(); it.hasNext(); ) {
            String k = it.next();
            try { out.put(k, in.get(k)); } catch (JSONException ignored) { android.util.Log.w("core.settings", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        sp.edit().putString(COL_JSON, out.toString()).putLong(COL_TS, ts).apply();
        Intent i = new Intent(ACTION_CHANGED);
        i.putExtra(EXTRA_FROM, "com.meridian.core");
        app.sendBroadcast(i, PERMISSION_FAMILY);
    }

    @NonNull
    static JSONObject sanitize(String raw) {
        JSONObject out = new JSONObject();
        try {
            JSONObject in = new JSONObject(raw == null ? "{}" : raw);
            java.util.Iterator<String> it = in.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (k.startsWith("_")) continue;
                Object v = in.opt(k);
                if (v instanceof Boolean) out.put(k, v);
                else if (v instanceof String && ((String) v).length() <= 64) out.put(k, v);
            }
        } catch (JSONException ignored) { android.util.Log.w("core.settings", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return out;
    }

    /** Keep only shared keys with plain values (the rule is FamilyPrefsShape.filter). */
    @NonNull
    public static JSONObject filter(String raw) {
        JSONObject out = new JSONObject();
        try {
            for (Map.Entry<String, Object> e : FamilyPrefsShape.filter(raw).entrySet()) out.put(e.getKey(), e.getValue());
        } catch (JSONException ignored) { android.util.Log.w("core.settings", "a value was not read", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return out;
    }

    @NonNull
    private static String defaultJson() {
        JSONObject o = new JSONObject();
        try {
            for (Map.Entry<String, Object> e : FamilyPrefsShape.defaults().entrySet()) o.put(e.getKey(), e.getValue());
            return o.toString();
        } catch (JSONException e) {
            return "{}";
        }
    }
}
