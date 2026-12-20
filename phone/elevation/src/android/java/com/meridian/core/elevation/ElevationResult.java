// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation;

import android.os.Parcel;
import android.os.Parcelable;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

/** Result of a privileged command: exit code, stdout and stderr. */
public final class ElevationResult implements Parcelable {
    public final int exitCode;
    @NonNull public final String stdout;
    @NonNull public final String stderr;

    public ElevationResult(int exitCode, @Nullable String stdout, @Nullable String stderr) {
        this.exitCode = exitCode;
        this.stdout = stdout == null ? "" : stdout;
        this.stderr = stderr == null ? "" : stderr;
    }

    public boolean isOk() { return exitCode == 0; }

    protected ElevationResult(Parcel in) {
        exitCode = in.readInt();
        stdout = in.readString();
        stderr = in.readString();
    }

    @Override public void writeToParcel(Parcel dest, int flags) {
        dest.writeInt(exitCode);
        dest.writeString(stdout);
        dest.writeString(stderr);
    }

    @Override public int describeContents() { return 0; }

    public static final Creator<ElevationResult> CREATOR = new Creator<ElevationResult>() {
        @Override public ElevationResult createFromParcel(Parcel in) { return new ElevationResult(in); }
        @Override public ElevationResult[] newArray(int size) { return new ElevationResult[size]; }
    };
}
