package meridian.fixer.families;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;

import meridian.fixer.evidence.Snapshot;

/**
 * Which kind of failure this is. Every family that shows signs is kept with what it matched; the primary is the surface
 * family (what the user was doing), unless that is known only from the command line while a root family matched the
 * error text itself. The others contribute, strongest first, at most three.
 */
public final class Classifier {
    public static final int MAX_CONTRIBUTING = 3;
    public static final String UNKNOWN = "unknown";

    /** what one sign matched */
    public static final class Match {
        public final String kind; public final String line; public final List<String> groups;
        Match(String kind, String line, List<String> groups) { this.kind = kind; this.line = line; this.groups = groups; }
    }
    public static final class Hit {
        public final Family family; public final int score; public final List<Match> found;
        Hit(Family family, int score, List<Match> found) { this.family = family; this.score = score; this.found = Collections.unmodifiableList(found); }
        boolean saidInOutput() { for (Match m : found) if (!"context".equals(m.kind)) return true; return false; }
    }
    public static final class Result {
        public final String primary; public final List<String> contributing; public final List<Hit> hits;
        Result(String primary, List<String> contributing, List<Hit> hits) { this.primary = primary; this.contributing = contributing; this.hits = hits; }
    }

    private final Map<String, Family> families = new LinkedHashMap<>();

    /** a new family, or a newer version of one with the same id */
    public Classifier register(Family f) { families.put(f.id, f); return this; }
    public Family family(String id) { return families.get(id); }

    public Result classify(Snapshot snap) {
        List<Hit> hits = new ArrayList<>();
        for (Family fam : families.values()) {
            int score = 0; List<Match> found = new ArrayList<>();
            for (Family.Sign s : fam.signs) {
                Matcher m = s.in(s.onCommand ? snap.cmd() : snap.body());
                if (!m.find()) continue;
                List<String> groups = new ArrayList<>();
                for (int g = 1; g <= m.groupCount(); g++) groups.add(m.group(g) == null ? "" : m.group(g));
                String line = m.group().trim().split("\n", 2)[0].trim();
                if (line.length() > 200) line = line.substring(0, 200);
                score += s.weight; found.add(new Match(s.onCommand ? "context" : s.kind, line, groups));
            }
            if (score > 0) hits.add(new Hit(fam, score, found));
        }
        hits.sort((a, b) -> Integer.compare(b.score, a.score));
        boolean rootHit = false;
        for (Hit h : hits) if (h.family.layer == Family.Layer.ROOT && h.saidInOutput()) { rootHit = true; break; }
        Hit primary = null;
        for (Hit h : hits) if (h.family.layer == Family.Layer.SURFACE && (h.saidInOutput() || !rootHit)) { primary = h; break; }
        if (primary == null && !hits.isEmpty()) primary = hits.get(0);
        List<String> contributing = new ArrayList<>();
        for (Hit h : hits) if (h != primary && contributing.size() < MAX_CONTRIBUTING) contributing.add(h.family.id);
        return new Result(primary == null ? UNKNOWN : primary.family.id, Collections.unmodifiableList(contributing), Collections.unmodifiableList(hits));
    }
}
