package com.meridian.glegoo;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;

import java.util.LinkedHashMap;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * Where Core asks GleGoo something for the other apps (knowledge.google): one tool of one service, by the same rules as everything else.
 * It never says "the owner agreed": what he wants to be asked about comes back as that, and is done in GleGoo's own window.
 */
public final class Counter extends ContentProvider {
    private Desk desk;
    @Override public boolean onCreate() { return true; }
    private synchronized Desk desk() { if (desk == null) desk = new Desk(getContext().getApplicationContext(), url -> false); return desk; }

    @Override public Bundle call(String method, String arg, Bundle in) {
        if (!"com.meridian.core".equals(getCallingPackage())) throw new SecurityException("only Core");
        Map<String, Object> r;
        if (!"ask".equals(method) || in == null) { r = new LinkedHashMap<>(); r.put("why", "GleGoo does not know this."); }
        else {
            try { Object a = Json.parse(in.getString("args", "{}")); r = desk().call(in.getString("service", ""), in.getString("tool", ""), a, false); }
            catch (IllegalArgumentException e) { r = new LinkedHashMap<>(); r.put("why", "The question could not be read."); }   // no whole JSON: said
        }
        Bundle b = new Bundle(); b.putString("json", Json.json(r)); return b;
    }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
