package com.meridian.core.pulse;

import android.content.Context;

import com.meridian.core.data.FamilyDataProvider;

import java.util.LinkedHashMap;
import java.util.Map;

import meridian.checks.pulse.Pulse;

/**
 * Core's own stations' beats on the keyed port tlm.beat (one entry per station): Pulse decides what to write, this keeps it on
 * the port so Health, Core's page and the apps read the same beat. The old Core Beat.mark and Beat.off.
 */
public final class Beats implements Pulse.Store {
    private final Context c;
    private Beats(Context c) { this.c = c.getApplicationContext(); }

    @Override public Pulse.Beat get(String id) { String d = FamilyDataProvider.portData(c, "tlm.beat", id); return d == null ? null : Pulse.parse(d); }
    @Override public void put(Pulse.Beat b) { FamilyDataProvider.publish(c, "tlm.beat", b.id, Pulse.json(b)); }
    @Override public Map<String, Pulse.Beat> all() {
        Map<String, Pulse.Beat> out = new LinkedHashMap<>();
        for (String env : FamilyDataProvider.values(c, "port.tlm.beat")) {
            try {
                Object d = ((Map<?, ?>) meridian.kernel.json.Json.parse(env)).get("data");
                Pulse.Beat b = d == null ? null : Pulse.parse(meridian.kernel.json.Json.json(d));
                if (b != null) out.put(b.id, b);
            } catch (RuntimeException ignored) { android.util.Log.w("care.survival", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        return out;
    }

    /** A station of Core ran. ok: it ended well; ms: how long; note: what it did (short); err: why it failed (null when ok). */
    public static void mark(Context c, String id, boolean ok, long ms, String note, String err) {
        try { new Pulse(new Beats(c), System::currentTimeMillis).mark(id, ok, ms, note, err); }
        catch (Throwable t) { android.util.Log.w("MeridianBeat", "no beat for " + id, t); }
    }

    /** The owner switched a station off (or on again): Health then says it is off, not that it is late. */
    public static void off(Context c, String id, boolean off) {
        try { new Pulse(new Beats(c), System::currentTimeMillis).off(id, off); }
        catch (Throwable t) { android.util.Log.w("MeridianBeat", "no beat for " + id, t); }
    }
}
