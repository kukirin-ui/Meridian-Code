package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OfflineTtsMatchaModelConfig, in Java: the same fields, which the native library reads by name. */
public class OfflineTtsMatchaModelConfig {
    public String acousticModel = "";
    public String vocoder = "";
    public String lexicon = "";
    public String tokens = "";
    public String dataDir = "";
    public String dictDir = "";
    public float noiseScale = 1.0f;
    public float lengthScale = 1.0f;
    public OfflineTtsMatchaModelConfig() { }
    public OfflineTtsMatchaModelConfig(String acousticModel, String vocoder, String lexicon, String tokens, String dataDir, String dictDir, float noiseScale, float lengthScale) { this.acousticModel = acousticModel; this.vocoder = vocoder; this.lexicon = lexicon; this.tokens = tokens; this.dataDir = dataDir; this.dictDir = dictDir; this.noiseScale = noiseScale; this.lengthScale = lengthScale; }
}
