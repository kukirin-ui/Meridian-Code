package com.meridian.shell;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;
import android.os.Parcel;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

/**
 * window.MeridianElevate: Meridian Core's shell helper, reached through Core's ElevationService
 * (signature permission com.meridian.permission.ELEVATION). Without Core everything returns
 * "unavailable" and Chat keeps working on its own.
 */
public final class CoreElevate {
    static final String DESC = "com.meridian.core.elevation.IElevationService";
    final Activity a;
    volatile IBinder binder;
    boolean bound;

    /** 3.0.12: no bind at Chat's start; the first state() or run() binds Core (lazily), then it stays bound. */
    public CoreElevate(Activity a) {
        this.a = a;
    }

    void bind() {
        if (bound) return;
        try {
            Intent i = new Intent("com.meridian.core.elevation.BIND");
            i.setPackage("com.meridian.core");
            bound = a.getApplicationContext().bindService(i, new ServiceConnection() {
                public void onServiceConnected(ComponentName n, IBinder b) { binder = b; }
                public void onServiceDisconnected(ComponentName n) { binder = null; bound = false; }
            }, 1);
        } catch (Throwable t) {
            bound = false;
        }
    }

    /** 1 helper up, 0 Core reachable but helper down, -1 not available. */
    @JavascriptInterface
    public int state() {
        IBinder b = binder;
        if (b == null) { bind(); return -1; }
        Parcel d = Parcel.obtain(), r = Parcel.obtain();
        try {
            d.writeInterfaceToken(DESC);
            b.transact(1, d, r, 0);
            r.readException();
            return r.readInt();
        } catch (Throwable t) {
            return -1;
        } finally {
            d.recycle();
            r.recycle();
        }
    }

    /** Runs a shell command as the shell uid through Core. Returns {code,out,err} or {code:-1,err}. */
    @JavascriptInterface
    public String run(String cmd) {
        JSONObject o = new JSONObject();
        IBinder b = binder;
        try {
            if (b == null) { bind(); o.put("code", -1); o.put("err", "Core is not connected"); return o.toString(); }
            Parcel d = Parcel.obtain(), r = Parcel.obtain();
            try {
                d.writeInterfaceToken(DESC);
                d.writeString(cmd == null ? "" : cmd);
                b.transact(2, d, r, 0);
                r.readException();
                if (r.readInt() == 0) { o.put("code", -1); o.put("err", "no result"); }
                else {
                    o.put("code", r.readInt());
                    String out = r.readString(), err = r.readString();
                    o.put("out", out == null ? "" : out);
                    o.put("err", err == null ? "" : err);
                }
            } finally {
                d.recycle();
                r.recycle();
            }
        } catch (Throwable t) {
            try { o.put("code", -1); o.put("err", String.valueOf(t.getMessage())); } catch (Throwable ignored) { android.util.Log.w("bus.link", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        return o.toString();
    }
}
