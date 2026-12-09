package com.meridian.core.engine;

import android.content.Context;
import android.os.Bundle;

import com.meridian.core.data.FamilyDataProvider;

import meridian.engine.router.Ask;

/** engine.* : the page asks, the station that owns the rule answers. */
public final class EngineApi {
    private EngineApi() { }

    public static void install(Context app) {
        FamilyDataProvider.extend("engine.", (ctx, method, x, caller) -> handle(method, x));
        if (app != null) new Thread(() -> { try { Ask.found(); } catch (Throwable t) { } }, "meridian-engine").start();
    }

    static Bundle handle(String method, Bundle x) {
        String v = x == null ? null : x.getString("v");
        Bundle out = new Bundle();
        out.putString("v", Ask.answer(method, v == null ? "{}" : v));
        return out;
    }
}
