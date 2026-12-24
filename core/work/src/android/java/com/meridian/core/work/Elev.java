package com.meridian.core.work;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;
import android.os.Parcel;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Core's own elevation helper (phone/elevation, bound inside Core) (IElevationService.runCommand), bound inside Core: the one path for every elevated command. */
public final class Elev {
    private static final String DESC = "com.meridian.core.elevation.IElevationService";
    private static volatile IBinder binder;

    public static final class Result { public int code = -1; public String out = "", err = ""; public boolean ok; }

    private static synchronized IBinder bind(Context any) {   /* one at a time: each call without a helper left a connection behind */
        final Context c = any.getApplicationContext() != null ? any.getApplicationContext() : any;
        IBinder b = binder;
        if (b != null && b.isBinderAlive()) return b;
        final CountDownLatch l = new CountDownLatch(1);
        final IBinder[] got = new IBinder[1];
        ServiceConnection sc = new ServiceConnection() {
            public void onServiceConnected(ComponentName n, IBinder x) { got[0] = x; binder = x; l.countDown(); }
            public void onServiceDisconnected(ComponentName n) { binder = null; }
            @Override public void onBindingDied(ComponentName n) { binder = null; gone(c, this); }
            @Override public void onNullBinding(ComponentName n) { gone(c, this); l.countDown(); }
        };
        try {
            if (!c.bindService(new Intent("com.meridian.core.elevation.BIND").setPackage(c.getPackageName()), sc, Context.BIND_AUTO_CREATE)) { gone(c, sc); return null; }
            if (!l.await(3000, TimeUnit.MILLISECONDS)) { gone(c, sc); return null; }
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); gone(c, sc); return null; }
        catch (RuntimeException e) { android.util.Log.w("core.work", "the helper was not bound", e); return null; }
        return got[0];
    }

    private static void gone(Context c, ServiceConnection sc) { try { c.unbindService(sc); } catch (IllegalArgumentException e) { android.util.Log.w("core.work", "it was let go already", e); } }

    /** 3.0.30 for Core's other packages (the Memory Governor): the helper's output, or null when it is not running or the
     *  command failed. Blocks while the helper works: never on the main thread. */
    public static String output(Context c, String cmd) {
        Result r = run(c, cmd);
        return r.ok && r.code == 0 ? r.out : null;
    }

    public static Result run(Context c, String cmd) {
        Result r = new Result();
        IBinder b = bind(c);
        if (b == null) { r.err = "Meridian Core's helper is not running."; return r; }
        Parcel d = Parcel.obtain(), p = Parcel.obtain();
        try {
            d.writeInterfaceToken(DESC); d.writeString(cmd); b.transact(2, d, p, 0); p.readException();
            if (p.readInt() == 0) { r.err = "no result"; return r; }
            r.code = p.readInt(); String o = p.readString(), e = p.readString(); r.out = o == null ? "" : o; r.err = e == null ? "" : e; r.ok = true;
        } catch (Throwable t) { r.err = String.valueOf(t); } finally { d.recycle(); p.recycle(); }
        return r;
    }
}
