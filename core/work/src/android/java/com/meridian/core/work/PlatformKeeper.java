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
 * Meridian's own measurements (the Mind's build cards, through {@link Measures}) are the profile's "verified" rows: when
 * they change, the profile is made again from the kept read, without reading the phone again.
 */
public final class PlatformKeeper {
    private PlatformKeeper() { }

    private static volatile String kept;
    private static final String FILE = "platform.json", RAW = "platform.raw", CHANGED = "platform.changed";

    /** Core's Application hands in the measurements (==MEASURED lines from the Mind's build cards); none: no verified rows */
    public interface Measures { String lines(Context c); }
    private static volatile Measures measures;
    public static void measures(Measures m) { measures = m; }
    private static String measured(Context c) { try { Measures m = measures; String l = m == null ? null : m.lines(c); return l == null ? "" : l; } catch (Throwable t) { return ""; } }
    static String read(File f) { try { return f.isFile() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : null; } catch (Throwable t) { return null; } }
    static void write(File f, String s) { try { Files.write(f.toPath(), s.getBytes(StandardCharsets.UTF_8)); } catch (Throwable t) { android.util.Log.w("core.work", "the record was not written", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }

    /** the kept profile, without building: null when there is none yet */
    public static String profile(Context c) {
        String k = kept;
        if (k != null) return k;
        try { File f = new File(c.getFilesDir(), FILE); if (f.isFile()) kept = k = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); } catch (Throwable t) { /* The file is not on every phone; a missing node leaves the fallback. https://developer.android.com/reference/java/io/FileInputStream#FileInputStream(java.io.File) */ }
        return k;
    }

    /** a new firmware or security patch: what the phone answers differently since, kept until the next one. A read with the
     *  other rights (paired or not) under the same firmware is no update. */
    @SuppressWarnings("unchecked")
    private static void noteUpdate(Context c, String before, String raw, String key) {
        if (before == null) return;
        try {
            java.util.Map<String, Object> was = (java.util.Map<String, Object>) meridian.kernel.json.Json.parse(before);
            String old = Platform.firmware(String.valueOf(was.get("key")));
            if (old.isEmpty() || old.equals(Platform.firmware(key))) return;
            write(new File(c.getFilesDir(), CHANGED), Platform.changedLines(was, Platform.build(raw, 0, key)));
        } catch (RuntimeException e) { android.util.Log.w("core.work", "what the update changed was not worked out", e); }
    }

    /** build when there is no profile or its key changed, publish it either way; force builds again */
    public static synchronized String ensure(Context c, boolean force) {
        Context ac = c.getApplicationContext();
        Elev.Result probe = Elev.run(ac, "echo ok");
        boolean shell = probe.ok && probe.code == 0 && probe.out != null && probe.out.trim().equals("ok");
        String key = Platform.key(PlatformApp.fingerprint(), PlatformApp.patch(), shell ? "shell" : "app");
        String have = profile(ac), meas = measured(ac);
        File rawF = new File(ac.getFilesDir(), RAW), profF = new File(ac.getFilesDir(), FILE);
        String raw = read(rawF);
        boolean stale = force || have == null || raw == null || !have.contains("\"key\":" + org.json.JSONObject.quote(key));
        if (stale) {
            raw = PlatformApp.read(ac);
            if (shell) { Elev.Result r = Elev.run(ac, Platform.cmd()); if (r.ok && r.out != null) raw = raw + r.out; }
            write(rawF, raw);
            noteUpdate(ac, have, raw, key);
        }
        String measText = meas.isEmpty() ? "" : "==SRC app\n==MEASURED\n" + meas + (meas.endsWith("\n") ? "" : "\n");
        String prevMeas = read(new File(ac.getFilesDir(), "platform.measured"));
        if (stale || !measText.equals(prevMeas == null ? "" : prevMeas)) {
            String ch = read(new File(ac.getFilesDir(), CHANGED));
            have = Platform.json(Platform.build(raw + (ch == null || ch.isEmpty() ? "" : "==SRC app\n==CHANGED\n" + ch) + measText, System.currentTimeMillis(), key));
            write(profF, have); write(new File(ac.getFilesDir(), "platform.measured"), measText);
            kept = have;
        }
        FamilyDataProvider.publish(ac, "prm.platform", have);
        return have;
    }
}
