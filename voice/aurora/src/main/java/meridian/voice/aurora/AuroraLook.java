package meridian.voice.aurora;

import java.util.Locale;
import meridian.checks.pulse.Fact;

/**
 * What the Board is told about Aurora, decided from what was seen: each model pack's files and their sizes on disk, a
 * download running, the master switch, the microphone permission. Pure; AuroraProbe (Core) reads the phone.
 */
public final class AuroraLook {
    private AuroraLook() { }

    /** a model pack: want[i] is the size its file i must have, have[i] the size on disk (-1: no file) */
    public static Fact.Draft pack(String id, String title, long[] want, long[] have, boolean downloading, float progress) {
        if (want.length != have.length) throw new IllegalArgumentException("one size on disk for each file of " + id);
        int right = 0, there = 0; long need = 0;
        for (int i = 0; i < want.length; i++) {
            if (have[i] >= 0) there++;
            if (have[i] == want[i]) right++;
            need += want[i];
        }
        String files = right + " of " + want.length + " files the right size";
        String mb = String.format(Locale.ROOT, "%.0f MB", need / 1e6);
        if (right == want.length) return Fact.ok(id, title + " is on the phone.").have(mb).evidence(files);
        if (downloading) {
            int pc = Math.max(0, Math.min(100, Math.round(progress * 100)));
            return Fact.draft(id, Fact.State.WORKING, title + " is downloading (" + pc + " %).").have(pc + " %").want(mb).evidence(files);
        }
        if (there == 0) return Fact.missing(id, title + " is not on the phone yet.").want(mb).evidence(files).repair("setup");
        return Fact.failed(id, title + " is incomplete or damaged: " + (want.length - right) + " of " + want.length + " files are missing or the wrong size.")
            .want(mb).evidence(files).repair("setup");
    }

    /** the microphone: only a problem while Aurora is on; only the owner can allow it */
    public static Fact.Draft mic(boolean auroraOn, boolean allowed) {
        if (!auroraOn) return Fact.draft("mic", Fact.State.OFF, "Aurora is switched off, so the microphone is not used.").evidence("master switch off");
        if (allowed) return Fact.ok("mic", "Aurora may use the microphone.").evidence("RECORD_AUDIO granted");
        return Fact.missing("mic", "Aurora cannot hear you: the microphone is not allowed for Meridian Core. Allow it in Core › Voice.")
            .evidence("RECORD_AUDIO not granted").needsYou();
    }

    /** the master switch itself */
    public static Fact.Draft power(boolean on) {
        return on ? Fact.ok("power", "Aurora is on.").evidence("master switch on")
                  : Fact.draft("power", Fact.State.OFF, "Aurora is switched off by you.").evidence("master switch off");
    }
}
