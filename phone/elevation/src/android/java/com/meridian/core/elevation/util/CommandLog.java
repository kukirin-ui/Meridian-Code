// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.util;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import org.json.JSONObject;

import java.io.BufferedWriter;
import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** Append-only local log of every privileged command. Never leaves the device. */
public final class CommandLog {
    private final File file;
    private final Object lock = new Object();

    public CommandLog(@NonNull Context context) {
        File dir = new File(context.getNoBackupFilesDir(), "elevation");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        file = new File(dir, "commands.log");
    }

    public void append(@NonNull String callerPkg, @NonNull String op, @Nullable String detail,
                       int exit, long tookMs) {
        synchronized (lock) {
            try (BufferedWriter w = new BufferedWriter(new FileWriter(file, true))) {
                SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ", Locale.US);
                fmt.setTimeZone(TimeZone.getDefault());
                JSONObject o = new JSONObject()
                        .put("ts", fmt.format(new Date()))
                        .put("caller", callerPkg)
                        .put("op", op)
                        .put("detail", detail == null ? "" : detail)
                        .put("exit", exit)
                        .put("ms", tookMs);
                w.write(o.toString());
                w.newLine();
            } catch (Exception ignored) {
                // Logging must never break a command.
            }
        }
    }

    @NonNull public File file() { return file; }

    public void clear() {
        synchronized (lock) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }
}
