package com.meridian.shell;

import android.app.Activity;
import android.app.AlertDialog;
import android.widget.CheckBox;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * The Android side of NativeConfirm (front/shell src/main): it shows the question NativeConfirm asks and returns the
 * owner's answer. No rules here: what is allowed, refused or asked is NativeConfirm's alone. Not a JavascriptInterface,
 * so page script cannot answer it. No answer within 30 s dismisses it and counts as No.
 */
public final class ConfirmDialog implements NativeConfirm.Asker {
    static final long WAIT_S = 30;
    private final Activity act;
    private AlertDialog open;

    public ConfirmDialog(Activity act) { this.act = act; }

    /** the app's one NativeConfirm, asking through this dialog */
    public static NativeConfirm on(Activity act) { return new NativeConfirm(new ConfirmDialog(act), System::currentTimeMillis); }

    @Override public NativeConfirm.Answer ask(String title, String message, boolean offerWindow) {
        final NativeConfirm.Answer[] got = { NativeConfirm.Answer.NO };
        final CountDownLatch latch = new CountDownLatch(1);
        act.runOnUiThread(() -> {
            final CheckBox box = offerWindow ? new CheckBox(act) : null;
            if (box != null) box.setText("Allow this kind for 10 minutes");
            AlertDialog.Builder b = new AlertDialog.Builder(act).setTitle(title).setMessage(message)
                .setNegativeButton("Cancel", (d, w) -> latch.countDown())
                .setPositiveButton("Allow", (d, w) -> { got[0] = box != null && box.isChecked() ? NativeConfirm.Answer.YES_WINDOW : NativeConfirm.Answer.YES; latch.countDown(); })
                .setOnCancelListener(d -> latch.countDown());
            if (box != null) b.setView(box);
            open = b.create();
            open.show();
        });
        try {
            if (!latch.await(WAIT_S, TimeUnit.SECONDS)) {
                act.runOnUiThread(() -> { if (open != null) open.dismiss(); });
                return NativeConfirm.Answer.NO;
            }
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); return NativeConfirm.Answer.NO; }
        return got[0];
    }
}
