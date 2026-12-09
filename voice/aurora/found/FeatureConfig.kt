// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/k2fsa/sherpa/onnx/FeatureConfig.kt, whole file (lines 1-12)
package com.k2fsa.sherpa.onnx

data class FeatureConfig(
    var sampleRate: Int = 16000,
    var featureDim: Int = 80,
    var dither: Float = 0.0f
)

fun getFeatureConfig(sampleRate: Int, featureDim: Int): FeatureConfig {
    return FeatureConfig(sampleRate = sampleRate, featureDim = featureDim)
}
