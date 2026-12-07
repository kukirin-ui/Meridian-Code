package meridian.fixer.modelrepair;

/**
 * The three lines of the fix ladder, as data: one Repair asks all three, the line only changes what it is told and which of
 * Core's jobs answers it. Which server, model, build and settings answer a job is the engine's (Core's routing table, every
 * port its own station); the fixer never names a port.
 *
 *   1 FIXER   job "fix"     up to 12 small patches
 *   2 HELPER  job "helper"  the problem seen anew, earlier attempts as hypotheses
 *   3 JUDGE   job "judge"   an independent final review against the Sandbox's results
 */
public enum Role {
    FIXER(1, "fix", "fixer",
        "You fix bugs in programs. You answer only in the reply form you are given.", "", 1600, 3),
    HELPER(2, "helper", "helper",
        "You are an independent second debugger. Earlier attempts are hypotheses, not facts. Find an alternative evidence-backed cause, avoid failed changes, and answer only in the reply form you are given.",
        "Take an independent second pass. Treat earlier attempts as hypotheses, not facts. Read the original error, code, ICM evidence and debugger values again; identify a plausible alternative root cause, avoid every failed change listed above, and provide a distinct repair when the evidence supports one.",
        3000, 5),
    JUDGE(3, "judge", "judge",
        "You are an independent final reviewer. Compare candidate changes against actual Sandbox evidence; do not trust model confidence or explanations. Reject unsupported fixes and answer only in the reply form you are given.",
        "Act as an independent final reviewer. Compare the original failure, every prior candidate and its actual Sandbox result. Do not trust a model's explanation or confidence. Reject unsupported assumptions, identify the best evidence-backed root cause, and provide a repair only when the evidence supports it.",
        3000, 5);

    /** its number in the ladder (1, 2, 3) */
    public final int line;
    /** the job Core's routing table answers it with */
    public final String job;
    /** its name in records and notes */
    public final String id;
    /** what the model is in this line */
    public final String system;
    /** what it is asked to do ("" = the default: fix the cause of the failure) */
    public final String goal;
    /** how much of the library goes with the question: tokens, proven fixes */
    public final int knowledgeTokens, provenMax;

    Role(int line, String job, String id, String system, String goal, int knowledgeTokens, int provenMax) {
        this.line = line; this.job = job; this.id = id; this.system = system; this.goal = goal; this.knowledgeTokens = knowledgeTokens; this.provenMax = provenMax;
    }

    /** "fixer", "helper", "judge"; anything else is the fixer */
    public static Role of(String id) { for (Role r : values()) if (r.id.equals(id)) return r; return FIXER; }
}
