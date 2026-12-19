package com.meridian.core.auralis;

import android.content.Context;
import android.content.pm.PackageManager;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;
import meridian.voice.aurora.AuroraLook;

/**
 * Aurora's look for the Board: her master switch, each model pack's files on disk (sizes, not a remembered "done"),
 * a download running, the microphone permission. Cheap: file sizes and two flags, nothing is started.
 */
public final class AuroraProbe implements Probe {
    private final Context c;
    public AuroraProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "voice/aurora"; }
    @Override public long maxAgeMs() { return 10_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        boolean on = AuralisKeep.enabled(c);
        out.add(AuroraLook.power(on));
        String busy = AuralisModels.busyId();
        for (AuralisModels.Pack p : AuralisModels.PACKS) {
            long[] want = new long[p.files.size()], have = new long[p.files.size()];
            for (int i = 0; i < want.length; i++) {
                AuralisModels.F f = p.files.get(i);
                File x = AuralisModels.file(c, p, f.name);
                want[i] = f.size; have[i] = x.isFile() ? x.length() : -1;
            }
            out.add(AuroraLook.pack(p.id, p.title, want, have, p.id.equals(busy), AuralisModels.busyProgress()));
        }
        out.add(AuroraLook.mic(on, c.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED));
        return out;
    }
}
