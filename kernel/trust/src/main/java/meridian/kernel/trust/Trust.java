package meridian.kernel.trust;

import java.util.Locale;

/** Evidence labels, weakest first. A record only moves up on new evidence and moves down when a check fails. */
public enum Trust {
    UNVERIFIED, INFERRED, SOURCE, OBSERVED, VERIFIED;

    public static Trust of(String s) {
        if (s == null) return UNVERIFIED;
        try { return valueOf(s.trim().toUpperCase(Locale.ROOT)); } catch (IllegalArgumentException e) { return UNVERIFIED; }
    }

    /**
     * evidence: "verify-pass" (a test or measurement passed), "verify-fail", "measured" (observed directly),
     * "source" (taken from a documented source), "inferred" (concluded from other records), "confirm" (another app
     * independently reached the same record). Returns the new label.
     */
    public Trust after(String evidence) {
        if (evidence == null) return this;
        switch (evidence) {
            case "verify-pass": return VERIFIED;
            case "verify-fail": return this == VERIFIED || this == OBSERVED ? INFERRED : UNVERIFIED;
            case "measured": return max(this, OBSERVED);
            case "source": return max(this, SOURCE);
            case "inferred": return max(this, INFERRED);
            case "confirm": return this == UNVERIFIED ? INFERRED : this == INFERRED || this == SOURCE ? OBSERVED : this;
            default: return this;
        }
    }

    private static Trust max(Trust a, Trust b) { return a.ordinal() >= b.ordinal() ? a : b; }
}
