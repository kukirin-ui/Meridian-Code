package com.meridian.core.fixer;

import android.content.Context;
import android.os.Bundle;

import com.meridian.core.data.FamilyDataProvider;

import meridian.fixer.checks.ReadOnlyGuard;

import org.json.JSONObject;

/**
 * fixer.* on Core's provider: the family asks the one read-only guard (ReadOnlyGuard) instead of keeping its own copy.
 *   fixer.readonly {script}  ->  {ok: true, readOnly: true|false}
 *   fixer.candidates, fixer.localize: the Fixer's engine (fixer/template-repair FixerEngine), when Core carries it
 * A page that cannot reach Core treats a command as not read-only (it is then shown for review before it runs).
 */
public final class FixerApi {
    private FixerApi() { }

    public static void install(Context app) {
        FamilyDataProvider.extend("fixer.", (ctx, method, x, caller) -> handle(method, x));
    }

    static Bundle handle(String method, Bundle x) {
        Bundle out = new Bundle();
        out.putString("v", answer(method, x == null ? null : x.getString("v")));
        return out;
    }

    /** the Fixer's engine methods (fixer/template-repair hands them in: candidates, localize); null when Core has none */
    public interface Engine { String answer(String method, String json); }
    private static volatile Engine engine;
    public static void engine(Engine e) { engine = e; }

    static String answer(String method, String json) {
        try {
            Engine e = engine;
            if (!"fixer.readonly".equals(method) && e != null) { String r = e.answer(method, json); if (r != null) return r; }
            if (!"fixer.readonly".equals(method)) return new JSONObject().put("ok", false).put("why", "unknown method " + method).toString();
            String script = json == null ? "" : new JSONObject(json).optString("script", "");
            return new JSONObject().put("ok", true).put("readOnly", ReadOnlyGuard.readOnly(script)).toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"why\":\"could not read the request\"}";
        }
    }
}
