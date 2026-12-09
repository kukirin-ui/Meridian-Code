package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OnlineModelConfig, in Java: the same fields, which the native library reads by name. */
public class OnlineModelConfig {
    public OnlineTransducerModelConfig transducer = new OnlineTransducerModelConfig();
    public OnlineParaformerModelConfig paraformer = new OnlineParaformerModelConfig();
    public OnlineZipformer2CtcModelConfig zipformer2Ctc = new OnlineZipformer2CtcModelConfig();
    public OnlineNeMoCtcModelConfig neMoCtc = new OnlineNeMoCtcModelConfig();
    public OnlineToneCtcModelConfig toneCtc = new OnlineToneCtcModelConfig();
    public String tokens = "";
    public int numThreads = 1;
    public boolean debug = false;
    public String provider = "cpu";
    public String modelType = "";
    public String modelingUnit = "";
    public String bpeVocab = "";
    public OnlineModelConfig() { }
    public OnlineModelConfig(OnlineTransducerModelConfig transducer, OnlineParaformerModelConfig paraformer, OnlineZipformer2CtcModelConfig zipformer2Ctc, OnlineNeMoCtcModelConfig neMoCtc, OnlineToneCtcModelConfig toneCtc, String tokens, int numThreads, boolean debug, String provider, String modelType, String modelingUnit, String bpeVocab) { this.transducer = transducer; this.paraformer = paraformer; this.zipformer2Ctc = zipformer2Ctc; this.neMoCtc = neMoCtc; this.toneCtc = toneCtc; this.tokens = tokens; this.numThreads = numThreads; this.debug = debug; this.provider = provider; this.modelType = modelType; this.modelingUnit = modelingUnit; this.bpeVocab = bpeVocab; }
}
