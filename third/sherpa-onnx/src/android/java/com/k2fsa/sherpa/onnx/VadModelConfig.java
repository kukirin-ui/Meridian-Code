package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class VadModelConfig, in Java: the same fields, which the native library reads by name. */
public class VadModelConfig {
    public SileroVadModelConfig sileroVadModelConfig = new SileroVadModelConfig();
    public TenVadModelConfig tenVadModelConfig = new TenVadModelConfig();
    public int sampleRate = 16000;
    public int numThreads = 1;
    public String provider = "cpu";
    public boolean debug = false;
    public VadModelConfig() { }
    public VadModelConfig(SileroVadModelConfig sileroVadModelConfig, TenVadModelConfig tenVadModelConfig, int sampleRate, int numThreads, String provider, boolean debug) { this.sileroVadModelConfig = sileroVadModelConfig; this.tenVadModelConfig = tenVadModelConfig; this.sampleRate = sampleRate; this.numThreads = numThreads; this.provider = provider; this.debug = debug; }
}
