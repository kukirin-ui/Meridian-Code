// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/lang/Bergamot.java, whole file (lines 1-36)
package com.meridian.core.lang;

/**
 * 3.0.00: the native engine of Core · Translator (libmeridian_lang.so: Mozilla's Bergamot, the engine inside Firefox
 * Translations; built by tools/translator/build.sh). Used only in Core's ":lang" process, by LangProvider, so a fault in
 * the engine ends that process and never Core itself. arm64-v8a phones only.
 */
final class Bergamot {
    private Bergamot() { }

    private static volatile String loadError = null;
    private static volatile boolean loaded = false;

    /** Loads the library once. Returns null when it is there, otherwise why not. */
    static synchronized String ready() {
        if (loaded) return null;
        if (loadError != null) return loadError;
        try {
            System.loadLibrary("meridian_lang");
            loaded = true;
            return null;
        } catch (Throwable t) {
            loadError = "this phone has no Translator engine (" + t.getMessage() + "); it ships for 64-bit ARM phones";
            return loadError;
        }
    }

    /** A model from a YAML config (absolute paths). Throws IllegalStateException with the engine's reason. */
    static native long load(String config);

    /** Plain UTF-8 text in and out. */
    static native byte[] translate(long model, byte[] text);

    static native void free(long model);
}
