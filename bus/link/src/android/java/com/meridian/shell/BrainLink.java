package com.meridian.shell;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.webkit.JavascriptInterface;

/** window.MeridianBrain: Chat shares its model with the family and opens family apps with work. */
public final class BrainLink {
    final Activity a;

    public BrainLink(Activity a) { this.a = a; }

    /** content://com.meridian.chat.brain/state: the model Chat published for the family, or "" when Chat is not there. */
    public static String shared(Context ctx) {
        Cursor c = null;
        try {
            c = ctx.getContentResolver().query(Uri.parse("content://com.meridian.chat.brain/state"), null, null, null, null);
            if (c != null && c.moveToFirst()) {
                int i = c.getColumnIndex("json");
                String s = i >= 0 ? c.getString(i) : null;
                return s == null ? "" : s;
            }
        } catch (Throwable ignored) {
            android.util.Log.w("bus.link", "the row was not read", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */
        } finally {
            if (c != null) try { c.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        }
        return "";
    }

    @JavascriptInterface
    public void put(String json) {
        if (json == null || json.length() > 8000) return;
        a.getSharedPreferences("meridian_brain", 0).edit().putString("json", json).apply();
    }

    @JavascriptInterface
    public String installed(String pkg) {
        try { a.getPackageManager().getPackageInfo(pkg, 0); return "1"; } catch (Throwable t) { return ""; }
    }

    /** Opens NullCloud with a link or text. subject carries "nullcloud:action=<id>" when Chat picked one. */
    @JavascriptInterface
    public String openNullCloud(String text, String subject) {
        try {
            Intent i;
            if ((text != null && text.length() > 0) || (subject != null && subject.startsWith("nullcloud:action="))) {
                i = new Intent("android.intent.action.SEND");
                i.setPackage("com.meridian.nullcloud");
                i.setType("text/plain");
                i.putExtra("android.intent.extra.TEXT", text == null ? "" : text);
                if (subject != null) i.putExtra("android.intent.extra.SUBJECT", subject);
            } else {
                i = a.getPackageManager().getLaunchIntentForPackage("com.meridian.nullcloud");
                if (i == null) return "missing";
            }
            i.addFlags(0x10000000);
            a.startActivity(i);
            return "ok";
        } catch (Throwable t) {
            return "missing";
        }
    }
}
