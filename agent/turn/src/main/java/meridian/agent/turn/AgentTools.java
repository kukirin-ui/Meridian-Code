package meridian.agent.turn;

import com.meridian.port.PinnedHttps;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The agent's tools, written in Java from the old shell's smali (agent/AgentTools and its calculator AgentTools$1). What
 * needs the phone (memory preferences, files, NullCloud, Parallel) goes through Phone, given by src/android; the rest
 * is here and tested. Answers and errors are the old words.
 */
public final class AgentTools {
    /** the phone side */
    public interface Phone {
        /** the remembered facts (preferences meridian_chat_memory, key facts), "[]" when none */
        String facts();
        void facts(String json);
        /** ArtifactBuilder.write: the file made */
        File artifact(String kind, String title, String content) throws Exception;
        /** FamilyTools.nullcloud */
        String nullcloud(JSONObject args);
        /** com.meridian.parallel(.private) when installed, else null */
        String parallelTarget();
        /** asks Parallel to run the command (it confirms with the owner) and to answer to request id */
        void askParallel(String target, String id, String command) throws Exception;
        /** the app's package name, whether another package is installed, and whether the network is a VPN */
        String packageName();
        boolean installed(String pkg);
        boolean vpnActive();
    }

    static final long PARALLEL_WAIT_MS = 300000L;

    private final Phone phone; private final FetchAllowlist allow; private final AgentPlan plan; private final WorkLog log;
    private String lastArtifactPath;

    public AgentTools(Phone phone, FetchAllowlist allow, AgentPlan plan, WorkLog log) { this.phone = phone; this.allow = allow; this.plan = plan; this.log = log; }

    public String lastArtifactPath() { return lastArtifactPath; }

    static boolean blank(String s) {
        if (s == null) return true;
        for (int i = 0; i < s.length(); ) { int cp = s.codePointAt(i); if (!Character.isWhitespace(cp)) return false; i += Character.charCount(cp); }
        return true;
    }

    /** one tool call; what it did goes to the work log (first 120 characters) */
    public String run(String name, String argsJson) {
        String out;
        try {
            JSONObject a = new JSONObject(blank(argsJson) ? "{}" : argsJson);
            switch (name) {
                case "update_plan": plan.applyUpdate(a.toString()); out = "Plan updated (" + plan.toJson().length() + " steps)."; break;
                case "get_current_time": { SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss z", Locale.US); f.setTimeZone(TimeZone.getDefault()); out = f.format(new Date()); break; }
                case "calculate": out = calculate(a.optString("expression", a.optString("value", ""))); break;
                case "remember_fact": out = remember(a.optString("fact", a.optString("text", ""))); break;
                case "recall_memories": out = recall(a.optString("query", "")); break;
                case "fetch_url": out = fetch(a.optString("url", "")); break;
                case "create_artifact": out = artifact(a); break;
                case "ask_user": out = "Question for user: " + a.optString("question", a.optString("prompt", "")); break;
                case "nullcloud": out = phone.nullcloud(a); break;
                case "run_on_parallel": out = parallel(a.optString("command", a.optString("cmd", ""))); break;
                default: out = "Unknown tool: " + name;
            }
        } catch (Exception e) {
            String m = e.getMessage() == null ? "tool failed" : e.getMessage();
            log.add(name, "error: " + m);
            return "Tool error: " + m;
        }
        log.add(name, out.length() > 120 ? out.substring(0, 120) + "…" : out);
        return out;
    }

    /* ---------------------------------------------------------------- calculate */

    String calculate(String expr) {
        String e = expr.replaceAll("[^0-9.+\\-*/()\\s]", "");
        if (blank(e)) return "Empty expression.";
        try { return String.valueOf(eval(e)); } catch (Exception x) { return "Could not calculate: ".concat(expr); }
    }

    /** AgentTools$1: + - * / and brackets; spaces only before a sign or bracket, nothing may follow the end */
    static double eval(final String s) {
        return new Object() {
            int pos = -1, ch;
            void next() { ch = ++pos < s.length() ? s.charAt(pos) : -1; }
            boolean eat(int c) { while (ch == ' ') next(); if (ch == c) { next(); return true; } return false; }
            double parse() { next(); double x = expr(); if (pos < s.length()) throw new RuntimeException("bad"); return x; }
            double expr() { double x = term(); while (true) { if (eat('+')) x += term(); else if (eat('-')) x -= term(); else return x; } }
            double term() { double x = factor(); while (true) { if (eat('*')) x *= factor(); else if (eat('/')) x /= factor(); else return x; } }
            double factor() {
                if (eat('+')) return factor();
                if (eat('-')) return -factor();
                int start = pos;
                if (eat('(')) { double x = expr(); eat(')'); return x; }
                while ((ch >= '0' && ch <= '9') || ch == '.') next();
                if (start == pos) throw new RuntimeException("num");
                return Double.parseDouble(s.substring(start, pos));
            }
        }.parse();
    }

    /* ---------------------------------------------------------------- memory */

    String remember(String fact) {
        if (blank(fact)) return "Nothing to remember.";
        try {
            JSONArray a = new JSONArray(phone.facts());
            a.put(new JSONObject().put("text", fact).put("ts", System.currentTimeMillis()));
            while (a.length() > 80) a.remove(0);
            phone.facts(a.toString());
            return "Remembered: " + fact;
        } catch (Exception e) { return "Memory save failed."; }
    }

    /** the newest first, those containing the query (any case), up to about 2,000 characters */
    String recall(String q) {
        try {
            JSONArray a = new JSONArray(phone.facts());
            q = q == null ? "" : q.toLowerCase(Locale.US);
            StringBuilder b = new StringBuilder();
            for (int i = a.length() - 1; i >= 0 && b.length() < 2000; i--) {
                String t = a.getJSONObject(i).optString("text", "");
                if (q.isEmpty() || t.toLowerCase(Locale.US).contains(q)) { if (b.length() > 0) b.append('\n'); b.append("- ").append(t); }
            }
            return b.length() == 0 ? "No matching memories." : b.toString();
        } catch (Exception e) { return "Memory read failed."; }
    }

    /* ---------------------------------------------------------------- fetch_url */

    String fetch(String url) throws Exception {
        if (blank(url)) return "Missing url.";
        if (url.length() > 2048) return "URL is too long.";
        if (!allow.permits(url)) return FetchAllowlist.REFUSAL;
        URL current = java.net.URI.create(url).toURL();
        if (!"https".equalsIgnoreCase(current.getProtocol())) return "fetch_url only supports public HTTPS links.";
        String originalHost = current.getHost();
        for (int hop = 0; hop <= 5; hop++) {
            if (!"https".equalsIgnoreCase(current.getProtocol())) return "fetch_url only supports public HTTPS links.";
            if (!current.getHost().equalsIgnoreCase(originalHost) && !allow.permits(current.toString())) return FetchAllowlist.REFUSAL;
            HttpURLConnection c = PinnedHttps.open(current, 15000, 20000);
            try {
                c.setRequestProperty("User-Agent", "MeridianChat/1.1");
                int code = c.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = c.getHeaderField("Location");
                    if (location == null || hop == 5) return "fetch_url stopped after too many redirects.";
                    URL next = current.toURI().resolve(location).toURL();
                    if (next.toString().length() > 2048) return "fetch_url stopped after too many redirects.";
                    if (!next.getHost().equalsIgnoreCase(originalHost) && !allow.permits(next.toString())) return FetchAllowlist.REFUSAL;
                    current = next;
                    continue;
                }
                java.io.InputStream stream = code >= 400 ? c.getErrorStream() : c.getInputStream();
                StringBuilder b = new StringBuilder();
                if (stream != null) try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    char[] buf = new char[4096]; int n;
                    while (b.length() < 80001 && (n = reader.read(buf, 0, Math.min(buf.length, 80001 - b.length()))) >= 0) {
                        if (n == 0) continue;
                        b.append(buf, 0, n);
                    }
                }
                int end = Math.min(80000, b.length());
                if (end > 0 && end < b.length() && Character.isHighSurrogate(b.charAt(end - 1)) && Character.isLowSurrogate(b.charAt(end))) end--;
                String t = b.substring(0, end).replaceAll("(?is)<script[^>]*>.*?</script>", " ").replaceAll("(?is)<style[^>]*>.*?</style>", " ").replaceAll("(?is)<[^>]+>", " ").replaceAll("\\s+", " ").trim();
                if (t.length() > 12000) {
                    int cut = 12000;
                    if (cut < t.length() && Character.isHighSurrogate(t.charAt(cut - 1)) && Character.isLowSurrogate(t.charAt(cut))) cut--;
                    t = t.substring(0, cut) + "…";
                }
                allow.addUrl(url);
                return "HTTP " + code + " from " + url + "\n" + t;
            } finally { c.disconnect(); }
        }
        return "fetch_url stopped after too many redirects.";
    }

    /* ---------------------------------------------------------------- create_artifact */

    String artifact(JSONObject a) throws Exception {
        String kind = a.optString("kind", a.optString("format", "pdf")), title = a.optString("title", "Meridian artifact"), content = a.optString("content", a.optString("markdown", ""));
        File f = phone.artifact(kind, title, content);
        lastArtifactPath = f.getAbsolutePath();
        return "Created " + kind + " at " + f.getName() + " (" + f.length() + " bytes). Path: " + f.getAbsolutePath();
    }

    /* ---------------------------------------------------------------- run_on_parallel */

    String parallel(String command) {
        if (blank(command)) return "Missing command.";
        String target = phone.parallelTarget();
        if (target == null) return "Parallel is not installed. Install Parallel to run device commands.";
        String id = Long.toString(System.nanoTime(), 36);
        ParallelWait.register(id);
        try { phone.askParallel(target, id, command); }
        catch (Exception e) { ParallelWait.await(id, 0); return "Parallel did not accept the request (update Parallel to a version with family requests)."; }
        ParallelWait.Result r = ParallelWait.await(id, PARALLEL_WAIT_MS);
        if (r == null) return "No answer from Parallel (the user did not run it within 5 minutes, or the turn was stopped).";
        if (r.exit == -1 && r.output.isEmpty()) return "The user cancelled the command in Parallel.";
        StringBuilder b = new StringBuilder("Parallel ran: ").append(r.command.isEmpty() ? command : r.command);
        if (!r.command.isEmpty() && !r.command.equals(command)) b.append(" (edited by the user)");
        return b.append("\nexit code: ").append(r.exit).append("\noutput:\n").append(r.output).toString();
    }
}
