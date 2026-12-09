// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/MindService.java, whole file (lines 1-45)
package com.meridian.core.mind;

import android.app.Service;
import android.content.Intent;
import android.os.Binder;
import android.os.IBinder;
import android.os.Parcel;
import android.os.SharedMemory;

/**
 * 3.0.00: hands the mirror (Mirror's read-only shared memory) to a family app. Bound, not started: it runs only while an app
 * holds the binding, and does no work of its own. Protected by the CORE signature permission (manifest).
 *
 * transact(1): reply = int status (1 ok, 0 not ready) + the SharedMemory parcelable + the current version.
 * Binder carries the region's file descriptor; the app maps it read-only (the region's protection allows nothing else).
 */
public class MindService extends Service {
    public static final String DESC = "com.meridian.core.mind.IMind";
    public static final int GET_MIRROR = 1;

    private final Binder binder = new Binder() {
        @Override protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) {
            if (code != GET_MIRROR) {
                try { return super.onTransact(code, data, reply, flags); } catch (Throwable t) { return false; }
            }
            data.enforceInterface(DESC);
            try {
                SharedMemory m = Mirror.region();
                if (Mirror.version() == 0) Mind.db(getApplicationContext());
                if (Mirror.version() == 0) Mind.refreshMirror();
                reply.writeNoException();
                reply.writeInt(1);
                reply.writeParcelable(m, 0);
                reply.writeInt(Mirror.version());
            } catch (Throwable t) {
                reply.writeNoException();
                reply.writeInt(0);
            }
            return true;
        }
    };

    @Override public IBinder onBind(Intent intent) { return binder; }
}
