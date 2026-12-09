package com.meridian.core.mirror;

import android.app.Service;
import android.content.Intent;
import android.os.Binder;
import android.os.IBinder;
import android.os.Parcel;
import android.os.SharedMemory;

import meridian.bus.ports.MirrorLayout;

/**
 * Hands the mirror (MirrorApi's read-only shared memory) to a family app. Bound, not started: it runs only while an app
 * holds the binding, and does no work of its own. Protected by the CORE signature permission (manifest). Its class name is
 * MirrorLayout.SERVICE, the one the apps bind to.
 *
 * transact(GET_MIRROR): reply = int status (1 ok, 0 not ready) + the SharedMemory parcelable + the current version. Binder
 * carries the region's file descriptor; the app maps it read-only (the region's protection allows nothing else).
 */
public class MindService extends Service {
    private final Binder binder = new Binder() {
        @Override protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) {
            if (code != MirrorLayout.GET_MIRROR) {
                try { return super.onTransact(code, data, reply, flags); } catch (Throwable t) { return false; }
            }
            data.enforceInterface(MirrorLayout.DESC);
            try {
                SharedMemory m = MirrorApi.forApp();
                reply.writeNoException();
                reply.writeInt(1);
                reply.writeParcelable(m, 0);
                reply.writeInt(MirrorApi.version());
            } catch (Throwable t) {
                reply.writeNoException();
                reply.writeInt(0);
            }
            return true;
        }
    };

    @Override public IBinder onBind(Intent intent) { return binder; }
}
