package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class OnlineRecognizerConfig, in Java: the same fields, which the native library reads by name. */
public class OnlineRecognizerConfig {
    public FeatureConfig featConfig = new FeatureConfig();
    public OnlineModelConfig modelConfig = new OnlineModelConfig();
    public OnlineLMConfig lmConfig = new OnlineLMConfig();
    public OnlineCtcFstDecoderConfig ctcFstDecoderConfig = new OnlineCtcFstDecoderConfig();
    public HomophoneReplacerConfig hr = new HomophoneReplacerConfig();
    public EndpointConfig endpointConfig = new EndpointConfig();
    public boolean enableEndpoint = true;
    public String decodingMethod = "greedy_search";
    public int maxActivePaths = 4;
    public String hotwordsFile = "";
    public float hotwordsScore = 1.5f;
    public String ruleFsts = "";
    public String ruleFars = "";
    public float blankPenalty = 0.0f;
    public OnlineRecognizerConfig() { }
    public OnlineRecognizerConfig(FeatureConfig featConfig, OnlineModelConfig modelConfig, OnlineLMConfig lmConfig, OnlineCtcFstDecoderConfig ctcFstDecoderConfig, HomophoneReplacerConfig hr, EndpointConfig endpointConfig, boolean enableEndpoint, String decodingMethod, int maxActivePaths, String hotwordsFile, float hotwordsScore, String ruleFsts, String ruleFars, float blankPenalty) { this.featConfig = featConfig; this.modelConfig = modelConfig; this.lmConfig = lmConfig; this.ctcFstDecoderConfig = ctcFstDecoderConfig; this.hr = hr; this.endpointConfig = endpointConfig; this.enableEndpoint = enableEndpoint; this.decodingMethod = decodingMethod; this.maxActivePaths = maxActivePaths; this.hotwordsFile = hotwordsFile; this.hotwordsScore = hotwordsScore; this.ruleFsts = ruleFsts; this.ruleFars = ruleFars; this.blankPenalty = blankPenalty; }
}
