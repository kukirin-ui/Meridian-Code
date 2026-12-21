// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.setup;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** One-tap Stop from Core's ongoing Self-Test notification (non-exported). */
public class SelfTestStopReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent in) {
        if (c == null) return;
        SelfTestRun.stop(c);
    }
}
