package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OnlineLMConfig, in Java: the same fields, which the native library reads by name. */
public class OnlineLMConfig {
    public String model = "";
    public float scale = 0.5f;
    public OnlineLMConfig() { }
    public OnlineLMConfig(String model, float scale) { this.model = model; this.scale = scale; }
}
