package com.meridian.port;

import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * One writer for a file in Download. Android 10 and newer let an app add its own file there without a storage
 * permission. Crash and Core's watchdog both use this; neither keeps a second copy of the insert.
 */
public final class Download {
    private Download() { }

    /** @return true when the file was written */
    public static boolean text(Context c, String name, String body) {
        if (c == null || name == null || name.isEmpty() || body == null || Build.VERSION.SDK_INT < 29) return false;
        try {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            Uri u = c.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (u == null) return false;
            try (OutputStream o = c.getContentResolver().openOutputStream(u)) {
                if (o == null) return false;
                o.write(body.getBytes(StandardCharsets.UTF_8));
            }
            return true;
        } catch (Throwable ignored) { return false; }
    }
}
