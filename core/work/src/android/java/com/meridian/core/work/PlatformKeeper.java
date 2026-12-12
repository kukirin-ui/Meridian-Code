package com.meridian.core.work;

import android.content.Context;

import com.meridian.core.data.FamilyDataProvider;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

import meridian.hardware.platform.Platform;
import meridian.hardware.platform.PlatformApp;

/**
 * prm.platform: the phone's Hardware Capability Profile (hardware/platform Platform), Core's one builder of it. Built at
 * Core's start when there is none or its key changed (the build fingerprint, the security patch, the read level: app, or
 * shell once wireless debugging is paired), kept in Core's files and published for every app. A temperature or a clock is
 * never a reason to build: those are tlm.phone's (PhoneReader). Blocks while the shell reads: never on the main thread.
 */
public final class PlatformKeeper {
    private PlatformKeeper() { }

    private static volatile String kept;
    private static final String FILE = "platform.json";

    /** the kept profile, without building: null when there is none yet */
    public static String profile(Context c) {
        String k = kept;
        if (k != null) return k;
        try { File f = new File(c.getFilesDir(), FILE); if (f.isFile()) kept = k = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); } catch (Throwable t) { }
        return k;
    }

    /** build when there is no profile or its key changed, publish it either way; force builds again */
    public static synchronized String ensure(Context c, boolean force) {
        Context ac = c.getApplicationContext();
        Elev.Result probe = Elev.run(ac, "echo ok");
        boolean shell = probe.ok && probe.code == 0 && probe.out != null && probe.out.trim().equals("ok");
        String key = Platform.key(PlatformApp.fingerprint(), PlatformApp.patch(), shell ? "shell" : "app");
        String have = profile(ac);
        if (force || have == null || !have.contains("\"key\":" + org.json.JSONObject.quote(key))) {
            String raw = PlatformApp.read(ac);
            if (shell) { Elev.Result r = Elev.run(ac, Platform.cmd()); if (r.ok && r.out != null) raw = raw + r.out; }
            have = Platform.json(Platform.build(raw, System.currentTimeMillis(), key));
            try { Files.write(new File(ac.getFilesDir(), FILE).toPath(), have.getBytes(StandardCharsets.UTF_8)); } catch (Throwable t) { }
            kept = have;
        }
        FamilyDataProvider.publish(ac, "prm.platform", have);
        return have;
    }
}
