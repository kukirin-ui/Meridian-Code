package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OnlineTransducerModelConfig, in Java: the same fields, which the native library reads by name. */
public class OnlineTransducerModelConfig {
    public String encoder = "";
    public String decoder = "";
    public String joiner = "";
    public QnnConfig qnnConfig = new QnnConfig();
    public OnlineTransducerModelConfig() { }
    public OnlineTransducerModelConfig(String encoder, String decoder, String joiner, QnnConfig qnnConfig) { this.encoder = encoder; this.decoder = decoder; this.joiner = joiner; this.qnnConfig = qnnConfig; }
}
