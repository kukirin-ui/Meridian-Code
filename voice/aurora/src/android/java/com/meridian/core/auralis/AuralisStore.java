package com.meridian.core.auralis;

import android.content.Context;
import android.util.Log;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

import meridian.kernel.rust.RustCore;

/**
 * What was learned, kept in Core's own files (auralis/state.json): the profile, its earlier revisions (so you can go back)
 * and the ledger. Derived measurements only: no sound is ever stored. The file is the one the Java learner wrote; the Rust
 * learner (kernel/rust) reads and writes it unchanged, so what a phone learned carries over. The old AuralisStore.kt.
 */
public final class AuralisStore {
    private AuralisStore() { }

    static File file(Context c) { File d = new File(c.getFilesDir(), "auralis"); d.mkdirs(); return new File(d, "state.json"); }

    /** a learner with what state.json holds; a file that cannot be read is logged and learning starts empty (as before) */
    static RustCore.Learner open(Context c) {
        File f = file(c);
        String text = "";
        if (f.exists()) {
            try { text = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); }
            catch (IOException e) { Log.w("Auralis", "state not read", e); }
        }
        try { return new RustCore.Learner("{}", text); }
        catch (IllegalArgumentException e) { Log.w("Auralis", "state not read: " + e.getMessage()); return new RustCore.Learner("{}", ""); }
    }

    /** written whole to a .part file, then renamed over state.json */
    static void save(Context c, RustCore.Learner L) {
        try {
            File f = file(c), tmp = new File(f.getPath() + ".part");
            Files.write(tmp.toPath(), L.call("state", "").getBytes(StandardCharsets.UTF_8));
            if (!tmp.renameTo(f)) Log.w("Auralis", "state not kept");
        } catch (IOException | RuntimeException e) { Log.w("Auralis", "state not saved", e); }
    }
}
