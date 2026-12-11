package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class HomophoneReplacerConfig, in Java: the same fields, which the native library reads by name. */
public class HomophoneReplacerConfig {
    public String dictDir = "";
    public String lexicon = "";
    public String ruleFsts = "";
    public HomophoneReplacerConfig() { }
    public HomophoneReplacerConfig(String dictDir, String lexicon, String ruleFsts) { this.dictDir = dictDir; this.lexicon = lexicon; this.ruleFsts = ruleFsts; }
}
