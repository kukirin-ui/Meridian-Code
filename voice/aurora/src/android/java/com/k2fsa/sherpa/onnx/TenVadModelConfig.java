package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class TenVadModelConfig, in Java: the same fields, which the native library reads by name. */
public class TenVadModelConfig {
    public String model = "";
    public float threshold = 0.5F;
    public float minSilenceDuration = 0.25F;
    public float minSpeechDuration = 0.25F;
    public int windowSize = 256;
    public float maxSpeechDuration = 5.0F;
    public TenVadModelConfig() { }
    public TenVadModelConfig(String model, float threshold, float minSilenceDuration, float minSpeechDuration, int windowSize, float maxSpeechDuration) { this.model = model; this.threshold = threshold; this.minSilenceDuration = minSilenceDuration; this.minSpeechDuration = minSpeechDuration; this.windowSize = windowSize; this.maxSpeechDuration = maxSpeechDuration; }
}
