package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class QnnConfig, in Java: the same fields, which the native library reads by name. */
public class QnnConfig {
    public String backendLib = "";
    public String contextBinary = "";
    public String systemLib = "";
    public boolean htpPerfMode = false;
    public QnnConfig() { }
    public QnnConfig(String backendLib, String contextBinary, String systemLib, boolean htpPerfMode) { this.backendLib = backendLib; this.contextBinary = contextBinary; this.systemLib = systemLib; this.htpPerfMode = htpPerfMode; }
}
