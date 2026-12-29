package meridian.core.ledger;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What the owner should hear in the morning about the night, from the Journal's own lines: what stopped and was started again,
 * where Heat Guard paused work, and what is still not well. What went wrong and came back by itself is left out, and a night in
 * which nothing happened says nothing. No sentence is made up: each one is the Journal's.
 */
public final class Morning {
    private Morning() { }
    /** the day's first look at the phone counts as the morning between these hours */
    public static final int FROM = 6, UNTIL = 12, LINES = 3;

    public static final class Report {
        public final String title, text; public final int things, open;
        Report(String title, String text, int things, int open) { this.title = title; this.text = text; this.things = things; this.open = open; }
    }

    /** whether this unlock is the morning's: the hour, today's date and the date of the last report */
    public static boolean due(int hour, String today, String last) { return hour >= FROM && hour < UNTIL && !today.equals(last); }

    /** entries: the Journal's lines, newest first, as find gives them; since: when the night began. null: nothing to say */
    public static Report of(List<Journal.Entry> entries, long since) {
        Map<String, List<Journal.Entry>> by = new LinkedHashMap<>();
        for (int i = entries.size() - 1; i >= 0; i--) {   /* oldest first */
            Journal.Entry e = entries.get(i);
            if (e.last < since || !(Journal.FAILURE.equals(e.kind) || Journal.CHANGE.equals(e.kind) || heat(e))) continue;
            by.computeIfAbsent(e.subject, k -> new ArrayList<>()).add(e);
        }
        List<String> open = new ArrayList<>(), done = new ArrayList<>();
        for (List<Journal.Entry> l : by.values()) {
            Journal.Entry first = l.get(0), last = l.get(l.size() - 1);
            long times = 0; for (Journal.Entry e : l) times += e.count;
            if (Journal.CHANGE.equals(last.kind)) {
                if (bad(last.to) && !bad(first.from)) open.add(last.words);   /* it was well in the evening, and it is not now */
            } else if (heat(last)) { if (!"goes on".equals(last.to)) open.add(last.words); else done.add(last.words); }
            else done.add(last.words + (times > 1 ? " (" + times + " times)" : ""));
        }
        int things = open.size() + done.size(); if (things == 0) return null;
        List<String> all = new ArrayList<>(open); all.addAll(done);
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < Math.min(LINES, all.size()); i++) b.append(i == 0 ? "" : "\n").append(all.get(i));
        if (all.size() > LINES) b.append("\nand ").append(all.size() - LINES).append(" more");
        String t = open.isEmpty() ? "Good morning. All is well; this happened in the night" : "Good morning. " + (open.size() == 1 ? "One thing needs" : open.size() + " things need") + " a look";
        return new Report(t, b.toString(), things, open.size());
    }
    private static boolean heat(Journal.Entry e) { return e.subject.startsWith("heat guard "); }
    /** the Board's words for a part that is not well (kernel/facts Fact.State.problem) */
    private static boolean bad(String state) { return "missing".equals(state) || "old".equals(state) || "degraded".equals(state) || "failed".equals(state); }
}
