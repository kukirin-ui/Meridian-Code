package com.meridian.core.auralis;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;

/**
 * Listening started from another Meridian app. Android lets only the app in front start the microphone, so the app opens this
 * screen of Core (invisible, a moment long): it asks for the microphone the first time, starts listening, and closes. Only
 * apps signed with the family key may open it (manifest permission). The old AuralisStart.kt.
 */
public class AuralisStart extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (!AuralisKeep.enabled(this)) { finish(); overridePendingTransition(0, 0); return; }   /* Aurora is off: nothing starts */
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) go();
        else requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, 44);
    }
    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) go(); else finish();
    }
    private void go() {
        try { startForegroundService(new Intent(this, AuralisService.class)); } catch (Throwable ignored) { }
        finish(); overridePendingTransition(0, 0);
    }
}
