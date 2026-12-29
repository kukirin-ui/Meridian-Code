package com.meridian.port;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;

/**
 * While a Meridian app is on the screen, Termux stands beside it. Android gives the fastest core only to what the owner looks
 * at; a program in the background, and every model started by it, gets the others (S26, 28 December: cores 0-8 instead of
 * 0-9, and MiniCPM wrote 0.8 tokens a second instead of 2.9). An app on the screen that is bound to a service with
 * BIND_IMPORTANT lends it its place (Android's OomAdjuster: "treat important bound services identically to the top app").
 * What starts in Termux then keeps the fast cores, also when the owner goes elsewhere. Nothing is sent over this binding.
 */
public final class NearTermux {
    private NearTermux() { }
    private static boolean bound;
    private static final ServiceConnection NOTHING = new ServiceConnection() {
        @Override public void onServiceConnected(ComponentName n, IBinder b) { }
        @Override public void onServiceDisconnected(ComponentName n) { }
    };

    /** on: this app came to the screen; off: it left. Termux missing, or not allowed to be used: nothing happens */
    public static synchronized void screen(Context c, boolean on) {
        Context a = c.getApplicationContext();
        if (on == bound) return;
        if (!on) { bound = false; try { a.unbindService(NOTHING); } catch (RuntimeException e) { android.util.Log.w("bus.link", "Termux was not let go", e); } return; }
        if (a.checkSelfPermission("com.termux.permission.RUN_COMMAND") != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        try {
            bound = a.bindService(new Intent().setClassName("com.termux", "com.termux.app.RunCommandService"), NOTHING, Context.BIND_AUTO_CREATE | Context.BIND_IMPORTANT);
            if (!bound) a.unbindService(NOTHING);
        } catch (RuntimeException e) { bound = false; android.util.Log.w("bus.link", "Termux does not stand beside this app: " + e.getMessage()); }
    }
}
