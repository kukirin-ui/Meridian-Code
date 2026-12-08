package com.meridian.shell.agent;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import meridian.agent.turn.ParallelWait;

/** Parallel's answer to run_on_parallel (the manifest's receiver, old name kept); the waiting is ParallelWait's. */
public class ParallelReply extends BroadcastReceiver {
    public static final String EXTRA_REQUEST = "meridian_request";

    @Override public void onReceive(Context c, Intent i) {
        ParallelWait.deliver(i.getStringExtra(EXTRA_REQUEST), i.getIntExtra("exit", -1), i.getStringExtra("output"), i.getStringExtra("command"));
    }
}
