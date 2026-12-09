package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class KeywordSpotterConfig, in Java: the same fields, which the native library reads by name. */
public class KeywordSpotterConfig {
    public FeatureConfig featConfig = new FeatureConfig();
    public OnlineModelConfig modelConfig = new OnlineModelConfig();
    public int maxActivePaths = 4;
    public String keywordsFile = "keywords.txt";
    public float keywordsScore = 1.5f;
    public float keywordsThreshold = 0.25f;
    public int numTrailingBlanks = 2;
    public KeywordSpotterConfig() { }
    public KeywordSpotterConfig(FeatureConfig featConfig, OnlineModelConfig modelConfig, int maxActivePaths, String keywordsFile, float keywordsScore, float keywordsThreshold, int numTrailingBlanks) { this.featConfig = featConfig; this.modelConfig = modelConfig; this.maxActivePaths = maxActivePaths; this.keywordsFile = keywordsFile; this.keywordsScore = keywordsScore; this.keywordsThreshold = keywordsThreshold; this.numTrailingBlanks = numTrailingBlanks; }
}
