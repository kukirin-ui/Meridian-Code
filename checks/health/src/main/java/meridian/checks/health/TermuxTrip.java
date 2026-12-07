package meridian.checks.health;

import java.util.regex.Pattern;

/**
 * A round trip through the Termux bridge: the smallest job that proves the whole way works (Core asks Termux, Termux runs
 * a shell, the answer comes back). The job echoes a word only this trip knows; anything else is a failed trip.
 * Sending the job and waiting for its answer is the bridge's work (phone/); this says what to send and what came back.
 */
public final class TermuxTrip {
    private TermuxTrip() { }

    /** how long a trip may take before it counts as lost */
    public static final long TIMEOUT_MS = 30_000;

    /** the job: one line, no files, nothing installed; the nonce proves the answer is this trip's */
    public static String script(String nonce) {
        if (!nonce.matches("[A-Za-z0-9]{6,32}")) throw new IllegalArgumentException("nonce: 6 to 32 letters and digits");
        return "echo MERIDIAN_TRIP " + nonce + " $(id -u) && exit 0";
    }

    /** what came back: output null when nothing did within TIMEOUT_MS */
    public static SelfCheck.Trip judge(String nonce, String output, int code, long ms) {
        if (output == null || ms > TIMEOUT_MS) return new SelfCheck.Trip(false, ms, "");
        boolean seen = Pattern.compile("(?m)^MERIDIAN_TRIP " + Pattern.quote(nonce) + " \\d+\\s*$").matcher(output).find();
        if (seen && code == 0) return new SelfCheck.Trip(true, ms, output);
        return new SelfCheck.Trip(false, ms, output + (code == 0 ? "" : "\nexit " + code));
    }
}
