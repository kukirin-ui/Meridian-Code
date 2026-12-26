package meridian.core.work;

import java.util.Locale;

/**
 * Explicit Termux job kinds passed by WorkService callers so heavy Termux jobs (builds, benchmarks,
 * package/model downloads, search-index rebuilds, upkeep) ask the Governor with the right Rank and
 * resource share, while lightweight control, probe, or interactive scripts never get blocked.
 *
 * Callers declare what they are launching via Intent extra {@link #EXTRA}; script text is never
 * inspected or guessed.
 */
public final class TermuxJobClass {
    /** Intent extra (and Work.start JSON key) carrying the caller-declared Termux job kind. */
    public static final String EXTRA = "jobKind";

    private TermuxJobClass() { }

    public enum Kind {
        BUILD("build", 512, 2, false, false, false),
        /** a model being measured: the phone to itself (Governor Need.alone) */
        TEST("test", 0, 0, false, false, false),
        DOWNLOAD("download", 128, 0, true, true, true),
        INDEX("index", 256, 1, false, false, true),
        UPKEEP("upkeep", 64, 1, false, false, true),
        LIGHT("light", 0, 0, false, false, true);

        public final String govKind;
        public final long ramMb;
        public final int bigCores;
        public final boolean net;
        public final boolean mobileDataOk;
        public final boolean pausable;

        Kind(String govKind, long ramMb, int bigCores, boolean net, boolean mobileDataOk, boolean pausable) {
            this.govKind = govKind;
            this.ramMb = ramMb;
            this.bigCores = bigCores;
            this.net = net;
            this.mobileDataOk = mobileDataOk;
            this.pausable = pausable;
        }

        public boolean needsGovernor() {
            return this != LIGHT;
        }
    }

    /** the script on the cores its kind asks for: a build has the four fastest, a measurement every one; the rest stay on the saving cores of Core's line */
    public static String onItsCores(Kind k, String script) {
        return (k == Kind.BUILD ? TermuxWire.FAST : k == Kind.TEST ? TermuxWire.EVERY : "") + script;
    }

    /**
     * Maps an explicit caller-supplied {@link #EXTRA} value to a {@link Kind}.
     * Missing, blank, or unrecognized values default to {@link Kind#LIGHT}; script contents are never guessed.
     */
    public static Kind fromExtra(String raw) {
        if (raw == null) return Kind.LIGHT;
        String key = raw.trim().toLowerCase(Locale.ROOT);
        if (key.isEmpty()) return Kind.LIGHT;
        for (Kind k : Kind.values()) {
            if (k.govKind.equals(key)) return k;
        }
        return Kind.LIGHT;
    }
}
