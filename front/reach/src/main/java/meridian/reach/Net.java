package meridian.reach;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * The only door to the network. A caller who was not allowed does not get as far as the transport,
 * and neither does a phone the owner set offline. The journal records the host, never the query.
 * Only https is accepted here. A failed connection is a sentence, and it counts.
 */
public final class Net {
    public static final int BREAK_AFTER = 3;
    public static final long BREAK_MS = 30000L;

    public static final class Response {
        public final int code; public final byte[] body; public final String retryAfter, why;
        public Response(int code, byte[] body, String retryAfter) { this(code, body, retryAfter, null); }
        public Response(int code, byte[] body, String retryAfter, String why) {
            this.code = code; this.body = body; this.retryAfter = retryAfter; this.why = why;
        }
    }
    public interface Transport {
        Response exchange(String method, String url, byte[] body, int deadlineMs);
    }
    public static final class Result {
        public final boolean sent; public final int code; public final String why, host;
        public Result(boolean sent, int code, String why, String host) { this.sent = sent; this.code = code; this.why = why; this.host = host; }
    }

    private final Store store;
    private final Clock clock;
    private final Map<String, Integer> fails = new HashMap<String, Integer>();
    private final Map<String, Long> openUntil = new HashMap<String, Long>();

    public Net(Store store, Clock clock) { this.store = store; this.clock = clock; }

    public Result call(String caller, String service, String method, String url, byte[] body, Transport transport, boolean master, boolean hard, boolean coreHere) {
        if (!https(url)) return new Result(false, 0, "Reach only uses https.", "");
        String host = hostOf(url);
        String who = caller == null || caller.length() == 0 ? "reach" : caller;
        if (!store.appNet() || !master || hard) return new Result(false, 0, "Offline by your choice", host);
        if (!"reach".equals(who) && !coreHere) return new Result(false, 0, "Core is away, so Reach opens nothing for another app.", host);
        if (!"reach".equals(who)) {
            if (!store.callerAllowed(who)) return new Result(false, 0, "You turned " + who + " off.", host);
            String rule = store.grant(who, service);
            if ("never".equals(rule)) return new Result(false, 0, "You set " + who + " to never use " + service + ".", host);
            if (!"always".equals(rule)) return new Result(false, 0, "Reach will ask you before " + who + " may use " + service + ".", host);
        }
        Long until = openUntil.get(host);
        if (until != null && clock.now() < until.longValue()) return new Result(false, 0, host + " is paused after repeated errors.", host);
        Response res = once(method, url, body, transport, who, host);
        if (res.code == 429 && res.retryAfter != null) {
            long ms = retryMs(res.retryAfter);
            if (ms >= 0) { clock.sleep(ms); res = once(method, url, body, transport, who, host); }
        }
        if (failed(res) || (res.code >= 500 && res.code <= 599)) noteFail(host);
        else if (res.code >= 200 && res.code < 300 && (res.why == null || res.why.length() == 0)) { fails.remove(host); openUntil.remove(host); }
        if (failed(res)) {
            String why = res.why == null || res.why.length() == 0 ? "The connection failed." : res.why;
            return new Result(false, res.code, why, host);
        }
        return new Result(true, res.code, "", host);
    }

    private static boolean failed(Response res) { return res.code == 0 || (res.why != null && res.why.length() > 0); }

    private void noteFail(String host) {
        int n = (fails.containsKey(host) ? fails.get(host).intValue() : 0) + 1;
        fails.put(host, Integer.valueOf(n));
        if (n >= BREAK_AFTER) openUntil.put(host, Long.valueOf(clock.now() + BREAK_MS));
    }

    private Response once(String method, String url, byte[] body, Transport transport, String who, String host) {
        Response res = transport.exchange(method, url, body, 10000);
        int down = res.body == null ? 0 : res.body.length;
        int up = body == null ? 0 : body.length;
        String result = res.why != null && res.why.length() > 0 ? res.why : String.valueOf(res.code);
        store.journal(who, host, up, down, result);
        return res;
    }

    /** Seconds, as Retry-After sends them. A date is not guessed. */
    static long retryMs(String header) {
        String s = header.trim();
        if (s.length() == 0 || s.length() > 8) return -1;
        for (int i = 0; i < s.length(); i++) if (s.charAt(i) < '0' || s.charAt(i) > '9') return -1;
        long sec = Long.parseLong(s);
        if (sec > 60) sec = 60;
        return sec * 1000L;
    }

    public static boolean https(String url) { return url != null && url.regionMatches(true, 0, "https://", 0, 8); }

    /** Host only. A user or a password in the address is refused, so it cannot land in the journal. */
    public static String hostOf(String url) {
        if (!https(url)) throw new IllegalArgumentException("Reach only uses https.");
        int scheme = url.indexOf("://");
        if (scheme <= 0) throw new IllegalArgumentException("Reach was given an address it cannot use.");
        String rest = url.substring(scheme + 3);
        if (rest.indexOf('@') >= 0) throw new IllegalArgumentException("An address must not carry a name or a password.");
        int cut = rest.length();
        int slash = rest.indexOf('/');
        int query = rest.indexOf('?');
        if (slash >= 0) cut = slash;
        if (query >= 0 && query < cut) cut = query;
        String hostport = rest.substring(0, cut);
        if (hostport.indexOf('[') >= 0) throw new IllegalArgumentException("Reach does not use that address form yet.");
        int colon = hostport.lastIndexOf(':');
        String host = colon > 0 ? hostport.substring(0, colon) : hostport;
        host = host.toLowerCase(Locale.ROOT);
        if (host.length() == 0 || host.indexOf(' ') >= 0) throw new IllegalArgumentException("Reach was given an address it cannot use.");
        return host;
    }
}
