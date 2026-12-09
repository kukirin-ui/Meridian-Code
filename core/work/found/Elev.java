// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/Elev.java, whole file (lines 1-56)
package com.meridian.core.work;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;
import android.os.Parcel;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Core's own elevation helper (IElevationService.runCommand), bound inside Core: the one path for every elevated command. */
public final class Elev {
    private static final String DESC = "com.meridian.core.elevation.IElevationService";
    private static volatile IBinder binder;

    static final class Result { int code = -1; String out = "", err = ""; boolean ok; }

    private static IBinder bind(Context c) {
        IBinder b = binder;
        if (b != null && b.isBinderAlive()) return b;
        final CountDownLatch l = new CountDownLatch(1);
        final IBinder[] got = new IBinder[1];
        ServiceConnection sc = new ServiceConnection() {
            public void onServiceConnected(ComponentName n, IBinder x) { got[0] = x; binder = x; l.countDown(); }
            public void onServiceDisconnected(ComponentName n) { binder = null; }
        };
        try {
            if (!c.bindService(new Intent("com.meridian.core.elevation.BIND").setPackage(c.getPackageName()), sc, Context.BIND_AUTO_CREATE)) return null;
            l.await(3000, TimeUnit.MILLISECONDS);
        } catch (Throwable t) { return null; }
        return got[0];
    }

    /** 3.0.30 for Core's other packages (the Memory Governor): the helper's output, or null when it is not running or the
     *  command failed. Blocks while the helper works: never on the main thread. */
    public static String output(Context c, String cmd) {
        Result r = run(c, cmd);
        return r.ok && r.code == 0 ? r.out : null;
    }

    static Result run(Context c, String cmd) {
        Result r = new Result();
        IBinder b = bind(c);
        if (b == null) { r.err = "Meridian Core's helper is not running."; return r; }
        Parcel d = Parcel.obtain(), p = Parcel.obtain();
        try {
            d.writeInterfaceToken(DESC); d.writeString(cmd); b.transact(2, d, p, 0); p.readException();
            if (p.readInt() == 0) { r.err = "no result"; return r; }
            r.code = p.readInt(); r.out = p.readString(); r.err = p.readString(); r.ok = true;
        } catch (Throwable t) { r.err = String.valueOf(t); } finally { d.recycle(); p.recycle(); }
        return r;
    }
}
