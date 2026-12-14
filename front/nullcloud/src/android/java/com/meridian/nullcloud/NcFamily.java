package com.meridian.nullcloud;

import android.content.Context;
import android.content.Intent;

import com.meridian.shell.BrainLink;

import org.json.JSONObject;

/**
 * Meridian family link. When Meridian Chat is installed and shares its "brain", NullCloud loads no
 * model of its own: every job goes to the one model Chat runs for all five apps.
 */
final class NcFamily {
    /** Chat's published model. The query lives in bus/link (BrainLink.shared), not a second copy. */
    static String brain(Context ctx) {
        return BrainLink.shared(ctx);
    }

    /** OpenAI-style base URL of the model that should answer, or "" if none is running. */
    static String endpoint(Context ctx) {
        try {
            String b = brain(ctx);
            if (b.length() > 0) {
                JSONObject o = new JSONObject(b);
                String url = o.optString("url", "");
                if (NcNet.isLocal(url) && up(url)) return url;
            }
        } catch (Throwable ignored) { android.util.Log.w("front.nullcloud", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        String own = ctx.getSharedPreferences("nullcloud", 0).getString("v16_endpoint", "");
        if (NcNet.isLocal(own) && up(own)) return own;
        return "";
    }

    static boolean up(String base) {
        String r = NcNet.quickGet(base.replaceAll("/v1/?$", "") + "/health", 1500);
        return r.startsWith("200|");
    }

    static String open(Context ctx, String pkg, String text) {
        try {
            /* the Meridian apps, and Termux (its launcher screen, for the one-tap Connect) */
            if (pkg == null || !(pkg.startsWith("com.meridian.") || ("com.termux".equals(pkg) && (text == null || text.length() == 0)))) return "bad";
            Intent i;
            if (text != null && text.length() > 0) {
                i = new Intent("android.intent.action.SEND");
                i.setPackage(pkg);
                i.setType("text/plain");
                i.putExtra("android.intent.extra.TEXT", text);
            } else {
                i = ctx.getPackageManager().getLaunchIntentForPackage(pkg);
                if (i == null) return "missing";
            }
            i.addFlags(0x10000000);
            ctx.startActivity(i);
            return "ok";
        } catch (Throwable t) {
            return "missing";
        }
    }
}
