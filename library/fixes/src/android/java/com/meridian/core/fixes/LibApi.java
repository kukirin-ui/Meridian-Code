package com.meridian.core.fixes;

import android.content.Context;
import android.os.Bundle;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.mind.AndroidDb;
import meridian.library.mind.Split;
import com.meridian.core.mind.MindApi;

import java.util.LinkedHashMap;
import java.util.Map;

import meridian.kernel.json.Json;
import meridian.library.fixes.FixLibrary;

/**
 * lib.put, lib.search, lib.get, lib.stats in Core (FixLibrary on the Mind's database), the fix library's part of Core's one
 * search (mind.query), and a stored proven fix written into the Knowledge Tree as Core. The old Core LibStore.handle.
 */
public final class LibApi {
    private LibApi() { }
    private static FixLibrary lib;

    public static synchronized FixLibrary lib(Context app) {
        if (lib == null) lib = new FixLibrary(AndroidDb.get(app, Split.FIXES), System::currentTimeMillis);
        return lib;
    }

    public static void install(final Context app) {
        FamilyDataProvider.extend("lib.", (ctx, method, x, caller) -> handle(app, method, x, caller));
        MindApi.addSearch((ctx, q, limit, kinds) -> lib(app).hits(MindApi.mind(app), q, limit, kinds));
    }

    @SuppressWarnings("unchecked")
    static Bundle handle(final Context app, String method, Bundle x, String caller) {
        String v = x == null ? null : x.getString("v"), k = x == null ? null : x.getString("k");
        Map<String, Object> ans;
        try {
            if (caller == null) throw new IllegalArgumentException("not a family app");
            Map<String, Object> a = new LinkedHashMap<>();
            if (!"lib.put".equals(method) && v != null && !v.isEmpty()) {
                Object o = Json.parse(v);
                if (!(o instanceof Map)) throw new IllegalArgumentException("arguments are a JSON object");
                a = (Map<String, Object>) o;
            }
            {
                final FixLibrary l = lib(app);
                if ("lib.put".equals(method)) {
                    /* The gate is rechecked while the fixes writer is held; payload size is UTF-8 bytes. */
                    ans = AndroidDb.get(app, Split.FIXES).write(() -> {
                        String blocked = MindApi.writeGate(method, caller, MindApi.utf8Length(v));
                        return blocked != null ? no("Survival Mode: " + blocked + "; keep it and send it again")
                            : l.put(v, caller, MindApi.storageCritical(), in -> MindApi.mind(app).put(in, "core"));
                    });
                } else if ("lib.search".equals(method)) ans = l.search(a);
                else if ("lib.get".equals(method)) ans = l.get(a.get("id") instanceof String ? (String) a.get("id") : k);
                else if ("lib.stats".equals(method)) ans = l.stats();
                else ans = no("unknown method " + method);
            }
        } catch (IllegalArgumentException e) { ans = no(e.getMessage()); }
        catch (Exception e) { ans = no("the library could not be read: " + e.getMessage()); }
        if ("lib.put".equals(method) && Boolean.TRUE.equals(ans.get("ok"))) MindApi.changed();
        Bundle out = new Bundle(); out.putString("v", Json.json(ans));
        return out;
    }

    static Map<String, Object> no(String why) { Map<String, Object> m = new LinkedHashMap<>(); m.put("ok", false); m.put("why", why); return m; }
}
