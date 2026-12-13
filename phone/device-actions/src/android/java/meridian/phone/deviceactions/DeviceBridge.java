package meridian.phone.deviceactions;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebView;

/** The page's small device actions, written in Java from the old Chat shell's smali (Deck.clip, haptic, hideKeyboard; B, Z). */
public final class DeviceBridge {
    final Activity act; final WebView web;

    public DeviceBridge(Activity act, WebView web) { this.act = act; this.web = web; }

    public void clip(String text) {
        try { ClipboardManager c = (ClipboardManager) act.getSystemService("clipboard"); if (c != null && text != null) c.setPrimaryClip(ClipData.newPlainText("meridian", text)); } catch (Exception e) { }
    }

    /** a short tap feel (HapticFeedbackConstants.KEYBOARD_TAP) */
    public void haptic() { act.runOnUiThread(() -> { if (web != null) web.performHapticFeedback(3); }); }

    /** J7 a run's end: "done" a confirm feel, "failed" a reject feel (Android 11+; before that the short tap). Android's
        own touch-feedback setting decides whether it is felt at all */
    public void haptic(String kind) {
        final int c = android.os.Build.VERSION.SDK_INT >= 30 && "done".equals(kind) ? 16 : android.os.Build.VERSION.SDK_INT >= 30 && "failed".equals(kind) ? 17 : 3;
        act.runOnUiThread(() -> { if (web != null) web.performHapticFeedback(c); });
    }

    public void hideKeyboard() {
        act.runOnUiThread(() -> {
            if (web == null) return;
            InputMethodManager m = (InputMethodManager) act.getSystemService("input_method");
            if (m != null) m.hideSoftInputFromWindow(web.getWindowToken(), 0);
        });
    }

    public void showKeyboard() {
        act.runOnUiThread(() -> {
            if (web == null) return;
            web.requestFocus();
            InputMethodManager m = (InputMethodManager) act.getSystemService("input_method");
            if (m != null) m.showSoftInput(web, 1);
        });
    }
}
