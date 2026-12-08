// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/MaintRules.java, whole file (lines 1-68)
package com.meridian.core.mind;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * 3.0.00: the error catalogue. An error's own text (a Termux job's err, an event log line, a crash record) is matched to
 * the repair Core knows for it. Pure: no Android, tested in MaintRulesTest. An error no rule matches is shown as "Core does
 * not know this error yet" with its text, never guessed at; each new rule is added here with the real error text it matches.
 *
 * Repairs (Maintenance.repair): storage, deepcheck, search, termuxagain (run Termux's part of setup again: reinstalls
 * missing packages and tools), setup (continue setup: downloads again a model that failed its checksum). null: only the
 * owner can fix it (where says how).
 */
public final class MaintRules {
    private MaintRules() { }

    /** fix: the repair id or null; plain: the problem in one sentence; where: for fix null, what the owner does. */
    public static final class Rule {
        public final String key, fix, plain, where; final Pattern p;
        Rule(String key, String regex, String fix, String plain, String where) { this.key = key; this.p = Pattern.compile(regex, Pattern.CASE_INSENSITIVE); this.fix = fix; this.plain = plain; this.where = where; }
    }

    static final Rule[] RULES = {
        new Rule("space", "no space left on device|ENOSPC|disk full|SQLITE_FULL|database or disk is full",
            "storage", "The phone ran out of space while working.", null),
        new Rule("corrupt", "database disk image is malformed|SQLiteDatabaseCorruptException|file is not a database|SQLITE_CORRUPT",
            "deepcheck", "A database is damaged.", null),
        new Rule("search", "(connection refused|failed to connect|couldn't connect)[^\\n]{0,80}808[56]|808[56][^\\n]{0,80}(connection refused|failed to connect)",
            "search", "Search by meaning (Termux, ports 8085/8086) was not running.", null),
        new Rule("missingtool", "(command not found|not found: (python3?|node|clang|llama-server|curl))|CANNOT LINK EXECUTABLE|No module named|cannot open shared object file",
            "termuxagain", "A program Termux needs is missing or broken.", null),
        new Rule("checksum", "sha-?256 (mismatch|does not match|failed)|checksum (mismatch|failed)|wrong size|failed its check",
            "setup", "A download arrived damaged.", null),
        new Rule("termuxperm", "RUN_COMMAND|allow-external-apps|com\\.termux[^\\n]{0,60}permission|Permission Denial[^\\n]{0,80}termux",
            null, "Core was not allowed to run a Termux command.", "Settings › Termux › Connect Termux (once)"),
        new Rule("chatmodel", "(connection refused|failed to connect|couldn't connect)[^\\n]{0,80}80(80|81|82|84)|80(80|81|82|84)[^\\n]{0,80}(connection refused|failed to connect)",
            null, "Chat's model server was not running.", "Open Chat: it starts its model server by itself"),
        new Rule("offline", "could not resolve host|temporary failure in name resolution|network is unreachable|UnknownHostException|no address associated with hostname",
            null, "There was no internet when something needed it.", "Check Wi-Fi or mobile data, and Settings › Internet in Core"),
        new Rule("memory", "OutOfMemoryError|out of memory|low memory|lowmemorykiller|LOW_MEMORY|failed to allocate",
            null, "Android ran out of memory and stopped it.", "Close other heavy apps (games, the camera) before long model work; it is not a fault in the data"),
    };

    /** The first rule whose pattern is in the text, or null (Core does not know this error yet). */
    public static Rule match(String text) {
        if (text == null || text.isEmpty()) return null;
        for (Rule r : RULES) if (r.p.matcher(text).find()) return r;
        return null;
    }

    /** One short line of an error for the page: the last line that says something, without paths of temporary files. */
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

    /** Same error, same group: the text without numbers and ids, so one problem repeated shows once. */
    public static String sameAs(String text) { return gist(text).toLowerCase(Locale.ROOT).replaceAll("[0-9a-f]{6,}|\\d+", "#"); }
}
