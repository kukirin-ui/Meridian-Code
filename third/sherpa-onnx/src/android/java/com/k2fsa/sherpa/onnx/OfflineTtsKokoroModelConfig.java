package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OfflineTtsKokoroModelConfig, in Java: the same fields, which the native library reads by name. */
public class OfflineTtsKokoroModelConfig {
    public String model = "";
    public String voices = "";
    public String tokens = "";
    public String dataDir = "";
    public String lexicon = "";
    public String lang = "";
    public String dictDir = "";
    public float lengthScale = 1.0f;
    public OfflineTtsKokoroModelConfig() { }
    public OfflineTtsKokoroModelConfig(String model, String voices, String tokens, String dataDir, String lexicon, String lang, String dictDir, float lengthScale) { this.model = model; this.voices = voices; this.tokens = tokens; this.dataDir = dataDir; this.lexicon = lexicon; this.lang = lang; this.dictDir = dictDir; this.lengthScale = lengthScale; }
}
