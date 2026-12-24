package meridian.update.setup;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The setup's recorder: everything Core's setup does, as it happens, and a plain report when a run ends. It lives in
 * Core's own files (record.log), so wiping Termux or a failed run never loses it; MeridianSetup writes the report next
 * to it and a copy to the phone's Download/Meridian folder, for the owner to read or send.
 *
 *   begin(t, header)                   a run starts (the header: the phone, Android, Core's version)
 *   event(t, step, state, detail)      a step changed (a running step's detail is kept at most every 5 s)
 *   job(t, id, exit, out, err)         a Termux job ended: its exit and the end of what it printed
 *   note(t, text)                      anything else (an error the setup threw)
 *   report()                           the last run, in words: each step's start, end, time and last detail, the
 *                                      failures with their jobs' output, then every line in order
 *   finished(states)                   every step has reached an end (done, failed, needs, optional, off)
 *
 * One line per entry: time, kind, fields, tab separated, tabs and line breaks escaped. The file keeps its last
 * 2 MB (a cut keeps the newest half and the last run's start).
 */
public final class SetupRecord {
    public static final long MAX = 2L << 20, RUNNING_EVERY_MS = 5000;
    static final String[] ENDS = { "done", "failed", "needs", "optional", "off", "skipped" };
    private final Path file;
    private final Map<String, String> last = new LinkedHashMap<>();
    private final Map<String, Long> lastAt = new LinkedHashMap<>();

    public SetupRecord(Path dir) { this.file = dir.resolve("record.log"); }
    public Path file() { return file; }

    static String esc(String s) { return s == null ? "" : s.replace("\\", "\\\\").replace("\t", "\\t").replace("\n", "\\n").replace("\r", ""); }
    static String unesc(String s) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch == '\\' && i + 1 < s.length()) { char n = s.charAt(++i); b.append(n == 't' ? '\t' : n == 'n' ? '\n' : n); }
            else b.append(ch);
        }
        return b.toString();
    }
    static String tail(String s, int n) { s = s == null ? "" : s; return s.length() > n ? "..." + s.substring(s.length() - n) : s; }

    private synchronized void put(long t, String... fields) {
        StringBuilder b = new StringBuilder().append(t);
        for (String f : fields) b.append('\t').append(esc(f));
        b.append('\n');
        try {
            Files.createDirectories(file.getParent());
            Files.write(file, b.toString().getBytes(StandardCharsets.UTF_8), StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            if (Files.size(file) > MAX) cut();
        } catch (IOException ignored) { }
    }
    private void cut() throws IOException {
        List<String> lines = Files.readAllLines(file, StandardCharsets.UTF_8);
        int from = lines.size() / 2, run = -1;
        for (int i = lines.size() - 1; i >= 0; i--) if (kind(lines.get(i)).equals("RUN")) { run = i; break; }
        List<String> keep = new ArrayList<>();
        if (run >= 0 && run < from) keep.add(lines.get(run));
        keep.addAll(lines.subList(from, lines.size()));
        Files.write(file, (String.join("\n", keep) + "\n").getBytes(StandardCharsets.UTF_8));
    }
    static String kind(String line) { String[] p = line.split("\t", 3); return p.length > 1 ? p[1] : ""; }

    public synchronized void begin(long t, String header) { last.clear(); lastAt.clear(); put(t, "RUN", header); }

    /** a step changed; the same state again with a new detail is kept at most every 5 s while it runs */
    public synchronized boolean event(long t, String step, String state, String detail) {
        String key = state + "\u0000" + (detail == null ? "" : detail), was = last.get(step);
        if (key.equals(was)) return false;
        boolean sameState = was != null && was.startsWith(state + "\u0000");
        if (sameState && "running".equals(state) && t - lastAt.getOrDefault(step, 0L) < RUNNING_EVERY_MS) return false;
        last.put(step, key); lastAt.put(step, t);
        put(t, "STEP", step, state, detail == null ? "" : detail);
        return true;
    }
    public void job(long t, String id, int exit, String out, String err) { put(t, "JOB", id, String.valueOf(exit), tail(out, 2000), tail(err, 1000)); }
    public void note(long t, String text) { put(t, "NOTE", text); }

    public static boolean finished(Map<String, String> states) {
        if (states.isEmpty()) return false;
        /* a step that waits for the owner, and nothing runs: the steps after it do not come by themselves, and just then the report is wanted */
        if (states.containsValue("needs") && !states.containsValue("running")) return true;
        for (String s : states.values()) { boolean end = false; for (String e : ENDS) if (e.equals(s)) end = true; if (!end) return false; }
        return true;
    }

    static String clock(long t, long t0) { long s = Math.max(0, (t - t0) / 1000); return String.format("%d:%02d", s / 60, s % 60); }
    static String took(long ms) { long s = Math.max(0, ms / 1000); return s < 60 ? s + " s" : (s / 60) + " min " + (s % 60) + " s"; }

    /** the last run in words; "" when nothing was recorded */
    public synchronized String report() {
        List<String> lines;
        try { lines = Files.exists(file) ? Files.readAllLines(file, StandardCharsets.UTF_8) : new ArrayList<>(); } catch (IOException e) { return ""; }
        int start = 0;
        for (int i = lines.size() - 1; i >= 0; i--) if (kind(lines.get(i)).equals("RUN")) { start = i; break; }
        List<String[]> run = new ArrayList<>();
        for (String l : lines.subList(start, lines.size())) { if (l.isEmpty()) continue; String[] p = l.split("\t", -1); for (int i = 1; i < p.length; i++) p[i] = unesc(p[i]); run.add(p); }
        if (run.isEmpty()) return "";
        long t0 = Long.parseLong(run.get(0)[0]), tEnd = Long.parseLong(run.get(run.size() - 1)[0]);
        StringBuilder b = new StringBuilder("Meridian setup report\n");
        if ("RUN".equals(run.get(0)[1]) && run.get(0).length > 2) b.append(run.get(0)[2]).append('\n');
        b.append("Started ").append(new java.util.Date(t0)).append(", last entry after ").append(took(tEnd - t0)).append("\n\n");
        Map<String, long[]> span = new LinkedHashMap<>();   /* first seen, first running, last change */
        Map<String, String[]> fin = new LinkedHashMap<>();
        List<String> failures = new ArrayList<>(), notes = new ArrayList<>(), jobs = new ArrayList<>();
        for (String[] p : run) {
            long t = Long.parseLong(p[0]);
            if ("STEP".equals(p[1]) && p.length >= 5) {
                long[] s = span.computeIfAbsent(p[2], k -> new long[] { t, 0, t });
                if ("running".equals(p[3]) && s[1] == 0) s[1] = t;
                s[2] = t; fin.put(p[2], new String[] { p[3], p[4] });
                if ("failed".equals(p[3])) failures.add(p[2] + " at " + clock(t, t0) + ": " + p[4]);
            } else if ("JOB".equals(p[1]) && p.length >= 6) {
                jobs.add(clock(t, t0) + " " + p[2] + " exit " + p[3] + (p[4].isEmpty() ? "" : "\n  out: " + tail(p[4], 600).replace("\n", "\n       ")) + (p[5].isEmpty() ? "" : "\n  err: " + tail(p[5], 400).replace("\n", "\n       ")));
                if (!"0".equals(p[3])) failures.add("job " + p[2] + " exit " + p[3]);
            } else if ("NOTE".equals(p[1]) && p.length >= 3) notes.add("at " + clock(t, t0) + ": " + p[2]);
        }
        b.append("Steps\n");
        for (Map.Entry<String, long[]> e : span.entrySet()) {
            long[] s = e.getValue(); String[] f = fin.get(e.getKey());
            b.append("  ").append(e.getKey()).append(": ").append(f[0]).append(" (")
             .append(s[1] > 0 ? "ran " + clock(s[1], t0) + " to " + clock(s[2], t0) + ", " + took(s[2] - s[1]) : "at " + clock(s[2], t0)).append(")")
             .append(f[1].isEmpty() ? "" : ": " + tail(f[1], 300)).append('\n');
        }
        b.append("\nProblems\n");
        if (failures.isEmpty()) b.append("  none\n"); else for (String f : failures) b.append("  ").append(f).append('\n');
        if (!notes.isEmpty()) { b.append("\nNotes\n"); for (String n : notes) b.append("  ").append(n).append('\n'); }
        b.append("\nTermux jobs\n");
        if (jobs.isEmpty()) b.append("  none\n"); else for (String j : jobs) b.append("  ").append(j).append('\n');
        b.append("\nEverything, in order\n");
        for (String[] p : run) {
            StringBuilder l = new StringBuilder("  ").append(clock(Long.parseLong(p[0]), t0)).append(' ').append(p[1]);
            for (int i = 2; i < p.length && i < 5; i++) if (!p[i].isEmpty()) l.append(' ').append(tail(p[i], 200).replace("\n", " / "));
            b.append(l).append('\n');
        }
        return b.toString();
    }
}
