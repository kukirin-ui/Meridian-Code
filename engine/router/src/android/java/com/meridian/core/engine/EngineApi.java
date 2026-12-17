package com.meridian.core.engine;

import android.os.Bundle;


import meridian.engine.router.Ask;
import java.util.concurrent.atomic.AtomicBoolean;

/** engine.* : the page asks, the station that owns the rule answers. */
public final class EngineApi {
    private EngineApi() { }

    private static final AtomicBoolean WARMING = new AtomicBoolean(false);
    private static final AtomicBoolean WARMED = new AtomicBoolean(false);

    /** Core's composition root owns FamilyDataProvider registration; Router only warms and answers engine.* calls. */
    public static void warm() {
        if (WARMED.get() || !WARMING.compareAndSet(false, true)) return;
        Thread worker = new Thread(() -> {
            try { Ask.warm(); WARMED.set(true); }
            catch (Throwable t) { android.util.Log.w("engine.router", "the engine was not warmed", t); }
            finally { WARMING.set(false); }
        }, "meridian-engine");
        worker.setDaemon(true);
        try { worker.start(); }
        catch (RuntimeException e) { WARMING.set(false); throw e; }
    }

    public static Bundle handle(String method, Bundle x) {
        String v = x == null ? null : x.getString("v");
        Bundle out = new Bundle();
        out.putString("v", Ask.answer(method, v == null ? "{}" : v));
        return out;
    }
}
