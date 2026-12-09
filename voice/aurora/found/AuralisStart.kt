// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/AuralisStart.kt, whole file (lines 1-28)
package com.meridian.core.auralis

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle

/*
 * Auralis: listening started from another Meridian app. Android lets only the app in front start the microphone, so the
 * app opens this screen of Core (invisible, a moment long): it asks for the microphone the first time, starts listening,
 * and closes; you stay in your app. Only apps signed with the family key may open it (FAMILY_PREFS).
 */
class AuralisStart : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) go()
        else requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 44)
    }
    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, res: IntArray) {
        if (res.isNotEmpty() && res[0] == PackageManager.PERMISSION_GRANTED) go() else finish()
    }
    private fun go() {
        runCatching { startForegroundService(Intent(this, AuralisService::class.java)) }
        finish(); overridePendingTransition(0, 0)
    }
}
