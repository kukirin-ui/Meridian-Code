// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Episodes.java, whole file (lines 1-84)
package com.meridian.core.mind;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * 3.0.00: the rules of an episode, Core's record of one piece of work: a task (prompt), the answer a model gave (reply), the
 * adapter slot it belongs to, and how it ended (reward 0..1, or unknown) with the evidence that measured it.
 *
 * Every family app writes its work here (Chat's answers and runs, the teacher's fixes, Parallel's repairs and Code on
 * request parts), so every app and every model reads one store: the most similar verified episodes as examples before a
 * task, and the training export for the adapters. A Sandbox or Termux run is where the work is checked; the episode in
 * Core, with its evidence and its Trust Ledger record, is the proof.
 *
 * Trust follows the Mind's one rule (a writer never labels itself above SOURCE; evidence raises it):
 *   reward 1 with evidence    VERIFIED   (a test, a check or a run passed: verify-pass)
 *   reward 0 with evidence    UNVERIFIED (it failed; kept, a failed answer next to a passing one is a preference pair)
 *   reward >= 0.5, no evidence INFERRED  (judged good, not run: a stronger model's verdict)
 *   anything else             UNVERIFIED (not known yet)
 * Plain Java (no Android, no org.json) so the rules are tested on the JVM.
 */
public final class Episodes {
    private Episodes() { }

    /** shapes, not caps (Constitution C7): one Binder call carries about 1 MB, and a prompt and an answer must fit in it */
    static final int TEXT_MAX = 64000, EVIDENCE_MAX = 200, NAME_MAX = 64;
    public static final double UNKNOWN = -1;

    /** why the episode cannot be stored, or null */
    public static String invalid(String slot, String prompt, String reply, double reward) {
        if (slot == null || !slot.matches("[a-z][a-z0-9-]{0,31}")) return "slot must be an adapter slot name (a-z, 0-9, -)";
        if (prompt == null || prompt.trim().isEmpty()) return "prompt is required";
        if (reply == null || reply.trim().isEmpty()) return "reply is required";
        if (prompt.length() > TEXT_MAX || reply.length() > TEXT_MAX) return "prompt and reply are " + TEXT_MAX + " characters at most each (send larger work in parts)";
        if (reward != UNKNOWN && (reward < 0 || reward > 1 || Double.isNaN(reward))) return "reward is 0..1, or left out when not known";
        return null;
    }

    /** the trust label an episode earns from its result (see the class comment) */
    public static Kernel.Trust trust(double reward, String evidence) {
        boolean ev = evidence != null && !evidence.trim().isEmpty();
        if (ev && reward >= 0.999) return Kernel.Trust.SOURCE.after("verify-pass");
        if (ev && reward >= 0 && reward <= 0.001) return Kernel.Trust.UNVERIFIED;
        if (!ev && reward >= 0.5) return Kernel.Trust.INFERRED;
        return Kernel.Trust.UNVERIFIED;
    }

    static final long DAY = 24L * 60 * 60 * 1000;
    /** an episode that never got a result waits this long for one; failed work stays this long as the losing side of a pair */
    static final long OPEN_DAYS = 90, FAILED_DAYS = 180;

    /**
     * Why the Caretaker retires an episode now, or null to keep it. Retired = moved to Core's retired records (restorable
     * for 90 days, then gone). Constitution C7: what the suite knows is never capped, so verified and judged work stays for
     * good; only work that never got a result, and failed work once it is old, leave.
     */
    public static String retireWhy(double reward, String trust, long ageMs) {
        Kernel.Trust t = Kernel.Trust.of(trust);
        if (t.ordinal() >= Kernel.Trust.INFERRED.ordinal()) return null;
        if (reward == UNKNOWN && ageMs > OPEN_DAYS * DAY) return "no result in " + OPEN_DAYS + " days";
        if (reward >= 0 && reward <= 0.001 && ageMs > FAILED_DAYS * DAY) return "failed, older than " + FAILED_DAYS + " days";
        return null;
    }

    /** the same task with the same answer is one episode, whoever sends it again (whitespace and case do not count) */
    public static String key(String slot, String prompt, String reply) {
        return sha256(slot + "\u0000" + norm(prompt) + "\u0000" + norm(reply));
    }

    static String norm(String s) { return s == null ? "" : s.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT); }

    public static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }

    static String sha256(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (byte x : d) b.append(String.format("%02x", x));
            return b.toString();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
