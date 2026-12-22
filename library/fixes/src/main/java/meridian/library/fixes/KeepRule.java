package meridian.library.fixes;

import java.util.Map;

/**
 * What knowledge.keep asks before anything is stored: nothing becomes proven without a word of what ran. The same rule as the
 * page's (library/search meridian-library.js keep); the stores' own rules (CardRules, the Mind's trust, Episodes) still hold
 * after it, and an app can claim SOURCE at most.
 */
public final class KeepRule {
    private KeepRule() { }
    public static final String[] KINDS = { "fix", "lesson", "card", "note", "doc", "episode" };

    /** the kind of thing this input keeps, or null when it names none or more than one */
    public static String kind(Map<String, Object> in) {
        String k = null;
        for (String x : KINDS) if (in.get(x) instanceof Map) { if (k != null) return null; k = x; }
        return k;
    }
    /** null when it may be kept, else why not */
    public static String why(Map<String, Object> in) {
        String k = kind(in);
        if (k == null) return "say one thing to keep: a fix, a lesson, a card, a note, a doc or an episode";
        Map<?, ?> x = (Map<?, ?>) in.get(k);
        boolean ran = in.get("evidence") instanceof String && !((String) in.get("evidence")).trim().isEmpty();
        if ("fix".equals(k)) {
            Object tier = x.get("tier"); boolean proven = tier == null || "proven".equals(tier);
            Object cmd = x.get("test") instanceof Map ? ((Map<?, ?>) x.get("test")).get("cmd") : null;
            if (proven && (!ran || !(cmd instanceof String) || ((String) cmd).trim().isEmpty())) return "a proven fix names the test that passed and what ran it";
            if (!ran) return "a fix says what checked it";
        }
        if ("card".equals(k) && Boolean.TRUE.equals(x.get("confirm")) && !ran) return "a confirmed card says what confirmed it";
        if ("episode".equals(k) && x.get("reward") instanceof Number && ((Number) x.get("reward")).doubleValue() >= 1 && !(x.get("evidence") instanceof String && !((String) x.get("evidence")).trim().isEmpty())) return "work that passed says what checked it";
        return null;
    }
}
