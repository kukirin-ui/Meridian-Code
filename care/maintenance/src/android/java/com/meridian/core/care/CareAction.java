package com.meridian.core.care;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The Caretaker notice's buttons (Allow, Always allow, Not now). Not exported: only Core's own notice sends it. */
public class CareAction extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { Caretaker.answer(c.getApplicationContext(), i.getStringExtra("what")); }
}
