package meridian.peer.online;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * What the phone was like while an agent used it: a reading every few seconds (free memory, the battery's heat and level, how
 * far the clocks are held, whether Core's helper runs) and every step the agent took, with its time and whether it worked.
 * No Android here: Trip reads the phone and keeps the file, this class holds the lines and says what they add up to. The words
 * an agent typed and the text of its commands are not kept, only how long they were.
 */
public final class TripLog {
    /** a reading every 5 s for three hours, and the steps between them; then the oldest lines go, never the sums */
    static final int MOST = 4000;
    /** the newest steps Core's own page shows */
    static final int SHOWN = 100;

    /** one reading; a value below 0 was not read */
    public static final class Reading {
        public long freeMb = -1; public double batteryC = -1; public int batteryPct = -1, thermal = -1; public boolean charging, helper; public String clocks = ""; public double held = -1;
    }

    private final List<String> lines = new ArrayList<>();
    private int dropped, readings, steps, failed, helperGone; private long first = -1, last;
    private long memLow = Long.MAX_VALUE, memHigh = -1; private double hotFirst = -1, hotLast = -1, hotMost = -1, heldMost = -1; private int pctFirst = -1, pctLast = -1, thermalMost = -1; private boolean helperWas = true;
    private final List<Object[]> slow = new ArrayList<>(); private final List<Object> done = new ArrayList<>();

    /** at: ms since the trip began */
    public synchronized void read(long at, Reading r) {
        seen(at); readings++;
        if (r.freeMb >= 0) { memLow = Math.min(memLow, r.freeMb); memHigh = Math.max(memHigh, r.freeMb); }
        if (r.batteryC >= 0) { if (hotFirst < 0) hotFirst = r.batteryC; hotLast = r.batteryC; hotMost = Math.max(hotMost, r.batteryC); }
        if (r.batteryPct >= 0) { if (pctFirst < 0) pctFirst = r.batteryPct; pctLast = r.batteryPct; }
        thermalMost = Math.max(thermalMost, r.thermal); heldMost = Math.max(heldMost, r.held);
        if (helperWas && !r.helper) helperGone++; helperWas = r.helper;
        add(at, "phone  free " + (r.freeMb < 0 ? "?" : r.freeMb + " MB") + " | battery " + (r.batteryC < 0 ? "?" : String.format(Locale.ROOT, "%.1f °C", r.batteryC)) + " " + (r.batteryPct < 0 ? "?" : r.batteryPct + "%") + (r.charging ? " charging" : "")
            + " | heat " + thermal(r.thermal) + " | helper (ADB) " + (r.helper ? "on" : "OFF") + (r.clocks.isEmpty() ? "" : " | limits " + r.clocks));
    }

    /** something about the way here, not a step */
    public synchronized void note(long at, String text) { seen(at); add(at, "way    " + String.valueOf(text).replaceAll("\\s+", " ").trim()); }

    /** one step of the agent and how it ended */
    public synchronized void step(long at, String tool, Map<String, Object> args, long ms, boolean ok, String why) { step(at, 0, "", tool, args, ms, ok, why); }
    /** clock: the time of day it began (ms since 1970), who: the agent's name */
    public synchronized void step(long at, long clock, String who, String tool, Map<String, Object> args, long ms, boolean ok, String why) {
        seen(at); steps++; if (!ok) failed++;
        String w = words(tool, args); slow.add(new Object[] { ms, w }); slow.sort((a, b) -> Long.compare((Long) b[0], (Long) a[0])); if (slow.size() > 5) slow.remove(5);
        String y = why == null ? "" : why.replaceAll("\\s+", " ").trim();
        Map<String, Object> d = new LinkedHashMap<>(); d.put("at", (double) clock); d.put("who", who); d.put("tool", tool); d.put("what", w.length() > tool.length() ? w.substring(tool.length()).trim() : ""); d.put("ms", (double) ms); d.put("ok", ok); d.put("why", cut(y));
        done.add(d); if (done.size() > SHOWN) done.remove(0);
        add(at, "STEP   " + w + " | " + ms + " ms" + (ok ? "" : " | FAILED" + (y.isEmpty() ? "" : ": " + cut(y))));
    }
    private static String cut(String y) { return y.length() > 160 ? y.substring(0, 160) + "…" : y; }

    /** for Core's own page: the sums as values (what was not read is left out) and the newest steps, newest first */
    public synchronized Map<String, Object> data() {
        Map<String, Object> m = new LinkedHashMap<>(); m.put("ms", (double) (first < 0 ? 0 : last - first)); m.put("steps", (double) steps); m.put("failed", (double) failed);
        if (memHigh >= 0) m.put("memLow", (double) memLow);
        if (hotMost >= 0) { m.put("hotFirst", hotFirst); m.put("hotMost", hotMost); }
        if (heldMost >= 0) m.put("held", heldMost);
        if (readings > 0) m.put("helperGone", (double) helperGone);
        List<Object> l = new ArrayList<>(done); java.util.Collections.reverse(l); m.put("list", l); return m;
    }

    static String words(String tool, Map<String, Object> a) {
        StringBuilder s = new StringBuilder(tool);
        for (Map.Entry<String, Object> e : a.entrySet()) {
            Object v = e.getValue(); String k = e.getKey(); if (v == null) continue;
            s.append(' ').append(k).append('=').append(k.equals("text") || k.equals("command") || k.equals("url") || k.equals("find") ? "(" + String.valueOf(v).length() + " characters)" : v instanceof Double && (Double) v == Math.rint((Double) v) ? String.valueOf(((Double) v).longValue()) : String.valueOf(v));
        }
        return s.length() > 200 ? s.substring(0, 200) + "…" : s.toString();
    }
    private static String thermal(int t) { String[] n = { "none", "light", "moderate", "severe", "critical", "emergency", "shutdown" }; return t < 0 ? "?" : t < n.length ? n[t] : String.valueOf(t); }
    private void seen(long at) { if (first < 0) first = at; last = Math.max(last, at); }
    private void add(long at, String l) { lines.add(String.format(Locale.ROOT, "%02d:%02d:%02d  ", at / 3_600_000, at / 60_000 % 60, at / 1000 % 60) + l); if (lines.size() > MOST) { lines.remove(0); dropped++; } }

    /** what it all adds up to, then the newest lines, at most `most` of them */
    public synchronized String text(int most) {
        if (readings + steps == 0) return "Nothing was measured yet.";
        StringBuilder s = new StringBuilder("Measured for " + (last - first) / 60_000 + " min " + (last - first) / 1000 % 60 + " s: " + readings + " readings, " + steps + " steps, " + failed + " failed.\n");
        if (memHigh >= 0) s.append("Free memory: ").append(memLow).append(" to ").append(memHigh).append(" MB.\n");
        if (hotMost >= 0) s.append(String.format(Locale.ROOT, "Battery: %.1f °C at first, %.1f °C now, %.1f °C at most; %d%% to %d%%.\n", hotFirst, hotLast, hotMost, pctFirst, pctLast));
        s.append("Android's heat level at most: ").append(thermal(thermalMost)).append(heldMost < 0 ? "." : String.format(Locale.ROOT, "; the clocks were held down by %.0f%% at most.", heldMost * 100)).append('\n');
        s.append("Core's helper (ADB): ").append(helperGone == 0 ? "on all the time.\n" : "went off " + helperGone + (helperGone == 1 ? " time" : " times") + (helperWas ? "; on now.\n" : "; OFF now.\n"));
        if (!slow.isEmpty()) { s.append("Slowest steps:\n"); for (Object[] x : slow) s.append("  ").append(x[0]).append(" ms  ").append(x[1]).append('\n'); }
        int from = Math.max(0, lines.size() - Math.max(0, most)); s.append('\n'); if (from + dropped > 0) s.append("(").append(from + dropped).append(" older lines left out)\n");
        for (int i = from; i < lines.size(); i++) s.append(lines.get(i)).append('\n');
        return s.toString();
    }
}
