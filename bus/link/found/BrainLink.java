// found: clean-meridian@5cc46d7 apps/chat/added-java/BrainLink.java, whole file (lines 1-47)
package com.meridian.shell;

import android.app.Activity;
import android.content.Intent;
import android.webkit.JavascriptInterface;

/** window.MeridianBrain: Chat shares its model with the family and opens family apps with work. */
public final class BrainLink {
    final Activity a;

    public BrainLink(Activity a) { this.a = a; }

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
