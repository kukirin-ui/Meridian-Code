package meridian.agent.turn;

/** The turn's quality setting, written in Java from the old shell's smali (agent/AgentQuality, Mode, Resolved). */
public final class AgentQuality {
    private AgentQuality() { }

    public enum Mode { FAST, BALANCED, MAX }

    public static final class Resolved {
        public final Mode mode; public final int stepBudget; public final boolean review; public final double minCostCapUsd;
        public Resolved(Mode mode, int stepBudget, boolean review, double minCostCapUsd) { this.mode = mode; this.stepBudget = stepBudget; this.review = review; this.minCostCapUsd = minCostCapUsd; }
    }

    /** "max" and "fast" (any case); anything else, null included, is BALANCED */
    public static Mode parse(String s) {
        if (s == null) return Mode.BALANCED;
        s = s.toLowerCase();
        return s.equals("max") ? Mode.MAX : s.equals("fast") ? Mode.FAST : Mode.BALANCED;
    }

    /** FAST: 4 to 8 steps; MAX: 24 steps and a review; BALANCED: 4 to 24 steps */
    public static Resolved resolve(Mode m, int steps, double capUsd) {
        switch (m) {
            case FAST: return new Resolved(m, Math.min(8, Math.max(4, steps)), false, capUsd);
            case MAX: return new Resolved(m, 24, true, capUsd);
            default: return new Resolved(m, Math.max(4, Math.min(24, steps)), false, capUsd);
        }
    }
}
