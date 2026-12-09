// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/k2fsa/sherpa/onnx/QnnConfig.kt, whole file (lines 1-9)
package com.k2fsa.sherpa.onnx

data class QnnConfig(
    var backendLib: String = "",
    var contextBinary: String = "",
    var systemLib: String = "",
    var htpPerfMode: Boolean = false,
)
