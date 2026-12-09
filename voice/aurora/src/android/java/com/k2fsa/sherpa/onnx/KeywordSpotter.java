package com.k2fsa.sherpa.onnx;

import android.content.res.AssetManager;

/** sherpa-onnx v2.0.3 Kotlin API's KeywordSpotter, in Java (the same native methods). */
public class KeywordSpotter {
    static { System.loadLibrary("sherpa-onnx-jni"); }
    public final KeywordSpotterConfig config;
    private long ptr;
    public KeywordSpotter(AssetManager assetManager, KeywordSpotterConfig config) {
        this.config = config;
        ptr = assetManager != null ? newFromAsset(assetManager, config) : newFromFile(config);
        if (ptr == 0L) throw new IllegalArgumentException("Invalid KeywordSpotterConfig: failed to create native KeywordSpotter");
    }
    public synchronized void release() { if (ptr != 0L) { delete(ptr); ptr = 0; } }
    @Override protected void finalize() { release(); }
    public OnlineStream createStream() { return createStream(""); }
    public OnlineStream createStream(String keywords) { return new OnlineStream(createStream(ptr, keywords)); }
    public void decode(OnlineStream s) { decode(ptr, s.ptr); }
    public void reset(OnlineStream s) { reset(ptr, s.ptr); }
    public boolean isReady(OnlineStream s) { return isReady(ptr, s.ptr); }
    public KeywordSpotterResult getResult(OnlineStream s) { return getResult(ptr, s.ptr); }
    private native void delete(long ptr);
    private native long newFromAsset(AssetManager assetManager, KeywordSpotterConfig config);
    private native long newFromFile(KeywordSpotterConfig config);
    private native long createStream(long ptr, String keywords);
    private native boolean isReady(long ptr, long streamPtr);
    private native void decode(long ptr, long streamPtr);
    private native void reset(long ptr, long streamPtr);
    private native KeywordSpotterResult getResult(long ptr, long streamPtr);
}
