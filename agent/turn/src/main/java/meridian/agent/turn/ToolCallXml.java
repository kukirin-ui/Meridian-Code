package meridian.agent.turn;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Tool calls a model wrote as text instead of real tool calls, written in Java from the old Chat shell's smali
 * (agent/ToolCallXml): &lt;tool_call&gt;-style tags (tools, tool_call, tool, function) with JSON or &lt;name&gt; and
 * &lt;arguments&gt;, &lt;function=name&gt;, Qwen's ✿FUNCTION✿ form, fenced JSON, and bare JSON objects naming a known
 * tool; duplicates dropped. scrubToolBlocks takes them out of the text the owner sees.
 */
public final class ToolCallXml {
    private ToolCallXml() { }

    public static final class ParsedToolCall {
        public final String id, name, arguments;
        public ParsedToolCall(String id, String name, String arguments) { this.id = id; this.name = name; this.arguments = arguments == null ? "{}" : arguments; }
    }

    private static final String[] OPEN_TAGS = { "tools", "tool_call", "tool", "function" };
    private static final Pattern FENCE = Pattern.compile("```(?:json|tool|tool_call|function)?\\s*(\\{[\\s\\S]*?\\})\\s*```", Pattern.CASE_INSENSITIVE);
    private static final Pattern FUNCTION_EQ = Pattern.compile("<function\\s*=\\s*([a-zA-Z0-9_]+)>([\\s\\S]*?)</function>", Pattern.CASE_INSENSITIVE);
    private static final Pattern QWEN = Pattern.compile("\u273fFUNCTION\u273f\\s*([a-zA-Z0-9_]+)\\s*\u273fARGS\u273f\\s*(\\{[\\s\\S]*?\\})(?:\\s*\u273f|$)", Pattern.CASE_INSENSITIVE);
    private static final Set<String> KNOWN;
    static {
        Set<String> s = new HashSet<>(12);
        for (String n : new String[] { "update_plan", "calculate", "get_current_time", "fetch_url", "create_artifact", "remember_fact", "recall_memories", "ask_user", "run_on_parallel", "nullcloud", "parallel_search", "search_past_chats" })
            if (!s.add(n)) throw new IllegalArgumentException("duplicate element: " + n);
        KNOWN = Collections.unmodifiableSet(s);
    }

    public static List<ParsedToolCall> parseToolCallXml(String s) {
        List<ParsedToolCall> found = new ArrayList<>();
        if (s == null || s.isEmpty()) return found;
        for (String tag : OPEN_TAGS) {
            int from = 0;
            while (true) {
                int at = s.indexOf("<" + tag, from);
                if (at < 0) break;
                String closeTag = "</" + tag + ">";
                int close = s.indexOf(closeTag, at);
                if (close < 0) break;
                int gt = s.indexOf('>', at);
                if (gt < 0 || gt >= close) { from = at + tag.length() + 1; continue; }
                ParsedToolCall c = parseBody(s.substring(at, gt + 1), s.substring(gt + 1, close).trim());
                if (c != null) found.add(c);
                from = close + closeTag.length();
            }
        }
        Matcher m = FUNCTION_EQ.matcher(s);
        while (m.find()) {
            String name = m.group(1).trim(), args = m.group(2).trim();
            if (name.isEmpty()) continue;
            found.add(new ParsedToolCall("xml_" + name.hashCode(), name, normalizeArgs(args)));
        }
        m = QWEN.matcher(s);
        while (m.find()) {
            String name = m.group(1).trim(), args = m.group(2).trim();
            if (name.isEmpty()) continue;
            found.add(new ParsedToolCall("xml_" + name.hashCode(), name, normalizeArgs(args)));
        }
        m = FENCE.matcher(s);
        while (m.find()) { ParsedToolCall c = fromJson(m.group(1)); if (c != null) found.add(c); }
        recoverBare(s, found);
        Set<String> seen = new LinkedHashSet<>(); List<ParsedToolCall> out = new ArrayList<>();
        for (ParsedToolCall c : found) if (seen.add(c.name + "\u0000" + c.arguments)) out.add(c);
        return out;
    }

    public static String scrubToolBlocks(String s) {
        if (s == null || s.isEmpty()) return s == null ? "" : s;
        for (String tag : OPEN_TAGS) if (s.contains("<" + tag)) { s = scrubTagged(s); break; }
        Matcher m = FENCE.matcher(s); StringBuffer b = new StringBuffer();
        while (m.find()) m.appendReplacement(b, fromJson(m.group(1)) != null ? "" : Matcher.quoteReplacement(m.group(0)));
        m.appendTail(b);
        s = b.toString();
        s = FUNCTION_EQ.matcher(s).replaceAll("");
        s = QWEN.matcher(s).replaceAll("");
        s = s.replace("\u273fFUNCTION\u273f", "").replace("\u273fARGS\u273f", "");
        return s.replaceAll("(\\r?\\n\\s*){3,}", "\n\n").trim();
    }

    /** every tagged block out; an opened block that never closes takes the rest of the text with it */
    private static String scrubTagged(String s) {
        StringBuilder b = new StringBuilder(s.length()); int pos = 0;
        while (pos < s.length()) {
            int first = -1; String tag = null;
            for (String t : OPEN_TAGS) { int i = s.indexOf("<" + t, pos); if (i >= 0 && (first < 0 || i < first)) { tag = t; first = i; } }
            if (tag == null) { b.append(s, pos, s.length()); break; }
            b.append(s, pos, first);
            String closeTag = "</" + tag + ">";
            int close = s.indexOf(closeTag, first);
            if (close < 0) break;
            pos = close + closeTag.length();
        }
        return b.toString();
    }

    private static ParsedToolCall parseBody(String head, String body) {
        if (body.isEmpty()) {
            String name = extractNameAttribute(head);
            return name == null ? null : new ParsedToolCall("xml_" + name.hashCode(), name, "{}");
        }
        ParsedToolCall c = fromJson(body);
        if (c != null) return c;
        String name = extractNameAttribute(head);
        if (name != null) return new ParsedToolCall("xml_" + name.hashCode(), name, normalizeArgs(body));
        Matcher n = Pattern.compile("<name>\\s*([^<]+)\\s*</name>", Pattern.CASE_INSENSITIVE).matcher(body);
        Matcher a = Pattern.compile("<arguments?>\\s*([\\s\\S]*?)\\s*</arguments?>", Pattern.CASE_INSENSITIVE).matcher(body);
        if (!n.find()) return null;
        String nm = n.group(1).trim(), args = "{}";
        if (a.find()) args = a.group(1).trim();
        return new ParsedToolCall("xml_" + nm.hashCode(), nm, normalizeArgs(args));
    }

    private static ParsedToolCall fromJson(String s) {
        try {
            JSONObject o = new JSONObject(s.trim());
            String name = o.optString("name", o.optString("tool", ""));
            if (name.isEmpty()) return null;
            Object args = o.has("arguments") ? o.get("arguments") : o.opt("parameters");
            String a = args == null ? "{}" : args instanceof String ? (String) args : args.toString();
            return new ParsedToolCall("json_" + name.hashCode(), name, normalizeArgs(a));
        } catch (Exception e) { return null; }
    }

    private static String extractNameAttribute(String head) {
        Matcher m = Pattern.compile("name\\s*=\\s*[\"']([^\"']+)[\"']", Pattern.CASE_INSENSITIVE).matcher(head);
        return m.find() ? m.group(1).trim() : null;
    }

    /** a JSON object as it is, any other non-blank text as {"value": text}, blank as {} */
    private static String normalizeArgs(String s) {
        if (s == null) return "{}";
        for (int i = 0; i < s.length(); ) {
            int cp = s.codePointAt(i);
            if (!Character.isWhitespace(cp)) {
                s = s.trim();
                if (s.startsWith("{")) return s;
                try { return new JSONObject().put("value", s).toString(); } catch (Exception e) { return "{}"; }
            }
            i += Character.charCount(cp);
        }
        return "{}";
    }

    private static void recoverBare(String s, List<ParsedToolCall> out) {
        int i = 0;
        while (i < s.length()) {
            i = s.indexOf('{', i);
            if (i < 0) return;
            int end = findJsonEnd(s, i);
            if (end < 0) return;
            end++;
            ParsedToolCall c = fromJson(s.substring(i, end));
            if (c != null && KNOWN.contains(c.name.toLowerCase(Locale.US))) out.add(c);
            i = end;
        }
    }

    private static int findJsonEnd(String s, int i) {
        boolean inStr = false; char prev = 0; int depth = 0;
        for (; i < s.length(); i++) {
            char c = s.charAt(i);
            if (inStr) { if (c == '"' && prev != '\\') inStr = false; }
            else if (c == '"') inStr = true;
            else if (c == '{') depth++;
            else if (c == '}') { depth--; if (depth == 0) return i; }
            prev = c;
        }
        return -1;
    }
}
