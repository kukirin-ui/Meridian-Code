package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OfflineTtsSupertonicModelConfig, in Java: the same fields, which the native library reads by name. */
public class OfflineTtsSupertonicModelConfig {
    public String durationPredictor = "";
    public String textEncoder = "";
    public String vectorEstimator = "";
    public String vocoder = "";
    public String ttsJson = "";
    public String unicodeIndexer = "";
    public String voiceStyle = "";
    public OfflineTtsSupertonicModelConfig() { }
    public OfflineTtsSupertonicModelConfig(String durationPredictor, String textEncoder, String vectorEstimator, String vocoder, String ttsJson, String unicodeIndexer, String voiceStyle) { this.durationPredictor = durationPredictor; this.textEncoder = textEncoder; this.vectorEstimator = vectorEstimator; this.vocoder = vocoder; this.ttsJson = ttsJson; this.unicodeIndexer = unicodeIndexer; this.voiceStyle = voiceStyle; }
}
