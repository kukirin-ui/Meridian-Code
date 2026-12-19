package meridian.checks.pulse;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * One thing that is true about the phone now, as its owner's probe saw it: Aurora's ears are on the phone, Termux is
 * missing, python 3.14 is installed, the microphone is not allowed. A fact is never typed by hand and never remembered:
 * a probe looked at reality (a file and its size, an app, a permission, a version) and wrote down what it saw and how.
 *
 * A probe writes {@link Draft}s; the Board turns them into facts (it adds the owner, when it was checked and since when
 * the state has held). Facts do not change: a new look makes new facts.
 */
public final class Fact {

    /** what the probe saw; problem() is what Health counts, needsYou is separate (only the owner can act) */
    public enum State {
        /** present and working */
        OK,
        /** being installed, downloaded, built or started right now */
        WORKING,
        /** wanted and not there */
        MISSING,
        /** there, but not the version this Core wants */
        OLD,
        /** there and running, but not fully (some of it fails, it is slow, a part is missing) */
        DEGRADED,
        /** there and not working */
        FAILED,
        /** switched off by the owner: not a problem */
        OFF,
        /** not known: the check could not look (Termux not connected, the check itself failed) */
        UNKNOWN;

        public boolean problem() { return this == MISSING || this == OLD || this == DEGRADED || this == FAILED; }
        public String word() { return name().toLowerCase(java.util.Locale.ROOT); }
        public static State of(String s) {
            try { return s == null ? UNKNOWN : valueOf(s.trim().toUpperCase(java.util.Locale.ROOT)); }
            catch (IllegalArgumentException e) { return UNKNOWN; }
        }
    }

    /** id is owner:part (voice/aurora:ears); words is one plain sentence for the owner of the phone */
    public final String id, owner, words, have, want, evidence, repair;
    public final State state;
    /** only the owner can act (a permission, an app to install, a choice); Core cannot do it */
    public final boolean needsYou;
    /** when the probe looked, and since when this state has held (the first look that saw it) */
    public final long checked, since;

    Fact(String id, String owner, State state, String words, String have, String want, String evidence, String repair,
         boolean needsYou, long checked, long since) {
        this.id = id; this.owner = owner; this.state = state; this.words = words; this.have = have; this.want = want;
        this.evidence = evidence; this.repair = repair; this.needsYou = needsYou; this.checked = checked; this.since = since;
    }

    /** the part after owner: (ears in voice/aurora:ears) */
    public String part() { return id.substring(owner.length() + 1); }

    public Map<String, Object> toMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id); m.put("owner", owner); m.put("state", state.word()); m.put("words", words);
        if (!have.isEmpty()) m.put("have", have);
        if (!want.isEmpty()) m.put("want", want);
        if (!evidence.isEmpty()) m.put("evidence", evidence);
        if (!repair.isEmpty()) m.put("repair", repair);
        m.put("needsYou", needsYou); m.put("checked", checked); m.put("since", since);
        return m;
    }

    @Override public String toString() { return id + " " + state.word() + (needsYou ? " (needs you)" : "") + ": " + words; }

    /** what a probe writes: part, state and words are required; the rest is what it knows */
    public static final class Draft {
        final String part; final State state; final String words;
        String have = "", want = "", evidence = "", repair = ""; boolean needsYou;

        Draft(String part, State state, String words) {
            if (part == null || part.isEmpty() || part.contains(" ")) throw new IllegalArgumentException("a fact's part is one word: " + part);
            if (state == null) throw new IllegalArgumentException("a fact needs a state: " + part);
            if (words == null || words.trim().isEmpty()) throw new IllegalArgumentException("a fact needs one sentence for the owner: " + part);
            this.part = part; this.state = state; this.words = words.trim();
        }
        /** the version (or size, count) that is there */
        public Draft have(String v) { have = v == null ? "" : v; return this; }
        /** the version this Core wants */
        public Draft want(String v) { want = v == null ? "" : v; return this; }
        /** what was looked at: "3 files, sizes match", "pm: com.termux not installed" */
        public Draft evidence(String v) { evidence = v == null ? "" : v; return this; }
        /** the action that fixes it (Health's Repair runs it), empty when none exists */
        public Draft repair(String v) { repair = v == null ? "" : v; return this; }
        /** only the owner can act */
        public Draft needsYou() { needsYou = true; return this; }
        public Draft needsYou(boolean b) { needsYou = b; return this; }
    }

    public static Draft draft(String part, State state, String words) { return new Draft(part, state, words); }
    public static Draft ok(String part, String words) { return new Draft(part, State.OK, words); }
    public static Draft missing(String part, String words) { return new Draft(part, State.MISSING, words); }
    public static Draft failed(String part, String words) { return new Draft(part, State.FAILED, words); }
}
