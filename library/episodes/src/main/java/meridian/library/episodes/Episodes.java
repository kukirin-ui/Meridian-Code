package meridian.library.episodes;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import meridian.kernel.trust.Trust;

/**
 * A piece of work and its result, as one episode: a prompt, a reply, a reward (0..1, or UNKNOWN) and its evidence.
 * Only evidence verifies: a writer's own word never does. The same task with the same answer is one episode. What the
 * suite has learned is never capped: verified and judged work stays for good; only work that never got a result, and old
 * failed work, are retired. The old Core's rules (Episodes, 3.0.00), unchanged.
 */
public final class Episodes {
    private Episodes() { }

    /** shapes, not caps: one Binder call carries about 1 MB, and a prompt and an answer must fit in it */
    public static final int TEXT_MAX = 64000, EVIDENCE_MAX = 200, NAME_MAX = 64;
    public static final double UNKNOWN = -1;
    public static final long DAY = 24L * 60 * 60 * 1000;
    /** an episode without a result waits this long for one; failed work stays this long as the losing side of a pair */
    public static final long OPEN_DAYS = 90, FAILED_DAYS = 180;

    /** why the episode cannot be stored, or null */
    public static String invalid(String slot, String prompt, String reply, double reward) {
        if (slot == null || !slot.matches("[a-z][a-z0-9-]{0,31}")) return "slot must be an adapter slot name (a-z, 0-9, -)";
        if (prompt == null || prompt.trim().isEmpty()) return "prompt is required";
        if (reply == null || reply.trim().isEmpty()) return "reply is required";
        if (prompt.length() > TEXT_MAX || reply.length() > TEXT_MAX) return "prompt and reply are " + TEXT_MAX + " characters at most each (send larger work in parts)";
        if (reward != UNKNOWN && (reward < 0 || reward > 1 || Double.isNaN(reward))) return "reward is 0..1, or left out when not known";
        return null;
    }

    /** the trust an episode earns: full reward with evidence VERIFIED; zero with evidence UNVERIFIED; half without evidence INFERRED */
    public static Trust trust(double reward, String evidence) {
        boolean ev = evidence != null && !evidence.trim().isEmpty();
        if (ev && reward >= 0.999) return Trust.SOURCE.after("verify-pass");
        if (ev && reward >= 0 && reward <= 0.001) return Trust.UNVERIFIED;
        if (!ev && reward >= 0.5) return Trust.INFERRED;
        return Trust.UNVERIFIED;
    }

    /** why the Caretaker retires an episode now, or null to keep it */
    public static String retireWhy(double reward, String trust, long ageMs) {
        Trust t = Trust.of(trust);
        if (t.ordinal() >= Trust.INFERRED.ordinal()) return null;
        if (reward == UNKNOWN && ageMs > OPEN_DAYS * DAY) return "no result in " + OPEN_DAYS + " days";
        if (reward >= 0 && reward <= 0.001 && ageMs > FAILED_DAYS * DAY) return "failed, older than " + FAILED_DAYS + " days";
        return null;
    }

    /** the same task with the same answer is one episode, whoever sends it again (spacing and case do not count) */
    public static String key(String slot, String prompt, String reply) {
        return sha256(slot + "\u0000" + norm(prompt) + "\u0000" + norm(reply));
    }

    static String norm(String s) { return s == null ? "" : s.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT); }

    public static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }

    static String sha256(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (byte x : d) b.append(String.format(Locale.ROOT, "%02x", x));
            return b.toString();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
