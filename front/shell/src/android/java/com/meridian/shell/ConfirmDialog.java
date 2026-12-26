package com.meridian.shell;

import android.app.Activity;
import android.app.AlertDialog;
import android.widget.CheckBox;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * The Android side of NativeConfirm (front/shell src/main): it shows the question NativeConfirm asks and returns the
 * owner's answer. No rules here: what is allowed, refused or asked is NativeConfirm's alone. Not a JavascriptInterface,
 * so page script cannot answer it, and neither can a touch a program made (bus/link OwnFinger). No answer within 30 s dismisses it and counts as No.
 */
public final class ConfirmDialog implements NativeConfirm.Asker {
    static final long WAIT_S = 30;
    private final Activity act;
    private AlertDialog open;

    public ConfirmDialog(Activity act) { this.act = act; }

    /** the app's one NativeConfirm, asking through this dialog */
    public static NativeConfirm on(Activity act) { return new NativeConfirm(new ConfirmDialog(act), android.os.SystemClock::elapsedRealtime); }

    @Override public NativeConfirm.Answer ask(String title, String message, boolean offerWindow) { return show(title, message, offerWindow, false); }
    @Override public NativeConfirm.Answer askMobile(String title, String message) { return show(title, message, false, true); }

    private NativeConfirm.Answer show(String title, String message, boolean offerWindow, boolean mobile) {
        final NativeConfirm.Answer[] got = { NativeConfirm.Answer.NO };
        final CountDownLatch latch = new CountDownLatch(1);
        final java.util.concurrent.atomic.AtomicBoolean over = new java.util.concurrent.atomic.AtomicBoolean();
        act.runOnUiThread(() -> {
            if (over.get() || act.isFinishing() || act.isDestroyed()) { latch.countDown(); return; }   /* already answered No: a late question would only confuse */
            final CheckBox box = offerWindow ? new CheckBox(act) : null;
            if (box != null) box.setText("Allow this kind for 10 minutes");
            AlertDialog.Builder b = new AlertDialog.Builder(act).setTitle(title).setMessage(message)
                .setNegativeButton("Cancel", (d, w) -> latch.countDown())
                .setPositiveButton(mobile ? "Use mobile data" : "Allow", (d, w) -> { got[0] = box != null && box.isChecked() ? NativeConfirm.Answer.YES_WINDOW : NativeConfirm.Answer.YES; latch.countDown(); })
                .setOnDismissListener(d -> latch.countDown());
            if (box != null) b.setView(box);
            if (mobile) b.setNeutralButton("Wait for Wi-Fi", (d, w) -> { got[0] = NativeConfirm.Answer.WAIT; latch.countDown(); });
            try { open = b.create(); open.show(); com.meridian.port.OwnFinger.only(open, box); }
            catch (RuntimeException e) { android.util.Log.w("front.shell", "the question could not be shown", e); latch.countDown(); }
        });
        try {
            if (!latch.await(WAIT_S, TimeUnit.SECONDS)) {
                over.set(true);
                act.runOnUiThread(() -> { if (open != null) open.dismiss(); });
                return NativeConfirm.Answer.NO;
            }
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); return NativeConfirm.Answer.NO; }
        return got[0];
    }
}
