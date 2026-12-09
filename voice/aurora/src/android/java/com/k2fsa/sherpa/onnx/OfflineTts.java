package com.k2fsa.sherpa.onnx;

import android.content.res.AssetManager;

/** sherpa-onnx v2.0.3 Kotlin API's OfflineTts, in Java: the calls Core uses (no callbacks), the same native methods. */
public class OfflineTts {
    static { System.loadLibrary("sherpa-onnx-jni"); }
    public OfflineTtsConfig config;
    private long ptr;
    public OfflineTts(AssetManager assetManager, OfflineTtsConfig config) {
        this.config = config;
        ptr = assetManager != null ? newFromAsset(assetManager, config) : newFromFile(config);
        if (ptr == 0L) throw new IllegalArgumentException("Invalid OfflineTtsConfig: failed to create native OfflineTts");
    }
    public int sampleRate() { return getSampleRate(ptr); }
    public int numSpeakers() { return getNumSpeakers(ptr); }
    public String lang() { return getLang(ptr); }
    public GeneratedAudio generate(String text, int sid, float speed) { return generateImpl(ptr, text, sid, speed); }
    public synchronized void release() { if (ptr != 0L) { delete(ptr); ptr = 0; } }
    @Override protected void finalize() { release(); }
    private native long newFromAsset(AssetManager assetManager, OfflineTtsConfig config);
    private native long newFromFile(OfflineTtsConfig config);
    private native void delete(long ptr);
    private native int getSampleRate(long ptr);
    private native int getNumSpeakers(long ptr);
    private native String getLang(long ptr);
    private native GeneratedAudio generateImpl(long ptr, String text, int sid, float speed);
}
