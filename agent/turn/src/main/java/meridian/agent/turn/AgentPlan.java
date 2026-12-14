package meridian.agent.turn;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** The turn's plan the model keeps with update_plan, written in Java from the old shell's smali (agent/AgentPlan, Step). */
public final class AgentPlan {
    public static final class Step { public String id, title, status; }

    private final List<Step> steps = new ArrayList<>();

    /** {"steps":[{id?, title|text, status?}...]} replaces the plan; {"mark":{"id", "status"="done"}} marks the first step with that id */
    public synchronized void applyUpdate(String json) {
        try {
            JSONObject o = new JSONObject(json == null ? "{}" : json);
            if (o.has("steps")) {
                steps.clear();
                JSONArray a = o.getJSONArray("steps");
                for (int i = 0; i < a.length(); i++) {
                    JSONObject s = a.optJSONObject(i);
                    if (s == null) continue;
                    Step st = new Step();
                    st.id = s.optString("id", "s" + i);
                    st.title = s.optString("title", s.optString("text", "Step " + (i + 1)));
                    st.status = s.optString("status", "pending");
                    steps.add(st);
                }
            }
            if (o.has("mark")) {
                String id = o.getJSONObject("mark").optString("id", ""), status = o.getJSONObject("mark").optString("status", "done");
                for (Step s : steps) if (id.equals(s.id)) { s.status = status; break; }
            }
        } catch (Exception e) { java.util.logging.Logger.getLogger("agent.turn").log(java.util.logging.Level.WARNING, "a stored record was not JSON", e); /* Logger.warning records the failure; this module is plain Java, with no android.util.Log. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ }
    }

    public synchronized JSONArray toJson() {
        JSONArray a = new JSONArray();
        try { for (Step s : steps) a.put(new JSONObject().put("id", s.id).put("title", s.title).put("status", s.status)); } catch (Exception e) { java.util.logging.Logger.getLogger("agent.turn").log(java.util.logging.Level.WARNING, "a field was not written", e); /* Logger.warning records the failure; this module is plain Java, with no android.util.Log. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ }
        return a;
    }
}
