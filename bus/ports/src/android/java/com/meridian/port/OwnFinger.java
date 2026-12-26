package com.meridian.port;

import android.app.AlertDialog;
import android.content.DialogInterface;
import android.view.KeyEvent;
import android.view.View;

/**
 * Meridian's own questions are answered by the owner's finger only. A touch or a key that a program put in (the shell's input
 * command, so also an agent outside the phone that may use Meridian's screens: peer/online) carries the device number -1:
 * Android gives it to every injected event, and the program cannot change it. Such a one does nothing on the button that says
 * yes. Cancel stays open to everybody. Every dialog that allows something calls this once it is shown.
 * https://android.googlesource.com/platform/cts/+/faaa97629a6 (Ensure injected device has id = -1)
 */
public final class OwnFinger {
    private OwnFinger() { }

    /** d: shown already; more: what else in it changes the answer */
    public static void only(AlertDialog d, View... more) {
        guard(d.getButton(DialogInterface.BUTTON_POSITIVE)); guard(d.getButton(DialogInterface.BUTTON_NEUTRAL));
        for (View v : more) guard(v);
    }
    private static void guard(View v) {
        if (v == null) return;
        v.setOnTouchListener((x, e) -> e.getDeviceId() < 0);
        v.setOnKeyListener((x, k, e) -> e.getDeviceId() < 0 && k != KeyEvent.KEYCODE_BACK);
    }
}
