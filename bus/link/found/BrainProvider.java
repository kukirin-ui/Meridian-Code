// found: clean-meridian@5cc46d7 apps/chat/added-java/BrainProvider.java, whole file (lines 1-30)
package com.meridian.shell;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;

/**
 * content://com.meridian.chat.brain/state (signature permission FAMILY_RUN).
 * Tells the other Meridian apps which one local model Chat runs for the whole family,
 * so they use it instead of loading a second model.
 */
public final class BrainProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }

    @Override
    public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        String json = getContext().getSharedPreferences("meridian_brain", 0).getString("json", "");
        MatrixCursor c = new MatrixCursor(new String[]{"json"});
        c.addRow(new Object[]{json == null ? "" : json});
        return c;
    }

    @Override public String getType(Uri u) { return "application/json"; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
