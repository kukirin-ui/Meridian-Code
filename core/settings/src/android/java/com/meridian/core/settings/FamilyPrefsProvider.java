// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.settings;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.UriMatcher;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

/**
 * ContentProvider for {@link FamilyPrefs}.
 * Protected by signature permission {@code com.meridian.permission.FAMILY_PREFS}
 * (also defined by family apps) so install order never breaks reads/writes.
 * {@code com.meridian.permission.CORE} is defined by Core for models / elevation;
 * family apps that hold CORE can also hold FAMILY_PREFS via the same signing cert.
 */
public final class FamilyPrefsProvider extends ContentProvider {
    private static final int MATCH_PREFS = 1;
    private static final int MATCH_STATE = 2;
    private static final UriMatcher MATCHER = new UriMatcher(UriMatcher.NO_MATCH);
    static {
        MATCHER.addURI(FamilyPrefs.AUTHORITY, FamilyPrefs.PATH, MATCH_PREFS);
        MATCHER.addURI(FamilyPrefs.AUTHORITY, "state", MATCH_STATE);
    }

    private FamilyPrefs prefs;

    @Override public boolean onCreate() {
        prefs = new FamilyPrefs(getContext());
        return true;
    }

    @Nullable @Override
    public Cursor query(@NonNull Uri uri, @Nullable String[] projection, @Nullable String selection,
                        @Nullable String[] selectionArgs, @Nullable String sortOrder) {
        if (MATCHER.match(uri) == MATCH_STATE) {
            // content://com.meridian.core.familyprefs/state (FAMILY_PREFS): one row, read-only.
            // paired: Wireless debugging was paired once. running: elevated access is up right now.
            // Elevation lives in phone/elevation. This provider does not depend on that station (a dependency
            // the other way would loop), so the constants and liveState() are read from the class when it is in the app.
            int s = -1, paired = 0, running = 2;
            try {
                Class<?> el = Class.forName("com.meridian.core.elevation.Elevation");
                paired = el.getField("STATE_PAIRED").getInt(null);
                running = el.getField("STATE_RUNNING").getInt(null);
                Object e = el.getMethod("get", android.content.Context.class).invoke(null, getContext());
                s = (Integer) e.getClass().getMethod("liveState").invoke(e);
            } catch (Throwable ignored) { s = -1; }
            MatrixCursor st = new MatrixCursor(new String[]{"paired", "running", "state"}, 1);
            st.addRow(new Object[]{
                    s >= paired ? 1 : 0,
                    // "running" means the shell helper answers, not just an ADB link.
                    s == running ? 1 : 0, s});
            return st;
        }
        if (MATCHER.match(uri) != MATCH_PREFS) return null;
        MatrixCursor c = new MatrixCursor(new String[]{FamilyPrefs.COL_JSON, FamilyPrefs.COL_TS}, 1);
        c.addRow(new Object[]{prefs.json(), prefs.ts()});
        return c;
    }

    @Override
    public int update(@NonNull Uri uri, @Nullable ContentValues values, @Nullable String selection,
                      @Nullable String[] selectionArgs) {
        if (MATCHER.match(uri) != MATCH_PREFS || values == null) return 0;
        String json = values.getAsString(FamilyPrefs.COL_JSON);
        Long ts = values.getAsLong(FamilyPrefs.COL_TS);
        if (json == null) return 0;
        prefs.put(json, ts == null ? System.currentTimeMillis() : ts);
        return 1;
    }

    @Nullable @Override public String getType(@NonNull Uri uri) {
        return MATCHER.match(uri) == MATCH_PREFS
                ? "vnd.android.cursor.item/vnd.meridian.familyprefs" : null;
    }

    @Nullable @Override public Uri insert(@NonNull Uri uri, @Nullable ContentValues values) {
        throw new UnsupportedOperationException("use update()");
    }

    @Override public int delete(@NonNull Uri uri, @Nullable String selection, @Nullable String[] selectionArgs) {
        throw new UnsupportedOperationException("delete not supported");
    }
}
