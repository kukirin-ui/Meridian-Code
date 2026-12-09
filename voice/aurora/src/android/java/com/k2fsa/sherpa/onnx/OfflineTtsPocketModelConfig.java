package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OfflineTtsPocketModelConfig, in Java: the same fields, which the native library reads by name. */
public class OfflineTtsPocketModelConfig {
    public String lmFlow = "";
    public String lmMain = "";
    public String encoder = "";
    public String decoder = "";
    public String textConditioner = "";
    public String vocabJson = "";
    public String tokenScoresJson = "";
    public int voiceEmbeddingCacheCapacity = 50;
    public OfflineTtsPocketModelConfig() { }
    public OfflineTtsPocketModelConfig(String lmFlow, String lmMain, String encoder, String decoder, String textConditioner, String vocabJson, String tokenScoresJson, int voiceEmbeddingCacheCapacity) { this.lmFlow = lmFlow; this.lmMain = lmMain; this.encoder = encoder; this.decoder = decoder; this.textConditioner = textConditioner; this.vocabJson = vocabJson; this.tokenScoresJson = tokenScoresJson; this.voiceEmbeddingCacheCapacity = voiceEmbeddingCacheCapacity; }
}
