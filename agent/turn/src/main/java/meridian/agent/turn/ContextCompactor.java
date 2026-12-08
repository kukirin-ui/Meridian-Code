package meridian.agent.turn;

import org.json.JSONArray;
import org.json.JSONObject;

/** Old tool results shortened when the messages grow too long, written in Java from the old shell's smali (agent/ContextCompactor). */
public final class ContextCompactor {
    private ContextCompactor() { }

    /** past maxChars, every tool message but the last six messages keeps its first 240 characters */
    public static JSONArray compact(JSONArray msgs, int maxChars) {
        if (msgs == null) return new JSONArray();
        if (msgs.toString().length() <= maxChars) return msgs;
        try {
            JSONArray out = new JSONArray();
            for (int i = 0; i < msgs.length(); i++) {
                JSONObject m = msgs.getJSONObject(i);
                if ("tool".equals(m.optString("role", "")) && i < msgs.length() - 6) {
                    JSONObject c = new JSONObject().put("role", "tool").put("tool_call_id", m.optString("tool_call_id", ""));
                    String t = m.optString("content", "");
                    if (t.length() > 240) t = t.substring(0, 240) + "…[compacted]";
                    out.put(c.put("content", t));
                } else out.put(m);
            }
            return out;
        } catch (Exception e) { return msgs; }
    }
}
