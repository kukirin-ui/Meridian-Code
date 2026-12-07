package meridian.kernel.trust;

import java.util.Locale;

/**
 * The environment a piece of evidence was gathered in: "sdk=37;dev=SM-S942B;core=118". A record verified in one environment
 * is not automatically verified in another (an Android update, another phone): its trust is scoped. Unknown parts are empty.
 */
public final class Env {
    private Env() { }

    public static String of(int sdk, String device, int core) {
        return "sdk=" + sdk + ";dev=" + (device == null ? "" : device.replace(';', ' ')) + ";core=" + core;
    }

    static String part(String env, String key) {
        if (env == null) return "";
        for (String p : env.split(";")) if (p.startsWith(key + "=")) return p.substring(key.length() + 1);
        return "";
    }

    /**
     * The trust a record has here and now. Evidence from the same phone and Android version counts in full. Evidence from
     * another Android version or another phone counts as INFERRED at most (it was true there; here it is a reasonable
     * guess until it is tested again). A record with no recorded environment keeps its label: its scope is unknown, and
     * scopeNote says so. Core's own version does not narrow trust (Core does not change how the phone behaves).
     */
    public static Trust scoped(Trust t, String recordEnv, String now) {
        if (recordEnv == null || recordEnv.isEmpty() || t.ordinal() <= Trust.INFERRED.ordinal()) return t;
        boolean same = part(recordEnv, "sdk").equals(part(now, "sdk")) && part(recordEnv, "dev").equals(part(now, "dev"));
        return same ? t : Trust.INFERRED;
    }

    /** Words for the label: "" when in scope, else where the evidence came from. */
    public static String scopeNote(Trust t, String recordEnv, String now) {
        if (t.ordinal() <= Trust.INFERRED.ordinal()) return "";
        if (recordEnv == null || recordEnv.isEmpty()) return "environment not recorded";
        if (scoped(t, recordEnv, now) == t) return "";
        String sdk = part(recordEnv, "sdk"), dev = part(recordEnv, "dev");
        return t.name().toLowerCase(Locale.ROOT) + " on " + (dev.isEmpty() ? "another phone" : dev) + (sdk.isEmpty() ? "" : ", Android API " + sdk) + "; not re-tested here";
    }
}
