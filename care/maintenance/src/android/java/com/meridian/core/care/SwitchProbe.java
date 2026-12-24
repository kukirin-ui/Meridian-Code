package com.meridian.core.care;

import android.content.Context;
import com.meridian.core.settings.SettingsApi;
import java.util.List;
import meridian.care.maintenance.SwitchLook;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;

/** The family's switches for the Board: which are off and what waits because of it. It reads Core's own record only. */
public final class SwitchProbe implements Probe {
    private final Context c;
    public SwitchProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "care/maintenance"; }
    @Override public long maxAgeMs() { return 10_000L; }
    @Override public List<Fact.Draft> look() { return SwitchLook.look(SettingsApi.state(c)); }
}
