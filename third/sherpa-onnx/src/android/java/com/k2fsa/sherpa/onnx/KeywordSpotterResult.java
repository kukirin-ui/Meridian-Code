package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class KeywordSpotterResult, in Java: the same fields, which the native library reads by name. */
public class KeywordSpotterResult {
    public String keyword;
    public String[] tokens;
    public float[] timestamps;
    public KeywordSpotterResult() { }
    public KeywordSpotterResult(String keyword, String[] tokens, float[] timestamps) { this.keyword = keyword; this.tokens = tokens; this.timestamps = timestamps; }
}
