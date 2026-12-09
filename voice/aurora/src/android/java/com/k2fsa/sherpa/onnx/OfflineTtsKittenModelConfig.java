package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OfflineTtsKittenModelConfig, in Java: the same fields, which the native library reads by name. */
public class OfflineTtsKittenModelConfig {
    public String model = "";
    public String voices = "";
    public String tokens = "";
    public String dataDir = "";
    public float lengthScale = 1.0f;
    public String lexicon = "";
    public OfflineTtsKittenModelConfig() { }
    public OfflineTtsKittenModelConfig(String model, String voices, String tokens, String dataDir, float lengthScale, String lexicon) { this.model = model; this.voices = voices; this.tokens = tokens; this.dataDir = dataDir; this.lengthScale = lengthScale; this.lexicon = lexicon; }
}
