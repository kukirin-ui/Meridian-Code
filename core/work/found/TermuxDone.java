// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/TermuxDone.java, whole file (lines 1-25)
package com.meridian.core.work;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** 2.5.0: Termux's answer to a job WorkService started (RUN_COMMAND_PENDING_INTENT): stdout, stderr and exit code into work.<app>. */
public class TermuxDone extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent in) {
        String app = in.getStringExtra("app"), id = in.getStringExtra("id");
        if (app == null || id == null) return;
        Bundle r = in.getBundleExtra("result");
        if (r == null) r = in.getBundleExtra("com.termux.RUN_COMMAND_RESULT_BUNDLE");
        String out = r == null ? "" : r.getString("stdout", ""), err = r == null ? "" : r.getString("stderr", "");
        int code = r == null ? -1 : r.getInt("exitCode", -1), terr = r == null ? -1 : r.getInt("err", -1);
        String msg = r == null ? "" : r.getString("errmsg", "");
        boolean ok = r != null && terr == -1;   // Termux: err -1 = RESULT_OK (the command ran)
        WorkService.put(c, app, id, ok ? "done" : "error", "termux", out, code, ok ? err : (msg.length() > 0 ? msg : err), 0);
        if (ok && id.startsWith("care-learn-")) com.meridian.core.mind.LearnExport.done(c, out);
        WorkService.termuxEnded(c, app, id);
    }
}
