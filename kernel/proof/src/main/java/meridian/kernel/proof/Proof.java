package meridian.kernel.proof;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * The Proof Engine's contract: a consequential action is an engineering transaction with eight parts. With any part
 * missing it stays a proposal. A model may draft the parts; this check, not the model, decides whether they are there.
 */
public final class Proof {
    private Proof() { }

    public static final String[] FIELDS = { "intent", "justification", "evidence", "preconditions", "expected", "verification", "rollback", "uncertainty" };

    /** The parts that are missing or empty (a list counts when it has one non-empty item; "rollback" may say "none: <why>"). */
    public static List<String> missing(Map<String, Object> p) {
        List<String> out = new ArrayList<>();
        for (String f : FIELDS) {
            Object v = p == null ? null : p.get(f);
            boolean has;
            if (v instanceof Collection) { has = false; for (Object o : (Collection<?>) v) if (o != null && !o.toString().trim().isEmpty()) has = true; }
            else has = v != null && !v.toString().trim().isEmpty();
            if (!has) out.add(f);
        }
        return out;
    }

    /** After the action: did the measured result meet the expectation? expectedMin..expectedMax, measured. */
    public static boolean verified(double measured, double expectedMin, double expectedMax) {
        return measured >= expectedMin && measured <= expectedMax;
    }
}
