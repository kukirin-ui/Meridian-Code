package meridian.library.refresh;

import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Fact;

/**
 * What the Board is told about what Aurora can know: how many manual and release cards this Core carries, and how many
 * the last refresh put into the Mind. Zero carried means the build left them out (she can explain nothing from them),
 * which is a failure of the build, not something to wait for. Pure; RefreshProbe (Core) reads the phone.
 */
public final class RefreshLook {
    private RefreshLook() { }

    /** shipped: cards in this Core; stored: ids the last refresh kept; refreshedFor: the versionCode it completed for (-1: partial) */
    public static List<Fact.Draft> look(int manualShipped, int releasesShipped, int manualStored, int releasesStored,
                                        long refreshedFor, long thisCode, boolean running) {
        List<Fact.Draft> out = new ArrayList<>();
        out.add(one("manual", "Aurora's manual", manualShipped, manualStored, refreshedFor, thisCode, running));
        out.add(one("releases", "The release history", releasesShipped, releasesStored, refreshedFor, thisCode, running));
        return out;
    }

    static Fact.Draft one(String part, String what, int shipped, int stored, long refreshedFor, long thisCode, boolean running) {
        String ev = shipped + " cards in this Core, " + stored + " kept in the Mind";
        if (shipped == 0) return Fact.failed(part, what + " is not inside this Core, so Aurora cannot answer from it. The build left it out.")
            .have("0 cards").evidence("meridian-docs resource not found in the APK");
        if (running) return Fact.draft(part, Fact.State.WORKING, what + " is being added to the Mind.").want(shipped + " cards").evidence(ev);
        if (refreshedFor != thisCode) return Fact.draft(part, refreshedFor == -1 ? Fact.State.DEGRADED : Fact.State.MISSING,
                refreshedFor == -1 ? what + " was only partly added to the Mind; Core tries again at its next start."
                                   : what + " of this version is not in the Mind yet; Core adds it at its start.")
            .have(stored + " cards").want(shipped + " cards").evidence(ev);
        if (stored < shipped) return Fact.draft(part, Fact.State.DEGRADED, what + ": only " + stored + " of " + shipped + " cards reached the Mind.")
            .have(stored + " cards").want(shipped + " cards").evidence(ev);
        return Fact.ok(part, what + " is in the Mind: " + shipped + " cards.").have(shipped + " cards").evidence(ev);
    }
}
