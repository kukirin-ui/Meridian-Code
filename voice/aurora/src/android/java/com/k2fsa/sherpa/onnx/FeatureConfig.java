package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class FeatureConfig, in Java: the same fields, which the native library reads by name. */
public class FeatureConfig {
    public int sampleRate = 16000;
    public int featureDim = 80;
    public float dither = 0.0f;
    public FeatureConfig() { }
    public FeatureConfig(int sampleRate, int featureDim, float dither) { this.sampleRate = sampleRate; this.featureDim = featureDim; this.dither = dither; }
}
