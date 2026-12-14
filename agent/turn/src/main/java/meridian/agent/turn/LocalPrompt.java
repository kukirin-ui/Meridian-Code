package meridian.agent.turn;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The chat for a local model with tools written into the prompt (Qwen's &lt;tools&gt; and &lt;tool_call&gt; form), written in
 * Java from the old shell's smali (agent/LocalPrompt).
 */
public final class LocalPrompt {
    private LocalPrompt() { }

    public static final String STOP = "</tool_call>";

    /** [role, text] pairs: the system text first; tool results and later system notes join the user turn before them */
    public static List<String[]> toChat(JSONArray msgs, String system) {
        List<String[]> out = new ArrayList<>();
        out.add(new String[] { "system", system });
        for (int i = 0; i < msgs.length(); i++) {
            JSONObject m = msgs.optJSONObject(i);
            if (m == null) continue;
            String role = m.optString("role", "user"), content = m.optString("content", "");
            switch (role) {
                case "system":
                    if (i != 0) appendUser(out, "(System note) " + content);
                    break;
                case "tool":
                    appendUser(out, "<tool_response>\n" + content + "\n</tool_response>");
                    break;
                case "assistant": {
                    StringBuilder b = new StringBuilder(content == null ? "" : content.trim());
                    JSONArray calls = m.optJSONArray("tool_calls");
                    if (calls != null) for (int j = 0; j < calls.length(); j++) {
                        JSONObject f = calls.optJSONObject(j) == null ? null : calls.optJSONObject(j).optJSONObject("function");
                        if (f == null) continue;
                        Object args = parseArgs(f.optString("arguments", "{}"));
                        JSONObject c = new JSONObject();
                        try { c.put("name", f.optString("name")).put("arguments", args); } catch (Exception e) { java.util.logging.Logger.getLogger("agent.turn").log(java.util.logging.Level.WARNING, "a field was not written", e); /* Logger.warning records the failure; this module is plain Java, with no android.util.Log. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */ }
                        if (b.length() > 0) b.append('\n');
                        b.append("<tool_call>\n").append(c).append("\n</tool_call>");
                    }
                    out.add(new String[] { "assistant", b.toString() });
                    break;
                }
                default: appendUser(out, content);
            }
        }
        return out;
    }

    private static void appendUser(List<String[]> out, String text) {
        String[] last = out.get(out.size() - 1);
        if ("user".equals(last[0])) last[1] = last[1] + "\n" + text;
        else out.add(new String[] { "user", text });
    }

    private static Object parseArgs(String s) { try { return new JSONObject(s); } catch (Exception e) { return new JSONObject(); } }

    public static String toolBlock(JSONArray tools) {
        StringBuilder b = new StringBuilder("\n\n# Tools\n\nYou may call one or more functions to assist with the user query.\n\nYou are provided with function signatures within <tools></tools> XML tags:\n<tools>\n");
        for (int i = 0; i < tools.length(); i++) b.append(tools.optJSONObject(i)).append('\n');
        b.append("</tools>\n\nFor each function call, return a json object with function name and arguments within <tool_call></tool_call> XML tags:\n<tool_call>\n{\"name\": <function-name>, \"arguments\": <args-json-object>}\n</tool_call>\nCall a tool only when it is needed. When you have the answer, reply to the user in plain text.");
        return b.toString();
    }

    public static String visible(String s) { return ToolCallXml.scrubToolBlocks(s == null ? "" : s).trim(); }
}
