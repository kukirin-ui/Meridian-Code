package meridian.checks.health;

import java.util.Locale;
import java.util.regex.Pattern;
import meridian.bus.ports.Ports;

/**
 * The error catalogue: an error's own text is matched to the repair known for it. An error no rule matches is shown as
 * not known yet, with its text, never guessed at. Each rule is added with the real error text it matches.
 * Repairs: storage, deepcheck, search, termuxagain, setup; null: only the owner can fix it (where says how).
 */
public final class Catalogue {
    private Catalogue() { }

    /** fix: the repair id or null; plain: the problem in one sentence; where: for fix null, what the owner does */
    public static final class Rule {
        public final String key, fix, plain, where; final Pattern p;
        Rule(String key, String regex, String fix, String plain, String where) {
            this.key = key; this.p = Pattern.compile(regex, Pattern.CASE_INSENSITIVE); this.fix = fix; this.plain = plain; this.where = where;
        }
    }

    static String join(int... ps) {
        StringBuilder b = new StringBuilder();
        for (int p : ps) { if (b.length() > 0) b.append('|'); b.append(p); }
        return b.toString();
    }
    static final String SEARCH = join(Ports.model("embedding"), Ports.model("rerank"), Ports.model("search"));
    static final String CHAT = join(Ports.named("main"), Ports.named("helper"), Ports.named("cpu"));

    public static final Rule[] RULES = {
        new Rule("space", "no space left on device|ENOSPC|disk full|SQLITE_FULL|database or disk is full",
            "storage", "The phone ran out of space while working.", null),
        new Rule("corrupt", "database disk image is malformed|SQLiteDatabaseCorruptException|file is not a database|SQLITE_CORRUPT",
            "deepcheck", "A database is damaged.", null),
        new Rule("search", "(connection refused|failed to connect|couldn't connect)[^\\n]{0,80}(" + SEARCH + ")|(" + SEARCH + ")[^\\n]{0,80}(connection refused|failed to connect)",
            "search", "Search by meaning (Termux, the embedding model, the reranker and the search index) was not running.", null),
        new Rule("missingtool", "(command not found|not found: (python3?|node|clang|llama-server|curl))|CANNOT LINK EXECUTABLE|No module named|cannot open shared object file",
            "termuxagain", "A program Termux needs is missing or broken.", null),
        new Rule("checksum", "sha-?256 (mismatch|does not match|failed)|checksum (mismatch|failed)|wrong size|failed its check",
            "setup", "A download arrived damaged.", null),
        new Rule("termuxperm", "RUN_COMMAND|allow-external-apps|com\\.termux[^\\n]{0,60}permission|Permission Denial[^\\n]{0,80}termux",
            null, "Core was not allowed to run a Termux command.", "Core › System › Termux › Connect Termux (once)"),
        new Rule("chatmodel", "(connection refused|failed to connect|couldn't connect)[^\\n]{0,80}(" + CHAT + ")|(" + CHAT + ")[^\\n]{0,80}(connection refused|failed to connect)",
            null, "Chat's model server was not running.", "Open Chat: it starts its model server by itself"),
        new Rule("offline", "could not resolve host|temporary failure in name resolution|network is unreachable|UnknownHostException|no address associated with hostname",
            null, "There was no internet when something needed it.", "Check Wi-Fi or mobile data; when a Meridian switch is off, Core › Health says so and switches it on"),
        new Rule("memory", "OutOfMemoryError|out of memory|low memory|lowmemorykiller|LOW_MEMORY|failed to allocate",
            null, "Android ran out of memory and stopped it.", "Close other heavy apps (games, the camera) before long model work; it is not a fault in the data"),
    };

    /** the first rule whose pattern is in the text, or null */
    public static Rule match(String text) {
        if (text == null || text.isEmpty()) return null;
        for (Rule r : RULES) if (r.p.matcher(text).find()) return r;
        return null;
    }

    /** one short line of an error: the last line that says something, without paths of temporary files */
    public static String gist(String text) {
        if (text == null) return "";
        String[] lines = text.trim().split("\n");
        for (int i = lines.length - 1; i >= 0; i--) {
            String l = lines[i].trim();
            if (l.isEmpty() || l.startsWith("at ") || l.matches("[-=*#. ]+")) continue;
            l = l.replaceAll("/data/data/com\\.termux/files/home", "~").replaceAll("/data/(user/0|data)/com\\.meridian\\.[a-z.]+", "(app)");
            return l.length() > 160 ? l.substring(0, 157) + "…" : l;
        }
        return "";
    }

    /** same error, same group: the text without numbers and ids */
    public static String sameAs(String text) { return gist(text).toLowerCase(Locale.ROOT).replaceAll("[0-9a-f]{6,}|\\d+", "#"); }
}
