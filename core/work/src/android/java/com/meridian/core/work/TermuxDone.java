package com.meridian.core.work;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import java.util.LinkedHashMap;
import java.util.Map;

import meridian.phone.termuxjobs.RunCommand;

/** Termux's answer to a job WorkService started (RUN_COMMAND_PENDING_INTENT): its output, error and exit code on the app's
 *  tlm.work port (phone/termux-jobs RunCommand reads Termux's result bundle). */
public class TermuxDone extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent in) {
        String app = in.getStringExtra("app"), id = in.getStringExtra("id");
        if (app == null || id == null) return;
        Bundle r = in.getBundleExtra(RunCommand.RESULT);
        if (r == null) r = in.getBundleExtra(RunCommand.RESULT_LONG);
        Map<String, Object> m = new LinkedHashMap<>();
        if (r != null) for (String k : r.keySet()) m.put(k, r.get(k));
        RunCommand.Answer a = RunCommand.read(r == null ? null : m);
        boolean ran = a.termuxError.isEmpty();
        WorkService.put(c, app, id, ran ? "done" : "error", "termux", a.out, a.code, ran ? a.err : a.termuxError, 0);
        WorkService.termuxEnded(c, app, id, ran, a.out);
    }
}
