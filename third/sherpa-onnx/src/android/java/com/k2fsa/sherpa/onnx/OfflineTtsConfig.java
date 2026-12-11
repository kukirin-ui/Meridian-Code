package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OfflineTtsConfig, in Java: the same fields, which the native library reads by name. */
public class OfflineTtsConfig {
    public OfflineTtsModelConfig model = new OfflineTtsModelConfig();
    public String ruleFsts = "";
    public String ruleFars = "";
    public int maxNumSentences = 1;
    public float silenceScale = 0.2f;
    public OfflineTtsConfig() { }
    public OfflineTtsConfig(OfflineTtsModelConfig model, String ruleFsts, String ruleFars, int maxNumSentences, float silenceScale) { this.model = model; this.ruleFsts = ruleFsts; this.ruleFars = ruleFars; this.maxNumSentences = maxNumSentences; this.silenceScale = silenceScale; }
}
