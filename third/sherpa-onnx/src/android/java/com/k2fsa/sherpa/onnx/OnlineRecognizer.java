package com.k2fsa.sherpa.onnx;

import android.content.res.AssetManager;

/** sherpa-onnx v2.0.3 Kotlin API's OnlineRecognizer, in Java (the same native methods). */
public class OnlineRecognizer {
    static { System.loadLibrary("sherpa-onnx-jni"); }
    public final OnlineRecognizerConfig config;
    private long ptr;
    public OnlineRecognizer(AssetManager assetManager, OnlineRecognizerConfig config) {
        this.config = config;
        ptr = assetManager != null ? newFromAsset(assetManager, config) : newFromFile(config);
        if (ptr == 0L) throw new IllegalArgumentException("Invalid OnlineRecognizerConfig: failed to create native OnlineRecognizer");
    }
    public synchronized void release() { if (ptr != 0L) { delete(ptr); ptr = 0; } }
    @Override protected void finalize() { release(); }
    public OnlineStream createStream() { return createStream(""); }
    public OnlineStream createStream(String hotwords) { return new OnlineStream(createStream(ptr, hotwords)); }
    public void reset(OnlineStream s) { reset(ptr, s.ptr); }
    public void decode(OnlineStream s) { decode(ptr, s.ptr); }
    public boolean isEndpoint(OnlineStream s) { return isEndpoint(ptr, s.ptr); }
    public boolean isReady(OnlineStream s) { return isReady(ptr, s.ptr); }
    public OnlineRecognizerResult getResult(OnlineStream s) { return getResult(ptr, s.ptr); }
    private native void delete(long ptr);
    private native long newFromAsset(AssetManager assetManager, OnlineRecognizerConfig config);
    private native long newFromFile(OnlineRecognizerConfig config);
    private native long createStream(long ptr, String hotwords);
    private native void reset(long ptr, long streamPtr);
    private native void decode(long ptr, long streamPtr);
    private native boolean isEndpoint(long ptr, long streamPtr);
    private native boolean isReady(long ptr, long streamPtr);
    private native OnlineRecognizerResult getResult(long ptr, long streamPtr);
}
