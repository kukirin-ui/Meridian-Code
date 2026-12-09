package meridian.library.learnexport;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import meridian.kernel.json.Json;

/**
 * What the family learned in use goes to the training data every day, without the owner: only work that may train an
 * adapter (VERIFIED work with a passed result, or the teacher's judged answer), never the owner's own words (Chat's and
 * NullCloud's episodes stay on the phone), one chat-format JSONL row per episode, grouped by adapter slot. After Termux
 * merged them (tools/learn_daily.sh), its "ready <slot> <rows>" lines become one quiet notice. The old Core LearnExport's rules.
 */
public final class LearnRows {
    private LearnRows() { }

    static final Pattern READY = Pattern.compile("(?m)^ready ([a-z][a-z-]{1,31}) (\\d+)$");
    /** the merge Termux runs from the owner's clone */
    public static final String MERGE_SCRIPT = "s=\"$HOME/300-foundation/tools/learn_daily.sh\"; [ -f \"$s\" ] && sh \"$s\" || echo \"no clone at ~/300-foundation: exported only\"";

    /** the owner's own words stay on the phone */
    public static boolean ownWords(String app) { return "chat".equals(app) || "nullcloud".equals(app); }

    public static boolean trainable(String slot, String prompt, String reply, String trust, String teacher, double reward) {
        if (prompt == null || reply == null || prompt.trim().isEmpty() || reply.trim().isEmpty()) return false;
        if (slot == null || !slot.matches("[a-z][a-z-]{1,31}")) return false;
        if ("VERIFIED".equals(trust) && reward >= 1) return true;
        return reward >= 0.8 && teacher != null && !teacher.trim().isEmpty();
    }

    static String s(Map<String, Object> e, String k) { Object v = e.get(k); return v instanceof String ? (String) v : ""; }
    static double d(Map<String, Object> e, String k, double dflt) { Object v = e.get(k); return v instanceof Number ? ((Number) v).doubleValue() : dflt; }

    public static boolean trainable(Map<String, Object> e) {
        return e != null && !ownWords(s(e, "app")) && trainable(s(e, "slot"), s(e, "prompt"), s(e, "reply"), s(e, "trust"), s(e, "teacher"), d(e, "reward", -1));
    }

    /** one training row, as Chat's export writes it; null when the episode may not train */
    public static String line(Map<String, Object> e) {
        if (!trainable(e)) return null;
        List<Object> msgs = new ArrayList<>();
        Map<String, Object> u = new LinkedHashMap<>(); u.put("role", "user"); u.put("content", s(e, "prompt")); msgs.add(u);
        Map<String, Object> a = new LinkedHashMap<>(); a.put("role", "assistant"); a.put("content", s(e, "reply")); msgs.add(a);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("messages", msgs); o.put("slot", s(e, "slot")); o.put("id", s(e, "id")); o.put("app", s(e, "app")); o.put("model", s(e, "model"));
        o.put("trust", s(e, "trust")); o.put("outcome", d(e, "reward", 0) >= 1 ? "pass" : "teacher");
        return Json.json(o);
    }

    /** the rows of one page, grouped by slot */
    @SuppressWarnings("unchecked")
    public static Map<String, StringBuilder> group(List<Object> rows, Map<String, StringBuilder> into) {
        for (Object r : rows) {
            if (!(r instanceof Map)) continue;
            Map<String, Object> e = (Map<String, Object>) r;
            String l = line(e);
            if (l == null) continue;
            into.computeIfAbsent(s(e, "slot"), k -> new StringBuilder()).append(l).append('\n');
        }
        return into;
    }

    /** the slots tools/learn_daily.sh says are worth training again ("ready <slot> <new rows>", one a line) */
    public static List<String[]> ready(String out) {
        List<String[]> r = new ArrayList<>();
        if (out == null) return r;
        Matcher m = READY.matcher(out);
        while (m.find()) r.add(new String[] { m.group(1), m.group(2) });
        return r;
    }

    /** the notice {title, text} for those slots; null when none is ready */
    public static String[] notice(List<String[]> ready) {
        if (ready.isEmpty()) return null;
        StringBuilder b = new StringBuilder();
        for (String[] s : ready) b.append(b.length() == 0 ? "" : ", ").append(s[0]).append(" +").append(s[1]);
        String title = ready.size() == 1 ? "The " + ready.get(0)[0] + " adapter is worth training again" : ready.size() + " adapters are worth training again";
        return new String[] { title, "New verified rows learned in use: " + b + ". They are in the training data on 300-foundation." };
    }
}
