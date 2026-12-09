package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3: one stretch of speech the VAD found (made by the native library). */
public class SpeechSegment {
    public final long start; public final float[] samples;
    public SpeechSegment(long start, float[] samples) { this.start = start; this.samples = samples; }
}
