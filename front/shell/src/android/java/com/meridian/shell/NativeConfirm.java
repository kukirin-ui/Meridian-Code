package com.meridian.shell;

import android.app.Activity;
import android.app.AlertDialog;
import android.widget.CheckBox;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * One native confirm for every app that starts a Termux job or writes a file.
 * Page script cannot accept it. The 10-minute allow lives in memory and is cleared when the app backgrounds.
 * On timeout the dialog is dismissed and the call returns false.
 */
public final class NativeConfirm {
    private final Activity act;
    private long allowedUntil = 0;
    private AlertDialog open;

    public NativeConfirm(Activity act) { this.act = act; }

    /** True when the path is under Meridian's own folders and cannot escape via .. . */
    public static boolean ownPath(String p) {
        if (p == null) return false;
        p = p.trim();
        if (p.isEmpty() || p.indexOf('\n') >= 0 || p.indexOf(0) >= 0) return false;
        for (String part : p.split("/")) if (part.equals("..")) return false;
        String abs = p.startsWith("/") ? p : p.replace("$HOME", "/data/data/com.termux/files/home");
        return abs.equals("/data/data/com.termux/files/home/meridian-library")
            || abs.startsWith("/data/data/com.termux/files/home/meridian-library/")
            || abs.equals("/data/data/com.termux/files/home/.meridian")
            || abs.startsWith("/data/data/com.termux/files/home/.meridian/")
            || abs.equals("/data/data/com.termux/files/home/meridian-sandbox")
            || abs.startsWith("/data/data/com.termux/files/home/meridian-sandbox/")
            || abs.equals("/data/data/com.termux/files/home/meridian-vpn.conf");
    }

    /**
     * Show the dialog. Returns true on Allow. On timeout the dialog is dismissed and this returns false.
     * Not a JavascriptInterface: page script cannot call it.
     */
    public boolean ask(String title, String message) {
        if (System.currentTimeMillis() < allowedUntil) return true;
        final boolean[] ok = { false };
        final boolean[] allow10 = { false };
        final CountDownLatch latch = new CountDownLatch(1);
        act.runOnUiThread(() -> {
            CheckBox box = new CheckBox(act);
            box.setText("Allow Meridian's jobs for 10 minutes");
            open = new AlertDialog.Builder(act)
                .setTitle(title)
                .setMessage(message)
                .setView(box)
                .setNegativeButton("Cancel", (d, w) -> { ok[0] = false; latch.countDown(); })
                .setPositiveButton("Allow", (d, w) -> { ok[0] = true; allow10[0] = box.isChecked(); latch.countDown(); })
                .setOnCancelListener(d -> { ok[0] = false; latch.countDown(); })
                .create();
            open.show();
        });
        try {
            if (!latch.await(30, TimeUnit.SECONDS)) {
                act.runOnUiThread(() -> { if (open != null) open.dismiss(); });
                return false;
            }
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); return false; }
        if (ok[0] && allow10[0]) allowedUntil = System.currentTimeMillis() + 10 * 60 * 1000L;
        return ok[0];
    }

    /**
     * Native-only allow. Not a JavascriptInterface, so page script cannot call it.
     * A future native scheduler (WorkManager / AlarmManager) can call this before starting overnight jobs.
     * The current Autofeed / Coder overnight runs are page script calling startJob, so they cannot use this.
     */
    public void allowFor(long ms) { allowedUntil = System.currentTimeMillis() + ms; }

    public void clear() { allowedUntil = 0; }
}
