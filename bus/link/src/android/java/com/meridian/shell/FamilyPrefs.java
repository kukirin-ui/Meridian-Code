package com.meridian.shell;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import meridian.bus.link.FamilyPrefsRules;
import meridian.kernel.json.Json;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;
import meridian.bus.link.BoundedCalls;

/**
 * The family's shared settings, written in Java from the old Chat shell's smali (FamilyPrefs, FamilyPrefs$Link, e, b(2)).
 * The class keeps its old name: the manifest declares it as the provider content://com.meridian.chat.familyprefs and
 * the other family apps read it. The page reaches the Link as window.MeridianFamily.
 */
public final class FamilyPrefs extends ContentProvider {
    @Override public boolean onCreate() { return true; }

    /** the kept copy: one row {json, ts} */
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        SharedPreferences sp = getContext().getSharedPreferences("familyprefs", 0);
        MatrixCursor c = new MatrixCursor(new String[] { "json", "ts" }, 1);
        c.addRow(new Object[] { sp.getString("json", "{}"), sp.getLong("ts", 0L) });
        return c;
    }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException("read-only"); }
    @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException("read-only"); }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException("read-only"); }

    /** b: one row {json, ts} of another copy, or null */
    static Object[] row(Context c, Uri u) {
        try (Cursor k = c.getContentResolver().query(u, null, null, null, null)) {
            if (k != null && k.moveToFirst()) return new Object[] { k.getString(0), k.getLong(1) };
        } catch (Exception e) { android.util.Log.w("bus.link", "the row was not read", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return null;
    }

    /** window.MeridianFamily */
    public static final class Link {
        final Activity activity; final WebView web; final BroadcastReceiver receiver;
        private static final Object[] LATE = new Object[0];
        private static final Map<String, Object[]> KNOWN = new java.util.concurrent.ConcurrentHashMap<>();   /* what the other apps answered after the page stopped waiting, for its next pull */
        private static final ExecutorService CORE = BoundedCalls.lane("family-prefs", 1, 1, 8);   /* one, so a reading sees the writing before it */

        public Link(Activity a, WebView w) {
            activity = a; web = w;
            receiver = new BroadcastReceiver() {
                @Override public void onReceive(Context c, Intent i) { if (!a.getPackageName().equals(i.getStringExtra("from"))) pull(); }
            };
            try {
                IntentFilter f = new IntentFilter(FamilyPrefsRules.CHANGED);
                if (Build.VERSION.SDK_INT >= 33) a.registerReceiver(receiver, f, FamilyPrefsRules.PERMISSION, null, 2);
                else a.registerReceiver(receiver, f, FamilyPrefsRules.PERMISSION, null);
            } catch (Exception e) { android.util.Log.w("bus.link", "the receiver was not registered", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }

        public void close() { try { activity.unregisterReceiver(receiver); } catch (Exception e) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }

        @JavascriptInterface public String get() {
            /* the page stands still while it waits: a Core that is still starting gets 200 ms, then this app's own copy is
               used and Core's follows when it is there (the page pulls again) */
            final AtomicBoolean late = new AtomicBoolean();
            Object[] core = BoundedCalls.call(CORE, () -> { Object[] r = row(activity, Uri.parse(FamilyPrefsRules.CORE_PREFS)); if (r != null && late.get()) pull(); return r; }, 200, LATE, null);
            if (core == LATE) {
                late.set(true);
                SharedPreferences sp = activity.getSharedPreferences("familyprefs", 0);
                core = new Object[] { sp.getString("json", "{}"), sp.getLong("ts", 0L) };
            }
            List<Object[]> apps = new ArrayList<>();
            if (core == null) {
                /* without Core the other apps are asked, and asking one that is closed starts it: opening one app stood still
                   until up to four others had started. They get 200 ms together; what comes later follows with a pull */
                final AtomicBoolean gone = new AtomicBoolean();
                List<Object[]> got = BoundedCalls.call(CORE, () -> {
                    List<Object[]> l = new ArrayList<>(); boolean any = false;
                    for (String p : FamilyPrefsRules.APPS) { Object[] r = KNOWN.get(p); if (r == null) { r = row(activity, Uri.parse("content://" + p + ".familyprefs/prefs")); if (r != null) KNOWN.put(p, r); } l.add(r); any |= r != null; }
                    if (any && gone.get()) pull();
                    return l;
                }, 200, null, null);
                if (got != null) { apps.addAll(got); KNOWN.clear(); }
                else {
                    gone.set(true); SharedPreferences sp = activity.getSharedPreferences("familyprefs", 0);
                    core = new Object[] { sp.getString("json", "{}"), sp.getLong("ts", 0L) };
                }
            }
            return FamilyPrefsRules.pick(core, apps);
        }

        @JavascriptInterface public void pull() { activity.runOnUiThread(() -> web.evaluateJavascript("window.mFamilyPrefsPull && mFamilyPrefsPull()", null)); }

        @JavascriptInterface public void put(String json) {
            Map<String, Object> in = FamilyPrefsRules.filter(json);
            if (in.isEmpty()) return;
            SharedPreferences sp = activity.getSharedPreferences("familyprefs", 0);
            /* the page sends what the owner just changed, nothing else: Core keeps the rest (FamilyPrefs.put merges), and so does
               this app's own copy */
            long now = System.currentTimeMillis(); String text = Json.json(in);
            Map<String, Object> kept = FamilyPrefsRules.filter(sp.getString("json", "{}")); kept.putAll(in);
            sp.edit().putString("json", Json.json(kept)).putLong("ts", now).apply();
            BoundedCalls.start(CORE, () -> {
                try { ContentValues v = new ContentValues(); v.put("json", text); v.put("ts", now); activity.getContentResolver().update(Uri.parse(FamilyPrefsRules.CORE_PREFS), v, null, null); } catch (Exception e) { android.util.Log.w("bus.link", "the row was not saved", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
                activity.sendBroadcast(new Intent(FamilyPrefsRules.CHANGED).putExtra("from", activity.getPackageName()), FamilyPrefsRules.PERMISSION);
            });
        }
    }
}
