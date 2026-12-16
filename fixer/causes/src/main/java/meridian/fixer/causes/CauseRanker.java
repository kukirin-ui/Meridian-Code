package meridian.fixer.causes;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import meridian.fixer.checks.Check;

/**
 * From the causes the families proposed to the ones shown, strongest first, at most three. The evidence guard:
 *   - a cause one of whose contradicting checks PASSED is dropped (the checks disproved it)
 *   - a HIGH cause whose required checks did not all show their expected result becomes MEDIUM, and says why
 *   - a check that did not run (UNKNOWN) never counts as proof
 * Ranking works on copies: one investigation must not permanently lower a cause reused by a later ranking.
 * When nothing is left, the finding says so instead of claiming a cause.
 */
public final class CauseRanker {
    private CauseRanker() { }
    public static final int SHOWN = 3;

    public static List<Cause> rank(List<Cause> proposed, List<Check.Outcome> outcomes, String primaryFamily, String keyLine, int cascade) {
        Map<String, Check.Outcome> by = new HashMap<>();
        for (Check.Outcome o : outcomes) by.put(o.check.id, o);
        List<Cause> kept = new ArrayList<>();
        for (Cause original : proposed) {
            boolean disproved = false;
            for (String id : original.contradicts) { Check.Outcome o = by.get(id); if (o != null && o.is(Check.Result.PASS)) { disproved = true; break; } }
            if (disproved) continue;
            Cause c = new Cause(original.id, original.family, original.text, original.confidence(), original.stated,
                original.evidence(), original.requires, original.contradicts);
            if (c.confidence() == Cause.Confidence.HIGH) {
                for (Cause.Requirement r : c.requires) {
                    Check.Outcome o = by.get(r.checkId);
                    if (o == null || o.result != r.expected) { c.lower("Confidence reduced: one or more required checks did not pass."); break; }
                }
            }
            kept.add(c);
        }
        if (kept.isEmpty()) {
            List<String> ev = new ArrayList<>();
            if (keyLine != null && !keyLine.isEmpty()) ev.add("error line: " + keyLine);
            if (cascade > 0) ev.add(cascade + " further error lines followed the first one");
            kept.add(new Cause("unrecognised", primaryFamily, "unknown".equals(primaryFamily)
                ? "No diagnostic method recognises this error yet. Nothing is claimed about its cause."
                : "The kind of failure is recognised, but the checks could not narrow down a cause.", Cause.Confidence.LOW, false, ev, null, null));
        }
        kept.sort((a, b) -> a.confidence().ordinal() - b.confidence().ordinal());   /* stable: the families' own order inside a level */
        List<Cause> out = new ArrayList<>(); Set<String> seen = new LinkedHashSet<>();
        for (Cause c : kept) if (seen.add(c.id) && out.size() < SHOWN) out.add(c);
        return out;
    }
}
