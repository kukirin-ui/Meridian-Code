package meridian.voice.ears;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.SpeechRecognizer;
import android.webkit.WebView;
import java.util.ArrayList;

/**
 * The page's startMeshListen and stopMeshListen, written in Java from the old Chat shell's smali (the runnables a0, x
 * and m(0); MainActivity.u, O, J, onPause, onResume, onDestroy, onRequestPermissionsResult 0x400; the listener k):
 * Android's speech recognizer, heard words to the page as they come (Heard), listening again 700 ms after each phrase
 * while the owner wants it and the app is in front.
 */
public final class Ears {
    public static final int PERMISSION_REQUEST = 0x400;
    final Activity act; final WebView web; final Handler h = new Handler(Looper.getMainLooper());
    SpeechRecognizer rec; Intent intent;
    /** s: the owner wants to listen; t: the recognizer listens now; u: the app is in front; v: the permission was asked; w: generation */
    boolean want, on, front = true, asked; int gen;

    public Ears(Activity act, WebView web) { this.act = act; this.web = web; }

    public void start() {
        act.runOnUiThread(() -> {
            want = true;
            if (!front) return;
            if (act.checkSelfPermission("android.permission.RECORD_AUDIO") == 0) { make(); if (!on) listen(); return; }
            if (!asked) { asked = true; act.requestPermissions(new String[] { "android.permission.RECORD_AUDIO" }, PERMISSION_REQUEST); }
        });
    }

    public void stop() {
        act.runOnUiThread(() -> { want = false; asked = false; gen++; on = false; if (rec != null) rec.cancel(); });
    }

    public void permissionResult() { if (want && front && act.checkSelfPermission("android.permission.RECORD_AUDIO") == 0) { make(); listen(); } }
    public void paused() { gen++; on = false; if (rec != null) try { rec.cancel(); } catch (Exception e) { android.util.Log.w("voice.ears", "the notification was not cleared", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } front = false; }
    public void resumed() { front = true; if (want && act.checkSelfPermission("android.permission.RECORD_AUDIO") == 0) { make(); listen(); } }
    public void destroyed() { front = false; want = false; gen++; if (rec != null) try { rec.destroy(); } catch (Exception e) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } rec = null; }

    /** u */
    void make() {
        if (rec != null || !SpeechRecognizer.isRecognitionAvailable(act)) return;
        try {
            rec = SpeechRecognizer.createSpeechRecognizer(act);
            if (rec == null) return;
            intent = new Intent("android.speech.action.RECOGNIZE_SPEECH")
                .putExtra("android.speech.extra.LANGUAGE_MODEL", "free_form")
                .putExtra("android.speech.extra.PARTIAL_RESULTS", true)
                .putExtra("android.speech.extra.MAX_RESULTS", 1);
            rec.setRecognitionListener(listener);
        } catch (Exception e) { rec = null; }
    }

    /** O */
    void listen() {
        if (!front || !want || rec == null || intent == null || act.checkSelfPermission("android.permission.RECORD_AUDIO") != 0 || on) return;
        try { rec.startListening(intent); on = true; } catch (Exception e) { on = false; again(); }
    }

    /** J and m(0): listen again in 700 ms, unless something changed meanwhile */
    void again() { final int g = gen; h.postDelayed(() -> { if (g == gen && front && want) listen(); }, 700); }

    void say(String text, boolean last) { final String js = Heard.call(text, last); act.runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); }); }

    static String first(Bundle b) {
        ArrayList<String> l = b == null ? null : b.getStringArrayList("results_recognition");
        return l == null || l.isEmpty() ? null : l.get(0);
    }

    final RecognitionListener listener = new RecognitionListener() {
        public void onResults(Bundle b) { on = false; String t = first(b); if (t != null) say(t, true); if (front && want) again(); }
        public void onPartialResults(Bundle b) { String t = first(b); if (t != null) say(t, false); }
        public void onError(int e) { on = false; if (!front || !want) return; if (e == 9) return; again(); }   // 9: no permission
        public void onReadyForSpeech(Bundle b) { }
        public void onBeginningOfSpeech() { }
        public void onRmsChanged(float r) { }
        public void onBufferReceived(byte[] b) { }
        public void onEndOfSpeech() { }
        public void onEvent(int t, Bundle b) { }
    };
}
