package meridian.reach;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

import meridian.kernel.json.Json;

/** The five asks. Four of them say they are not built. reach.state is this phone's real row. */
public final class Asks {
    public static final int MAX_BODY = 48 * 1024;
    private final Store store;
    private final boolean online;

    public Asks(Store store, boolean online) { this.store = store; this.online = online; }

    @SuppressWarnings("unchecked")
    public String answer(String caller, String body) {
        if (caller == null || caller.length() == 0) return reply("", "refused", null, "Core could not confirm which app asks.");
        if (body == null || body.length() > MAX_BODY) return reply("", "refused", null, "The question is too large to go between apps.");
        Object parsed;
        try { parsed = Json.parse(body); }
        catch (RuntimeException e) { return reply("", "refused", null, "The question could not be read."); }
        if (!(parsed instanceof Map)) return reply("", "refused", null, "The question could not be read.");
        Map<String, Object> q = (Map<String, Object>) parsed;
        String run = text(q.get("run"), 80);
        String engine = text(q.get("engine"), 32);
        String ask = text(q.get("ask"), 32);
        if (!"reach".equals(engine)) return reply(run, "refused", null, "No app answers " + engine + "." + ask + " for another app.");
        if (!store.callerAllowed(caller)) return reply(run, "refused", null, "You turned " + caller + " off.");
        Map<String, Object> input = q.get("input") instanceof Map ? (Map<String, Object>) q.get("input") : new LinkedHashMap<String, Object>();
        if ("state".equals(ask)) return reply(run, "done", stateOut(), "");
        if ("fetch".equals(ask) || "put".equals(ask) || "share".equals(ask)) {
            String service = text(input.get("service"), 32);
            if (service.length() > 0 && "never".equals(store.grant(caller, service)))
                return reply(run, "refused", null, "You set " + caller + " to never use " + service + ".");
            return reply(run, "failed", null, "Not built yet.");
        }
        if ("query".equals(ask)) return reply(run, "failed", null, "Not built yet.");
        return reply(run, "refused", null, "Reach does not answer " + ask + ".");
    }

    private Map<String, Object> stateOut() {
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        out.put("online", Boolean.valueOf(online));
        out.put("accounts", Integer.valueOf(store.accounts()));
        out.put("queue", Integer.valueOf(store.queue()));
        out.put("lastError", store.lastError());
        out.put("verdict", "pass");
        return out;
    }

    private static String reply(String run, String state, Map<String, Object> out, String why) {
        Map<String, Object> r = new LinkedHashMap<String, Object>();
        r.put("run", run);
        r.put("state", state);
        r.put("verdict", out == null ? "" : text(out.get("verdict"), 80));
        r.put("output", out);
        r.put("evidence", null);
        r.put("used", new ArrayList<Object>());
        r.put("why", why);
        return Json.json(r);
    }

    static String text(Object v, int max) {
        String s = v == null ? "" : String.valueOf(v);
        return s.length() > max ? s.substring(0, max) : s;
    }
}
