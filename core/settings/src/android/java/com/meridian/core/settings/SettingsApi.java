package com.meridian.core.settings;

import android.content.Context;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.mind.MindApi;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import meridian.core.settings.Suite;
import meridian.kernel.json.Json;

/**
 * The owner's family settings in Core: kept in Core's preferences, published on prm.suite (always, so every app reads the
 * same values, the defaults included), changed by any family app with mind.suite {set:{...}} (the owner's tap in that app):
 * nothing is stored when any part is refused; every change is a Trust Ledger record. The old Core Mind's suite part.
 */
public final class SettingsApi {
    private SettingsApi() { }
    static final String PREFS = "meridian-suite";

    public static Suite.State state(Context c) { return Suite.read(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("v", null)); }

    /** Core's own request to url: loopback always, the internet only while the owner allows it */
    public static boolean netAllowed(Context c, String url) { return Suite.netAllowed(state(c), url); }

    public static void install(final Context app) {
        FamilyDataProvider.publish(app, "prm.suite", Suite.json(state(app)));
        MindApi.addWrite("mind.suite", (c, in, who) -> {
            synchronized (SettingsApi.class) {
            String blocked = MindApi.writeGate("mind.suite", who, MindApi.utf8Length(Json.json(in)));
            if (blocked != null) throw new IllegalStateException(blocked);
            Suite.State s = state(app);
            if (in.get("set") instanceof Map) {
                @SuppressWarnings("unchecked") Map<String, Object> set = (Map<String, Object>) in.get("set");
                List<String> what = new ArrayList<>(), errs = Suite.change(s, set, who, what);
                if (!errs.isEmpty()) throw new IllegalArgumentException(String.join("; ", errs));
                if (!what.isEmpty()) {
                    s.at = System.currentTimeMillis();
                    String json = Suite.json(s);
                    app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("v", json).apply();
                    MindApi.recorder().record("suite.set", who, "suite", String.join(", ", what), "the owner's change");
                    FamilyDataProvider.publish(app, "prm.suite", json);
                }
            }
            @SuppressWarnings("unchecked") Map<String, Object> out = (Map<String, Object>) Json.parse(Suite.json(s));
            out.put("ok", true);
            return out;
            }
        });
    }
}
