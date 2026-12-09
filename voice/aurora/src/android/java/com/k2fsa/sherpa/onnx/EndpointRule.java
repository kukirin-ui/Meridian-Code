package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class EndpointRule, in Java: the same fields, which the native library reads by name. */
public class EndpointRule {
    public boolean mustContainNonSilence;
    public float minTrailingSilence;
    public float minUtteranceLength;
    public EndpointRule() { }
    public EndpointRule(boolean mustContainNonSilence, float minTrailingSilence, float minUtteranceLength) { this.mustContainNonSilence = mustContainNonSilence; this.minTrailingSilence = minTrailingSilence; this.minUtteranceLength = minUtteranceLength; }
}
