package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API's OnlineStream, in Java (the same native methods). */
public class OnlineStream {
    static { System.loadLibrary("sherpa-onnx-jni"); }
    public long ptr;
    public OnlineStream(long ptr) { if (ptr == 0L) throw new IllegalArgumentException("Failed to create native OnlineStream"); this.ptr = ptr; }
    public void acceptWaveform(float[] samples, int sampleRate) { acceptWaveform(ptr, samples, sampleRate); }
    public void inputFinished() { inputFinished(ptr); }
    public void setOption(String key, String value) { setOption(ptr, key, value); }
    public String getOption(String key) { return getOption(ptr, key); }
    public synchronized void release() { if (ptr != 0L) { delete(ptr); ptr = 0; } }
    @Override protected void finalize() { release(); }
    private native void acceptWaveform(long ptr, float[] samples, int sampleRate);
    private native void inputFinished(long ptr);
    private native void setOption(long ptr, String key, String value);
    private native String getOption(long ptr, String key);
    private native void delete(long ptr);
}
