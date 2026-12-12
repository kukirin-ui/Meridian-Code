package meridian.voice.aurora;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Aurora's master switch (Core › Aurora). Off means off, in all five apps: no listening, no wake word, no voice, no learning
 * from what she hears, no button, no first meeting, nothing that speaks up; the microphone is released and nothing comes
 * back after an update or a restart. What she learned and her settings are kept (reading them is allowed), so turning her
 * on again starts where she was. Pure (no Android): AuroraPowerTest checks it.
 */
public final class AuroraPower {
    private AuroraPower() { }

    /** what may still be asked while she is off: only reads, and the switch itself */
    static final Set<String> WHEN_OFF = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "power", "state", "models", "profile", "proposals", "ledger", "stop", "hush", "learnstop")));

    /** whether this op may run now */
    public static boolean allows(String op, boolean enabled) { return enabled || WHEN_OFF.contains(op); }

    /** the ears' decision with the switch: off never starts or notifies */
    public static EarsKeep.Act decide(boolean enabled, boolean wanted, boolean running, boolean permission, boolean visible) {
        return enabled ? EarsKeep.decide(wanted, running, permission, visible) : EarsKeep.Act.NONE;
    }

    /** the one sentence the pages show when she is off */
    public static final String OFF = "Aurora is off. Turn her on in Core › Aurora.";
}
