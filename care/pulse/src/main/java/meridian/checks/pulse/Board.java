package meridian.checks.pulse;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * The one truth about the phone: every station's facts, as its probe last saw them. Readers (Health, Setup, Pulse, the
 * Deck, the Voice page, Aurora) only read it; none keeps a copy of another part's state.
 *
 * A probe's report replaces all facts of its station: what it no longer reports is gone. A state that holds keeps its
 * "since"; a change is returned (and kept among the recent ones) so the Journal can write it down. A check that fails is
 * a fact of its own (owner:check, failed), and the station's other facts turn unknown: an old "ok" is not shown as if
 * it were still seen.
 */
public final class Board {

    public static final int RECENT = 200;
    public static final String CHECK = "check";

    /** one change of one fact: from null = it appeared, to null = it went away */
    public static final class Change {
        public final String id; public final Fact.State from, to; public final String words; public final long at;
        Change(String id, Fact.State from, Fact.State to, String words, long at) { this.id = id; this.from = from; this.to = to; this.words = words; this.at = at; }
        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id); m.put("from", from == null ? null : from.word()); m.put("to", to == null ? null : to.word());
            m.put("words", words); m.put("at", at);
            return m;
        }
        @Override public String toString() { return id + ": " + (from == null ? "new" : from.word()) + " -> " + (to == null ? "gone" : to.word()); }
    }

    private final Map<String, Fact> facts = new TreeMap<>();
    private final Map<String, Long> lookedAt = new HashMap<>(), took = new HashMap<>();
    private final Deque<Change> recent = new ArrayDeque<>();

    /** owner's probe looked at now and took ms: its facts replace the ones it had */
    public synchronized List<Change> report(String owner, List<Fact.Draft> drafts, long now, long ms) {
        checkOwner(owner);
        Map<String, Fact> next = new LinkedHashMap<>();
        for (Fact.Draft d : drafts) {
            String id = owner + ":" + d.part;
            if (next.containsKey(id)) throw new IllegalArgumentException(owner + " reported " + id + " twice");
            Fact old = facts.get(id);
            long since = old != null && old.state == d.state ? old.since : now;
            next.put(id, new Fact(id, owner, d.state, d.words, d.have, d.want, d.evidence, d.repair, d.needsYou, now, since));
        }
        return replace(owner, next, now, ms);
    }

    /** owner's probe could not look: one failed fact says why, the others are kept as unknown */
    public synchronized List<Change> failed(String owner, String why, long now, long ms) {
        checkOwner(owner);
        String w = why == null || why.trim().isEmpty() ? "no reason given" : why.trim();
        Map<String, Fact> next = new LinkedHashMap<>();
        String checkId = owner + ":" + CHECK;
        for (Fact f : facts.values()) {
            if (!f.owner.equals(owner) || f.id.equals(checkId)) continue;
            long since = f.state == Fact.State.UNKNOWN ? f.since : now;
            next.put(f.id, new Fact(f.id, owner, Fact.State.UNKNOWN, f.words, f.have, f.want, "not seen now: the check failed", f.repair, false, now, since));
        }
        Fact old = facts.get(checkId);
        next.put(checkId, new Fact(checkId, owner, Fact.State.FAILED, "Core could not check this part: " + w, "", "", w, "", false, now,
            old != null && old.state == Fact.State.FAILED ? old.since : now));
        return replace(owner, next, now, ms);
    }

    private List<Change> replace(String owner, Map<String, Fact> next, long now, long ms) {
        List<Change> out = new ArrayList<>();
        for (Fact f : new ArrayList<>(facts.values())) {
            if (!f.owner.equals(owner)) continue;
            Fact n = next.get(f.id);
            if (n == null) { facts.remove(f.id); out.add(new Change(f.id, f.state, null, f.words, now)); }
            else if (n.state != f.state) out.add(new Change(f.id, f.state, n.state, n.words, now));
        }
        for (Fact n : next.values()) {
            if (!facts.containsKey(n.id)) out.add(new Change(n.id, null, n.state, n.words, now));
            facts.put(n.id, n);
        }
        lookedAt.put(owner, now); took.put(owner, ms);
        for (Change c : out) { recent.addLast(c); while (recent.size() > RECENT) recent.removeFirst(); }
        return out;
    }

    private static void checkOwner(String owner) {
        if (owner == null || !owner.matches("[a-z0-9-]+/[a-z0-9-]+")) throw new IllegalArgumentException("an owner is a station id (area/station): " + owner);
    }

    /* ---------------------------------------------------------------- reading */

    public synchronized Fact get(String id) { return facts.get(id); }
    public synchronized List<Fact> all() { return new ArrayList<>(facts.values()); }
    public synchronized List<Fact> of(String owner) {
        List<Fact> out = new ArrayList<>();
        for (Fact f : facts.values()) if (f.owner.equals(owner)) out.add(f);
        return out;
    }
    /** what needs a look: a problem, or something only the owner can do */
    public synchronized List<Fact> needing() {
        List<Fact> out = new ArrayList<>();
        for (Fact f : facts.values()) if (f.needsYou || f.state.problem()) out.add(f);
        return out;
    }
    /** when owner's probe last looked (0: never) */
    public synchronized long lookedAt(String owner) { Long t = lookedAt.get(owner); return t == null ? 0 : t; }
    public synchronized long took(String owner) { Long t = took.get(owner); return t == null ? 0 : t; }
    public synchronized List<Change> recent() { return new ArrayList<>(recent); }

    /** the whole Board for a page or another app: counts, facts, the probes' looks and the recent changes */
    public synchronized Map<String, Object> toMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        int ok = 0, problems = 0, you = 0, unknown = 0, working = 0, off = 0;
        List<Object> fs = new ArrayList<>();
        for (Fact f : facts.values()) {
            fs.add(f.toMap());
            if (f.needsYou) you++;
            if (f.state.problem()) problems++;
            else if (f.state == Fact.State.OK) ok++;
            else if (f.state == Fact.State.UNKNOWN) unknown++;
            else if (f.state == Fact.State.WORKING) working++;
            else if (f.state == Fact.State.OFF) off++;
        }
        Map<String, Object> n = new LinkedHashMap<>();
        n.put("facts", facts.size()); n.put("ok", ok); n.put("problems", problems); n.put("needsYou", you);
        n.put("working", working); n.put("off", off); n.put("unknown", unknown);
        m.put("count", n);
        m.put("facts", fs);
        List<Object> ps = new ArrayList<>();
        for (Map.Entry<String, Long> e : new TreeMap<>(lookedAt).entrySet()) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("owner", e.getKey()); p.put("lookedAt", e.getValue()); p.put("tookMs", took.get(e.getKey()));
            ps.add(p);
        }
        m.put("probes", ps);
        List<Object> rc = new ArrayList<>();
        for (Change c : recent) rc.add(c.toMap());
        m.put("recent", rc);
        return m;
    }
}
