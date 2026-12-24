package com.meridian.core.settings;

import android.content.Context;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.mind.MindApi;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

import meridian.core.settings.Suite;
import meridian.core.settings.Switches;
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

    /** Persist only the VPN service's observed state; a UI preference is never proof that the tunnel is active. */
    public static synchronized void setHardOffline(Context context, boolean running) {
        Context app = context.getApplicationContext();
        Suite.State s = state(app);
        if (s.netHard == running) return;
        s.netHard = running;
        s.at = System.currentTimeMillis();
        String json = Suite.json(s);
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("v", json).apply();
        FamilyDataProvider.publish(app, "prm.suite", json);
        try {
            MindApi.recorder().record("suite.set", "core", "suite", "internet hard " + (running ? "on" : "off"),
                "observed Android VPN service state");
        } catch (Throwable failure) {
            android.util.Log.w("core.settings", "the VPN state changed but its ledger record could not be written", failure);
        }
    }

    /** Stores and publishes the owner's change, records it, and tells whoever keeps something in step with it. */
    private static void save(Context app, Suite.State s, String who, String what) {
        s.at = System.currentTimeMillis();
        String json = Suite.json(s);
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("v", json).apply();
        MindApi.recorder().record("suite.set", who, "suite", what, "the owner's change");
        FamilyDataProvider.publish(app, "prm.suite", json);
        for (Consumer<Suite.State> f : CHANGED) try { f.accept(s); } catch (RuntimeException e) { android.util.Log.w("core.settings", "a listener did not take the change", e); }
    }

    private static final List<Consumer<Suite.State>> CHANGED = new CopyOnWriteArrayList<>();
    /** f hears every change of the settings after it is stored */
    public static void onChange(Consumer<Suite.State> f) { CHANGED.add(f); }

    /** One switch by its name (Switches), on the owner's word: null when done, else why not. */
    public static String turn(Context context, String id, boolean on, String who) {
        synchronized (SettingsApi.class) {
            Context app = context.getApplicationContext();
            Suite.State s = state(app);
            String why = Switches.set(s, id, on);
            if (why != null) return why;
            if (Switches.on(state(app), id) == on) return null;
            String blocked = MindApi.writeGate("mind.suite", who, 64);
            if (blocked != null) return blocked;
            save(app, s, who, id + (on ? " on" : " off"));
            return null;
        }
    }

    public static void install(final Context app) {
        FamilyDataProvider.publish(app, "prm.suite", Suite.json(state(app)));
        MindApi.addWrite("mind.suite", (c, in, who) -> {
            synchronized (SettingsApi.class) {
            String blocked = MindApi.writeGate("mind.suite", who, MindApi.utf8Length(Json.json(in)));
            if (blocked != null) throw new IllegalStateException(blocked);
            Suite.State s = state(app);
            if (in.get("set") instanceof Map) {
                @SuppressWarnings("unchecked") Map<String, Object> set = (Map<String, Object>) in.get("set");
                if (set.get("net") instanceof Map && ((Map<String, Object>) set.get("net")).containsKey("hard")) {
                    throw new IllegalArgumentException("hard offline is controlled by Core's Android VPN consent and service lifecycle");
                }
                List<String> what = new ArrayList<>(), errs = Suite.change(s, set, who, what);
                if (!errs.isEmpty()) throw new IllegalArgumentException(String.join("; ", errs));
                if (!what.isEmpty()) save(app, s, who, String.join(", ", what));
            }
            @SuppressWarnings("unchecked") Map<String, Object> out = (Map<String, Object>) Json.parse(Suite.json(s));
            out.put("ok", true);
            return out;
            }
        });
    }
}
