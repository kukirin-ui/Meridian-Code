package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OnlineRecognizerResult, in Java: the same fields, which the native library reads by name. */
public class OnlineRecognizerResult {
    public String text;
    public String[] tokens;
    public float[] timestamps;
    public float[] ysProbs;
    public OnlineRecognizerResult() { }
    public OnlineRecognizerResult(String text, String[] tokens, float[] timestamps, float[] ysProbs) { this.text = text; this.tokens = tokens; this.timestamps = timestamps; this.ysProbs = ysProbs; }
}
