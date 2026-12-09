// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Constitution.java, whole file (lines 1-119)
package com.meridian.core.mind;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * 3.0.00: the Meridian Constitution, read from Core's own APK (assets/constitution.json, copied from docs/constitution.json
 * at build time). Read-only at run time: the only switch here is the owner's Suspend autonomy (rule C5), which is part of the
 * Constitution, not a change to it.
 *
 * permit(action, proof): the gate for a consequential action (rule C4). Suspended: refused. Missing proof parts: refused
 * (the action stays a proposal). Every refusal is a Trust Ledger record naming the rule.
 */
public final class Constitution {
    private Constitution() { }

    private static JSONObject doc;
    private static String hash = "";
    static final String STORE = "meridian-constitution";

    static synchronized JSONObject doc(Context c) {
        if (doc != null) return doc;
        try (InputStream in = c.getAssets().open("constitution.json")) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            String s = new String(b.toByteArray(), StandardCharsets.UTF_8);
            doc = new JSONObject(s);
            hash = Mind.sha256(s);
        } catch (Throwable t) {
            /* no file in this build: the rules still hold in code; the state says the Constitution could not be read */
            doc = new JSONObject();
            hash = "";
        }
        return doc;
    }

    public static synchronized int version(Context c) { return doc(c).optInt("version", 0); }
    public static synchronized String hash(Context c) { doc(c); return hash; }

    public static boolean suspended(Context c) { return prefs(c).getBoolean("suspended", false); }

    /** Rule C5: the owner suspends or resumes all autonomous activity. Recorded in the Trust Ledger. */
    public static void suspend(Context c, boolean on) {
        prefs(c).edit().putBoolean("suspended", on).apply();
        try { synchronized (Mind.class) { Mind.db(c); Mind.ledger("constitution.C5", "owner", "autonomy", on ? "suspended" : "resumed", "by the owner on Core's page"); } } catch (Throwable ignored) { }
        Health.publish(c);
    }

    /** Whether an action is consequential under rule C4. */
    public static boolean consequential(Context c, String action) {
        JSONArray rules = doc(c).optJSONArray("rules");
        for (int i = 0; rules != null && i < rules.length(); i++) {
            JSONObject r = rules.optJSONObject(i);
            JSONArray list = r == null ? null : r.optJSONArray("consequential");
            for (int j = 0; list != null && j < list.length(); j++) if (action.equals(list.optString(j))) return true;
        }
        /* without the file, the actions the code knows as consequential stay consequential */
        return action.startsWith("care.files") || action.startsWith("helper.") || action.startsWith("forge.") || action.startsWith("device.") || action.equals("library.backup");
    }

    /**
     * The gate. null = permitted; else the reason, already recorded in the Trust Ledger. proof: the eight parts (Kernel.Proof);
     * may be null for an action that is not consequential.
     */
    public static String permit(Context c, String actor, String action, JSONObject proof) {
        String why = null, rule = null;
        if (suspended(c)) { why = "the owner has suspended autonomous activity"; rule = "C5"; }
        else if (consequential(c, action)) {
            List<String> miss = Kernel.Proof.missing(toMap(proof));
            if (!miss.isEmpty()) { why = "the proof is missing " + String.join(", ", miss); rule = "C4"; }
        }
        if (why != null) {
            try { synchronized (Mind.class) { Mind.db(c); Mind.ledger("constitution." + rule, actor, action, "refused", why); } } catch (Throwable ignored) { }
        }
        return why;
    }

    /** The rules for Core's page: id, rule, what enforces it. */
    public static JSONObject summary(Context c) {
        try {
            JSONObject d = doc(c);
            return new JSONObject().put("version", d.optInt("version", 0)).put("hash", hash).put("suspended", suspended(c))
                .put("rules", d.optJSONArray("rules") == null ? new JSONArray() : d.optJSONArray("rules"));
        } catch (Throwable t) { return new JSONObject(); }
    }

    static Map<String, Object> toMap(JSONObject o) {
        Map<String, Object> m = new HashMap<>();
        if (o == null) return m;
        Iterator<String> k = o.keys();
        while (k.hasNext()) {
            String key = k.next();
            Object v = o.opt(key);
            if (v instanceof JSONArray) {
                List<Object> l = new ArrayList<>();
                for (int i = 0; i < ((JSONArray) v).length(); i++) l.add(((JSONArray) v).opt(i));
                v = l;
            }
            m.put(key, v == JSONObject.NULL ? null : v);
        }
        return m;
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE); }
}
