package com.meridian.core;

import android.content.Context;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

import com.meridian.core.mem.CoreGovernor;
import com.meridian.core.mind.MindApi;

/** Heat Guard's page: its change goes the way every app's does (mind.suite), and the answer is the rule as it now stands. */
final class HeatSet {
    private HeatSet() { }

    static String apply(Context c, JSONObject a) throws JSONException {
        Map<String, Object> heat = new LinkedHashMap<>(), safe = new LinkedHashMap<>(), set = new LinkedHashMap<>(), in = new LinkedHashMap<>();
        if (a.has("on")) heat.put("on", a.getBoolean("on"));
        if (a.has("limit")) heat.put("batt", a.getDouble("limit"));
        if (a.has("wait")) heat.put("holdMin", a.getDouble("wait"));
        if (a.has("cool")) safe.put("batt", a.getDouble("cool"));
        if (!heat.isEmpty()) set.put("heat", heat);
        if (!safe.isEmpty()) set.put("safe", safe);
        if (a.has("work") && a.has("own")) { Map<String, Object> own = new LinkedHashMap<>(); own.put(a.getString("work"), a.getDouble("own")); set.put("own", own); }
        in.put("set", set);
        Map<String, Object> r = MindApi.core(c, "mind.suite", in);
        if (!Boolean.TRUE.equals(r.get("ok"))) return new JSONObject().put("ok", false).put("why", r.get("why") == null ? "Core did not keep the change." : String.valueOf(r.get("why"))).toString();
        return meridian.kernel.json.Json.json(CoreGovernor.heat().state(System.currentTimeMillis()));
    }
}
