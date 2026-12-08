package meridian.engine.memory;

import java.util.List;
import java.util.Map;
import meridian.kernel.jscompat.Js;

/**
 * Fitting a conversation into a model's context (the old Chat fitToContext): room for the reply and the agent's own
 * prompt (overhead, learned from real token counts), then the oldest history goes first, then the attached material
 * of the last message is cut. Tokens are counted as 3.2 characters each.
 */
public final class Context {
    private Context() { }

    public static final String CUT_NOTE = "\n\n[Material cut to fit the model's context]";

    public static double tokens(double chars) { return Math.ceil(chars / 3.2); }

    /** a message is {role, content}: content is text, or parts (counted as their JSON) */
    public static double chars(List<Map<String, Object>> messages) {
        double n = 0;
        for (Map<String, Object> x : messages) { Object c = x.get("content"); n += (c instanceof String ? (String) c : Js.json(c)).length() + 8; }
        return n;
    }

    public static final class Fit {
        public final double est, room, ctx, reply; public final boolean cut;
        Fit(double est, double room, double ctx, double reply, boolean cut) { this.est = est; this.room = room; this.ctx = ctx; this.reply = reply; this.cut = cut; }
    }

    /**
     * Cuts messages in place. ctx: the context the server runs with; n: the reply length set (text or number; none or 0 =
     * a quarter of the context, at most 1024); overhead: null = 600 until one is learned.
     */
    public static Fit fit(List<Map<String, Object>> messages, double ctx, Object n, Double overhead) {
        String ns = n == null ? "undefined" : Js.string(n);
        double reply = ns.matches("\\d+") && Js.number(ns) > 0 ? Js.number(ns) : Math.min(1024, Math.floor(ctx / 4));
        double over = overhead == null ? 600 : overhead;
        double room = Math.max(200, ctx - reply - over);
        boolean cut = false;
        while (tokens(chars(messages)) > room) {   // the oldest history goes first
            int k = -1;
            for (int i = 0; i < messages.size(); i++) if (!"system".equals(messages.get(i).get("role")) && i < messages.size() - 1) { k = i; break; }
            if (k < 0) break;
            messages.remove(k); cut = true;
        }
        Map<String, Object> last = messages.isEmpty() ? null : messages.get(messages.size() - 1);
        if (tokens(chars(messages)) > room && last != null && last.get("content") instanceof String) {   // then the material attached to the message
            String c = (String) last.get("content"); double drop = Math.ceil((tokens(chars(messages)) - room) * 3.2) + 60;
            last.put("content", c.substring(0, (int) Math.min(c.length(), Math.max(160, c.length() - drop))) + CUT_NOTE); cut = true;
        }
        return new Fit(tokens(chars(messages)), room, ctx, reply, cut);
    }
}
