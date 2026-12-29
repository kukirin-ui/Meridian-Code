package meridian.care.maintenance;

import java.util.ArrayList;
import java.util.List;

import meridian.checks.pulse.Fact;
import meridian.core.settings.Suite;
import meridian.core.settings.Switches;

/**
 * The family's switches without a button (core/settings Switches) as the Board's facts. A switch that is off names its
 * repair, so Health offers to switch it on; Core never does that by itself. The Translator and large downloads on mobile data come
 * switched off, so that is no finding. Hard offline has its own place on Core's page.
 */
public final class SwitchLook {
    private SwitchLook() { }

    public static List<Fact.Draft> look(Suite.State s) {
        List<Fact.Draft> out = new ArrayList<>();
        for (String id : Switches.ids()) {
            if (Switches.on(s, id)) { out.add(Fact.ok(id, Switches.words(s, id))); continue; }
            Fact.Draft d = Fact.draft(id, Fact.State.OFF, Switches.words(s, id));
            out.add(Switches.offIsFine(id) ? d : d.repair(Switches.REPAIR + id));
        }
        if (s.netHard) out.add(Fact.draft("hard-offline", Fact.State.OFF, "Hard offline is on: nothing on this phone's Meridian or Termux reaches the internet. Core \u203a System \u203a Network switches it off."));
        return out;
    }
}
