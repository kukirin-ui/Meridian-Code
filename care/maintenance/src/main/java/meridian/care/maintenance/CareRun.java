package meridian.care.maintenance;

import java.io.File;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.function.ToDoubleFunction;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import meridian.kernel.care.Care;
import meridian.kernel.rhythm.Rhythm;

/**
 * The Caretaker's decisions, without Android: which upkeep runs in this moment, which waits, what a file task must prove
 * first, and the plan Core publishes on tlm.care. No model, no fixed timetable: every task is scored in the moment
 * (kernel/care Care: urgency, benefit, cost, the moment's load, and how well the task finished before). Heavy upkeep waits
 * for the rest window Rhythm learned. The old Core Caretaker's rules; Caretaker (Android) does the work.
 */
public final class CareRun {
    private CareRun() { }

    public static final long BUDGET_MS = 60_000, DAY = 24L * 60 * 60 * 1000;
    static final String[] DAYS = { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" };

    /** one upkeep task: files means it touches files (asked first, and only with a permitted proof) */
    public static final class Task {
        public final String name, what; public final double urgency, benefit, cost; public final boolean files;
        public Task(String name, String what, double urgency, double benefit, double cost, boolean files) {
            this.name = name; this.what = what; this.urgency = Math.max(0, Math.min(1, urgency)); this.benefit = benefit; this.cost = cost; this.files = files;
        }
    }

    /** the moment: thermal 0..6 (PowerManager), battery %, charging, screen on, a game in front */
    public static final class Moment {
        public int thermal, battery = 100; public boolean charging, screenOn, game; public String focus = "idle";
    }

    public static double load(Moment m) { return Care.load(m.thermal, m.battery, m.charging, m.screenOn, m.game); }

    /** the tasks best first; armMean: how well "care:<task>" finished before (0.5 when unknown) */
    public static List<Task> order(List<Task> tasks, double load, ToDoubleFunction<String> armMean) {
        List<Task> out = new ArrayList<>(tasks);
        out.sort(Comparator.comparingDouble((Task t) -> score(t, load, armMean)).reversed());
        return out;
    }
    public static double score(Task t, double load, ToDoubleFunction<String> armMean) { return Care.score(t.urgency, t.benefit, t.cost, load, armMean.applyAsDouble(t.name)); }

    /** What happens to a task now. */
    public enum Step { RUN, SKIP, WAIT_FOR_OWNER, NOT_NEEDED }

    /** why[0] gets the reason when the answer is SKIP. manual: the owner pressed Run now (the load does not stop it then). */
    public static Step step(Task t, double load, ToDoubleFunction<String> armMean, Moment m, boolean manual, boolean suspended, boolean allowFiles, long elapsedMs, String[] why) {
        double s = score(t, manual ? Math.min(load, 0.2) : load, armMean);
        /* Constitution C5: while the owner has suspended autonomy, the Caretaker only observes */
        if (suspended) { why[0] = "autonomy is suspended by the owner"; return Step.SKIP; }
        if (m.game || m.thermal >= 3) { why[0] = m.game ? "a game is in front" : "the phone is hot"; return Step.SKIP; }
        if (s <= 0 && !(manual && t.urgency > 0)) return Step.NOT_NEEDED;
        if (elapsedMs > BUDGET_MS) { why[0] = "time budget used"; return Step.SKIP; }
        if (t.files && !allowFiles) return Step.WAIT_FOR_OWNER;
        return Step.RUN;
    }

    /** finished well = ok and quick for its cost; slow upkeep teaches the Caretaker to wait for a better moment */
    public static double reward(boolean ok, long ms, double cost) { return !ok ? 0 : ms < 5000 + 30000 * cost ? 1 : 0.5; }

    /** The eight parts of the proof a file task needs before it may run (Constitution C4; kernel/proof Proof.FIELDS). */
    public static Map<String, Object> proofFor(Task t, long measuredBytes) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("intent", t.what);
        p.put("justification", "temporary data that nothing reads any more takes storage; upkeep keeps the phone light");
        p.put("uncertainty", "a file that another process still uses could be recreated at once; nothing else is touched");
        if ("cache".equals(t.name)) {
            p.put("evidence", List.of(mb(measuredBytes) + " in Core's cache directory older than 3 days (measured now)"));
            p.put("preconditions", List.of("only Core's own cache directory", "only files not modified for 3 days"));
            p.put("expected", mb(measuredBytes) + " freed; no file newer than 3 days touched");
            p.put("verification", "measure the cache again: nothing older than 3 days remains");
            p.put("rollback", "none: these are temporary files Core recreates when needed");
        } else {
            p.put("evidence", List.of("Parallel Console keeps one script and state file per session in ~/.meridian/sessions"));
            p.put("preconditions", List.of("only *.sh and *.tmp in ~/.meridian/sessions", "only files not modified for 7 days", "Termux reachable"));
            p.put("expected", "old session files removed; current sessions untouched");
            p.put("verification", "Termux answers with how many files it removed (REMOVED n); no answer fails the task");
            p.put("rollback", "none: an old session's saved shell state is lost; its commands and files are not");
        }
        return p;
    }

    /** Termux's script for the sessions task: only *.sh and *.tmp, only older than 7 days; it prints REMOVED n */
    public static final String SESSIONS_SCRIPT = "d=\"$HOME/.meridian/sessions\"; n=0; [ -d \"$d\" ] && n=$(find \"$d\" -maxdepth 1 -type f \\( -name '*.sh' -o -name '*.tmp' \\) -mtime +7 -print -delete | wc -l); echo \"REMOVED $n\"";

    /** the number in Termux's "REMOVED n" line, or null when there is none */
    public static Integer removedCount(String text) {
        Matcher m = Pattern.compile("(?m)^REMOVED\\s+(\\d+)\\s*$").matcher(String.valueOf(text));
        Integer n = null; while (m.find()) n = Integer.valueOf(m.group(1));
        return n;
    }

    public static String mb(long b) { return String.format(Locale.ROOT, "%.1f MB", b / 1048576.0); }

    /* ---------------------------------------------------------------- Core's own temporary files */

    public static long oldBytes(File dir, int days, long now) {
        long cut = now - days * DAY, n = 0;
        File[] fs = dir == null ? null : dir.listFiles();
        if (fs == null) return 0;
        for (File f : fs) n += f.isDirectory() ? oldBytes(f, days, now) : f.lastModified() < cut ? f.length() : 0;
        return n;
    }

    public static long clearOld(File dir, int days, long now) {
        long cut = now - days * DAY, n = 0;
        File[] fs = dir == null ? null : dir.listFiles();
        if (fs == null) return 0;
        for (File f : fs) {
            if (f.isDirectory()) { n += clearOld(f, days, now); File[] left = f.listFiles(); if (left != null && left.length == 0) f.delete(); }
            else if (f.lastModified() < cut) { long l = f.length(); if (f.delete()) n += l; }
        }
        return n;
    }

    /* ---------------------------------------------------------------- the rhythm */

    /** Monday 00:00 = bin 0, in the phone's time zone */
    public static int bin(long ms, TimeZone tz) {
        Calendar k = Calendar.getInstance(tz); k.setTimeInMillis(ms);
        return ((k.get(Calendar.DAY_OF_WEEK) + 5) % 7) * 24 + k.get(Calendar.HOUR_OF_DAY);
    }

    /** screen-on time from start to end (ms) spread over the hours from fromHour on (minutes per hour, at most 60) */
    public static void spread(double[] minutes, long fromHour, long start, long end) {
        long hourMs = 3_600_000L;
        for (long t = start; t < end; ) {
            long h = t / hourMs, next = Math.min(end, (h + 1) * hourMs);
            int i = (int) (h - fromHour);
            if (i >= 0 && i < minutes.length) minutes[i] = Math.min(60, minutes[i] + (next - t) / 60_000.0);
            t = next;
        }
    }

    /** the plan Core publishes on tlm.care and keeps for its page */
    public static Map<String, Object> plan(Rhythm rh, int learnedHours, Moment m, double load, boolean allowFiles, long now, TimeZone tz) {
        double[] w = rh.restWindow(bin(now, tz));
        int start = (int) w[0];
        Map<String, Object> mo = new LinkedHashMap<>();
        mo.put("thermal", (double) m.thermal); mo.put("battery", (double) m.battery); mo.put("charging", m.charging); mo.put("screenOn", m.screenOn); mo.put("game", m.game);
        Map<String, Object> rest = new LinkedHashMap<>();
        rest.put("day", DAYS[start / 24]); rest.put("from", String.format(Locale.ROOT, "%02d:00", start % 24));
        rest.put("hours", (double) (int) w[1]); rest.put("quiet", Math.round(w[2] * 1000) / 1000.0);
        rest.put("sure", learnedHours >= 72 && w[2] > 0.5); rest.put("learnedHours", (double) learnedHours);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("at", (double) now); o.put("focus", m.focus); o.put("load", Math.round(load * 1000) / 1000.0); o.put("moment", mo); o.put("rest", rest); o.put("allowFiles", allowFiles);
        return o;
    }
}
