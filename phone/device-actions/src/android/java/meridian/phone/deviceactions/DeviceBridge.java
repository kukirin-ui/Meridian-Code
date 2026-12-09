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
