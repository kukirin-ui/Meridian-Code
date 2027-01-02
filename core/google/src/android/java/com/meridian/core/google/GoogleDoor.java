package com.meridian.core.google;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.Map;

import com.meridian.core.data.FamilyDataProvider;
import meridian.core.google.GoogleRules;
import meridian.core.settings.Suite;
import meridian.kernel.json.Json;

/**
 * The one door GleGoo has into Meridian: content://com.meridian.core.google, behind a signature permission of its own
 * (com.meridian.permission.GLEGOO). call(method): state; may {service, tool, kind}; done {service, tool, kind, out, in, end}.
 * Core's own page reads and sets the rules through {@link #stateJson} and {@link #rule}.
 */
public final class GoogleDoor extends ContentProvider {
    static final String GLEGOO = "com.meridian.glegoo", RULES = "google.rules", SEEN = "google.seen";
    private static final Object LOCK = new Object();

    @Override public boolean onCreate() { return true; }

    @Override public Bundle call(String method, String arg, Bundle in) {
        Context c = getContext();
        if (c == null || !GLEGOO.equals(getCallingPackage())) throw new SecurityException("only GleGoo");
        Bundle a = in == null ? Bundle.EMPTY : in;
        String service = a.getString("service", ""), tool = a.getString("tool", ""), kind = a.getString("kind", "");
        if ("state".equals(method)) return out(stateJson(c, 40));
        if ("may".equals(method)) return out(Json.json(GoogleRules.may(rules(c), online(c), service, kind)));
        if ("done".equals(method)) {
            synchronized (LOCK) { write(c, SEEN, GoogleRules.note(read(c, SEEN), System.currentTimeMillis(), service, tool, kind, a.getLong("out"), a.getLong("in"), a.getString("end", ""))); }
            return out("{\"ok\":true}");
        }
        return out("{\"error\":\"unknown\"}");
    }
    private static Bundle out(String json) { Bundle b = new Bundle(); b.putString("json", json); return b; }

    /** the family's internet switch and the hard offline tunnel; what cannot be read counts as off */
    static boolean online(Context c) {
        String s = FamilyDataProvider.portData(c, "prm.suite", null);
        if (s == null) return false;
        Suite.State x = Suite.read(s);
        return x.netMaster && !x.netHard;
    }
    /** the rules as they are kept, for the Board; null when none was ever set */
    static String kept(Context c) { return read(c, RULES); }
    private static Map<String, String> rules(Context c) { return GoogleRules.read(read(c, RULES)); }

    /** Core's page: the rules, the switch and the last lines, and whether GleGoo is on the phone */
    public static String stateJson(Context c, int last) {
        Map<String, Object> o = GoogleRules.state(rules(c), online(c), read(c, SEEN), last);
        boolean here; try { c.getPackageManager().getPackageInfo(GLEGOO, 0); here = true; } catch (android.content.pm.PackageManager.NameNotFoundException e) { here = false; }
        o.put("installed", here);
        return Json.json(o);
    }
    /** Core's page, after the owner's tap in Core's own window: one rule; null, or why it was not set */
    public static String rule(Context c, String service, String rule) {
        synchronized (LOCK) {
            Map<String, String> r = rules(c); String why = GoogleRules.set(r, service, rule);
            if (why != null) return why;
            return write(c, RULES, Json.json(new LinkedHashMap<String, Object>(r))) ? null : "The rule could not be saved.";
        }
    }

    private static String read(Context c, String name) {
        File f = new File(c.getFilesDir(), name);
        try { return f.isFile() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : null; }
        catch (IOException e) { android.util.Log.w("core.google", name + " was not read", e); return null; }
    }
    /** written whole beside the old one and then put in its place: a phone that goes off in between keeps the old one */
    private static boolean write(Context c, String name, String s) {
        File f = new File(c.getFilesDir(), name), t = new File(c.getFilesDir(), name + ".new");
        try { Files.write(t.toPath(), s.getBytes(StandardCharsets.UTF_8)); Files.move(t.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); return true; }
        catch (IOException e) { android.util.Log.w("core.google", name + " was not written", e); return false; }
    }

    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
