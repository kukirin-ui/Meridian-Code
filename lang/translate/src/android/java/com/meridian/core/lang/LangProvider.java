package com.meridian.core.lang;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

import meridian.lang.translate.LangPack;

/**
 * The Translator's engine, in Core's own ":lang" process (manifest: not exported, so only Core calls it). If the engine ever
 * faults, Android ends this process and Lang answers "the translation failed": Core and every app keep running. A model
 * stays loaded for the next call (about 20 MB per direction).
 *
 * call("translate", pair, {text}) -> {ok, text} or {ok:false, why}.  pair: "hren" or "enhr".
 */
public final class LangProvider extends ContentProvider {
    public static final String AUTHORITY = "com.meridian.core.lang";
    static final Uri URI = Uri.parse("content://" + AUTHORITY);

    private final Map<String, Long> models = new HashMap<>();

    @Override public boolean onCreate() { return true; }

    @Override public synchronized Bundle call(String method, String pair, Bundle extras) {
        Bundle out = new Bundle();
        try {
            if (!"translate".equals(method)) throw new IllegalArgumentException("unknown method");
            if (!"hren".equals(pair) && !"enhr".equals(pair)) throw new IllegalArgumentException("unknown language pair");
            String why = Bergamot.ready();
            if (why != null) throw new IllegalStateException(why);
            LangPack pack = new LangPack(new File(getContext().getFilesDir(), "lang"), u -> false);   /* reads only: no download here */
            if (!pack.marker(pair).isFile()) throw new IllegalStateException("the Croatian pack is not on this phone yet");
            Long m = models.get(pair);
            if (m == null) { m = Bergamot.load(pack.config(pair)); models.put(pair, m); }
            String text = extras == null ? "" : extras.getString("text", "");
            byte[] r = Bergamot.translate(m, text.getBytes(StandardCharsets.UTF_8));
            out.putBoolean("ok", true);
            out.putString("text", r == null ? "" : new String(r, StandardCharsets.UTF_8));
        } catch (Throwable t) {
            out.putBoolean("ok", false);
            out.putString("why", String.valueOf(t.getMessage()));
        }
        return out;
    }

    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
