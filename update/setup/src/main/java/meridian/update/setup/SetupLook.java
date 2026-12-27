package meridian.update.setup;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import meridian.checks.pulse.Fact;

/**
 * What the Board is told about Termux and everything setup puts into it, decided from what was seen: the two apps and
 * Core's permission (Android, seen now) and the inventory Termux's --check gave (seen when the check ran, said with its
 * age). Pure; SetupProbe (Core) reads the phone.
 */
public final class SetupLook {
    private SetupLook() { }

    /** the inventory counts as seen recently for this long; older, its facts still stand and say how old they are */
    public static final long FRESH = 6 * 3600_000L;

    /** what Android shows now; external: Termux's allow-external-apps, as the last connection to Termux found it */
    public static List<Fact.Draft> apps(boolean termux, boolean api, boolean permitted, boolean external) {
        List<Fact.Draft> out = new ArrayList<>();
        out.add(termux ? Fact.ok("termux", "Termux is installed.").evidence("pm: com.termux")
                       : Fact.missing("termux", "Termux is not installed: Core needs it to run the models and Parallel's sandbox.").evidence("pm: com.termux not installed").repair("termux-missing").needsYou());
        out.add(api ? Fact.ok("termux-api", "Termux:API is installed.").evidence("pm: com.termux.api")
                    : Fact.missing("termux-api", "Termux:API is not installed: Termux cannot read the battery, sensors or show notifications.").evidence("pm: com.termux.api not installed").repair("termuxapi").needsYou());
        if (!termux) out.add(Fact.draft("permission", Fact.State.UNKNOWN, "Core's permission to run commands in Termux waits for Termux.").evidence("Termux not installed"));
        else out.add(permitted ? Fact.ok("permission", "Core may run commands in Termux.").evidence("RUN_COMMAND granted")
                               : Fact.missing("permission", "Core is not allowed to run commands in Termux.").evidence("RUN_COMMAND not granted").repair("termuxperm").needsYou());
        if (termux && permitted) out.add(external ? Fact.ok("external", "Termux accepts commands from Core.").evidence("allow-external-apps, as the last connection found it")
                                                  : Fact.missing("external", "Termux refuses commands from Core: allow-external-apps is off in Termux.").evidence("Termux refused the last connection").needsYou());
        return out;
    }

    /** inventory rows (id, state, words) as --check gave them at; null rows: Termux was not looked into since Core started */
    public static List<Fact.Draft> inventory(List<String[]> rows, long at, long now) {
        List<Fact.Draft> out = new ArrayList<>();
        if (rows == null) {
            out.add(Fact.draft("inventory", Fact.State.UNKNOWN, "Core has not looked inside Termux since it started; Setup › Look again checks it.").evidence("no --check since Core started"));
            return out;
        }
        String age = age(now - at);
        boolean fresh = now - at <= FRESH;
        out.add(Fact.ok("inventory", "Core looked inside Termux " + age + " ago.").have(rows.size() + " parts").evidence("--check at " + at));
        for (String[] r : rows) {
            Fact.State s = state(r[1]);
            String part = r[0].replace(':', '.').replace(' ', '-');
            String words = r[2] == null || r[2].trim().isEmpty() ? r[0] + ": " + r[1] : r[2].trim();
            Fact.Draft d = Fact.draft(part, s, words).evidence("--check " + age + " ago" + (fresh ? "" : ", not seen since"));
            if (s.problem()) d.repair("setup");
            out.add(d);
        }
        return out;
    }

    /** the inventory's words for a state */
    static Fact.State state(String s) {
        if (s == null) return Fact.State.UNKNOWN;
        switch (s) {
            case "ok": return Fact.State.OK;
            case "missing": return Fact.State.MISSING;
            case "old": return Fact.State.OLD;
            case "bad": case "down": return Fact.State.FAILED;
            case "optional": return Fact.State.OFF;   /* offered, not missing */
            case "partial": return Fact.State.DEGRADED;
            default: return Fact.State.UNKNOWN;
        }
    }

    static String age(long ms) {
        long s = Math.max(0, ms) / 1000;
        if (s < 90) return s + " s";
        if (s < 5400) return (s / 60) + " min";
        if (s < 172800) return (s / 3600) + " h";
        return String.format(Locale.ROOT, "%d days", s / 86400);
    }
}
