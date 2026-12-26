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
    /** Core's own page tells the apps when the answer changes (CoreApp: cap.now) */
    public static volatile Runnable changed;
    /** whether Termux ran the last command Core gave it; null before the first one */
    public static Boolean answers(Context c) {
        android.content.SharedPreferences p = c.getSharedPreferences("termux-link", Context.MODE_PRIVATE);
        return p.contains("ran") ? p.getBoolean("ran", false) : null;
    }
    private static void answered(Context c, boolean ran) {
        Boolean was = answers(c); if (was != null && was == ran) return;
        c.getSharedPreferences("termux-link", Context.MODE_PRIVATE).edit().putBoolean("ran", ran).apply();
        Runnable r = changed; if (r != null) r.run();
    }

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
        if (ran || a.termuxError.matches("(?is).*(allow-external-apps|permission).*")) answered(c, ran);   /* any other error is the command's, not the link's */
        WorkService.put(c, app, id, ran ? "done" : "error", "termux", a.out, a.code, ran ? a.err : a.termuxError, 0);
        WorkService.termuxEnded(c, app, id, ran, a.out);
    }
}
