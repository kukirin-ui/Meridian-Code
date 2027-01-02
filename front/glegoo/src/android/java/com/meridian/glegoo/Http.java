package com.meridian.glegoo;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

import meridian.glegoo.Gemini;
import meridian.glegoo.Live;
import meridian.glegoo.SignIn;

/**
 * The one place in GleGoo that opens a connection (test/onedoortest.js fails when another class does). It knows Google's
 * doors for agents, Gemini and Google's sign-in, and nothing else; it follows no redirect, but for a film, and only to Google.
 */
final class Http {
    private Http() { }
    static final int MOST = 40 << 20;
    static final class Answer { final int code; final String body; final long in; Answer(int c, String b, long n) { code = c; body = b; in = n; } }

    static boolean google(String url) { return url != null && (url.matches("https://[a-z]{3,30}\\.googleapis\\.com/(storage/)?mcp(/[a-z0-9-]{1,30})?") || gemini(url) || url.equals(SignIn.TOKEN) || url.equals(SignIn.REVOKE)); }
    static boolean gemini(String url) { return url != null && url.matches("https://generativelanguage\\.googleapis\\.com/v1beta/(interactions(/[A-Za-z0-9_-]{1,300})?|models\\?pageSize=1000|files/[a-z0-9-]{3,80}(:download\\?alt=media)?)"); }

    /** Gemini: a question (body) or, without one, a look; the owner's key goes along in a header and never in the address */
    static Answer gemini(String url, String key, String body, int readMs) {
        if (!gemini(url)) throw new IllegalArgumentException("not Gemini's door");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(readMs); c.setRequestProperty("x-goog-api-key", key); c.setRequestProperty("Api-Revision", Gemini.FORM);
            if (body != null) { c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json"); c.getOutputStream().write(body.getBytes(StandardCharsets.UTF_8)); }
            int code = c.getResponseCode(); InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream(); byte[] r = in == null ? new byte[0] : read(in);
            return new Answer(code, new String(r, StandardCharsets.UTF_8), r.length);
        } catch (IOException e) { android.util.Log.w("glegoo", "no answer from Gemini", e); return new Answer(0, "", 0); }
        finally { if (c != null) c.disconnect(); }
    }
    private static volatile HttpURLConnection talking; private static volatile boolean hushed;
    /** the owner said stop: the answer that is being written is cut off, and Google's side ends with it */
    static void hush() { HttpURLConnection c = talking; if (c != null) { hushed = true; c.disconnect(); } }
    static boolean hushed() { return hushed; }
    /** one answer of Gemini, shown while it is written; given back in the form it has in one piece (Live) */
    static Answer live(String url, String key, String body, int readMs, Live.Shown shown) {
        if (!gemini(url)) throw new IllegalArgumentException("not Gemini's door");
        HttpURLConnection c = null; long n = 0; hushed = false; Live live = new Live(shown);
        try {
            c = (HttpURLConnection) new URL(url).openConnection(); talking = c;
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(readMs); c.setRequestProperty("x-goog-api-key", key); c.setRequestProperty("Api-Revision", Gemini.FORM);
            c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("Accept", "text/event-stream"); c.setRequestProperty("Accept-Encoding", "identity"); c.getOutputStream().write(body.getBytes(StandardCharsets.UTF_8));
            int code = c.getResponseCode(); if (code >= 400) { InputStream in = c.getErrorStream(); byte[] r = in == null ? new byte[0] : read(in); return new Answer(code, new String(r, StandardCharsets.UTF_8), r.length); }
            if (!String.valueOf(c.getContentType()).startsWith("text/event-stream")) { byte[] r = read(c.getInputStream()); return new Answer(code, new String(r, StandardCharsets.UTF_8), r.length); }   // in one piece after all
            try (java.io.BufferedReader in = new java.io.BufferedReader(new java.io.InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                String l; while ((l = in.readLine()) != null) { n += l.length() + 1; if (n > MOST) throw new IOException("the answer is larger than 40 MB"); live.line(l); }
            }
            return new Answer(code, live.body(), n);
        } catch (IOException | RuntimeException e) {   // disconnect() of hush() comes out of Android's reader in more than one form
            if (!hushed) android.util.Log.w("glegoo", "no whole answer from Gemini", e); return n > 0 ? new Answer(200, live.body(), n) : new Answer(0, "", 0);
        } finally { talking = null; if (c != null) c.disconnect(); }
    }
    /** the bytes of a film Google made; Google sends one on to where it lies, still at Google, and the key does not go along there */
    static byte[] film(String file, String key) {
        String at = file + ":download?alt=media"; if (!gemini(at)) return null;
        for (int i = 0; i < 3; i++) {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(at).openConnection(); c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(120000);
                if (gemini(at)) c.setRequestProperty("x-goog-api-key", key);
                int code = c.getResponseCode();
                if (code == 200) return read(c.getInputStream());
                String to = code >= 300 && code < 400 ? c.getHeaderField("Location") : null;
                if (to == null || !to.matches("https://[a-z0-9.-]{1,80}\\.(googleapis|googleusercontent)\\.com/.*")) return null;
                at = to;
            } catch (IOException e) { android.util.Log.w("glegoo", "the film did not come", e); return null; }
            finally { if (c != null) c.disconnect(); }
        }
        return null;
    }

    /** one POST; code 0 when Google could not be reached */
    static Answer post(String url, String type, String token, String body, int readMs) {
        if (!google(url)) throw new IllegalArgumentException("not a Google door");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(readMs); c.setRequestMethod("POST"); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", type); c.setRequestProperty("Accept", "application/json, text/event-stream");
            if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
            byte[] b = body.getBytes(StandardCharsets.UTF_8); c.getOutputStream().write(b);   // not streamed: Java throws the body of a 401 away when it is, and Google says there what is wrong
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            byte[] r = in == null ? new byte[0] : read(in);
            return new Answer(code, new String(r, StandardCharsets.UTF_8), r.length);
        } catch (IOException e) { android.util.Log.w("glegoo", "no answer from " + url, e); return new Answer(0, "", 0); }
        finally { if (c != null) c.disconnect(); }
    }
    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
        while ((n = in.read(b)) > 0) { o.write(b, 0, n); if (o.size() > MOST) throw new IOException("the answer is larger than 40 MB"); }
        return o.toByteArray();
    }
}
