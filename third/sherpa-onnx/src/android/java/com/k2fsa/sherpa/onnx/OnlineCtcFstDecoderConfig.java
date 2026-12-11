package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OnlineCtcFstDecoderConfig, in Java: the same fields, which the native library reads by name. */
public class OnlineCtcFstDecoderConfig {
    public String graph = "";
    public int maxActive = 3000;
    public OnlineCtcFstDecoderConfig() { }
    public OnlineCtcFstDecoderConfig(String graph, int maxActive) { this.graph = graph; this.maxActive = maxActive; }
}
