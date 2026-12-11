package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OfflineTtsZipVoiceModelConfig, in Java: the same fields, which the native library reads by name. */
public class OfflineTtsZipVoiceModelConfig {
    public String tokens = "";
    public String encoder = "";
    public String decoder = "";
    public String vocoder = "";
    public String dataDir = "";
    public String lexicon = "";
    public float featScale = 0.1f;
    public float tShift = 0.5f;
    public float targetRms = 0.1f;
    public float guidanceScale = 1.0f;
    public OfflineTtsZipVoiceModelConfig() { }
    public OfflineTtsZipVoiceModelConfig(String tokens, String encoder, String decoder, String vocoder, String dataDir, String lexicon, float featScale, float tShift, float targetRms, float guidanceScale) { this.tokens = tokens; this.encoder = encoder; this.decoder = decoder; this.vocoder = vocoder; this.dataDir = dataDir; this.lexicon = lexicon; this.featScale = featScale; this.tShift = tShift; this.targetRms = targetRms; this.guidanceScale = guidanceScale; }
}
