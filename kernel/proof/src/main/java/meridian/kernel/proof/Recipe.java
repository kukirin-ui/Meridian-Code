package meridian.kernel.proof;

/**
 * When a fix that worked once may become a verified recipe. All three must PASS, measured, not assumed:
 *   necessity  without the fix the error comes back (the fix is what removed it, not chance)
 *   negative   the recipe's signs do not match cases that pass (it does not fire where nothing is wrong)
 *   goal       the job the user wanted still gets done (no fix that "works" by removing the work)
 * Anything not measured is UNKNOWN, and UNKNOWN is not a pass. A Risk (a rate of failures seen) carries no cause and is
 * never proven this way; it only goes to the detector and the morning report.
 */
public final class Recipe {
    public enum Mark { PASS, FAIL, UNKNOWN }

    public final Mark necessity, negative, goal;

    public Recipe(Mark necessity, Mark negative, Mark goal) {
        this.necessity = necessity == null ? Mark.UNKNOWN : necessity;
        this.negative = negative == null ? Mark.UNKNOWN : negative;
        this.goal = goal == null ? Mark.UNKNOWN : goal;
    }

    public boolean proven() { return necessity == Mark.PASS && negative == Mark.PASS && goal == Mark.PASS; }

    /** what is still missing before it is proven, in plain words */
    public String missing() {
        StringBuilder sb = new StringBuilder();
        if (necessity != Mark.PASS) sb.append(necessity == Mark.FAIL ? "the error did not come back without the fix; " : "not shown that the error comes back without the fix; ");
        if (negative != Mark.PASS) sb.append(negative == Mark.FAIL ? "it matches cases that pass; " : "not checked against cases that pass; ");
        if (goal != Mark.PASS) sb.append(goal == Mark.FAIL ? "the job no longer gets done; " : "not shown that the job still gets done; ");
        return sb.length() == 0 ? "" : sb.substring(0, sb.length() - 2);
    }
}
