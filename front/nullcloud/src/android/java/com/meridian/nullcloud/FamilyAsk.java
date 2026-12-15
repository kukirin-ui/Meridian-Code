package com.meridian.nullcloud;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;

/**
 * Family API v16: content://com.meridian.nullcloud.ask, call("ask" | "health").
 * Same contract as before (status, answer, error), but no Python server any more: the page is read
 * on the phone and the answer comes from Chat's shared model, or from NullCloud's own model.
 */
public final class FamilyAsk extends ContentProvider {
    static final String PERM = "com.meridian.permission.FAMILY_RUN";

    static void fail(Bundle b, int status, String err) {
        b.putInt("status", status);
        b.putString("error", err);
    }

    @Override
    public Bundle call(String method, String arg, Bundle extras) {
        Bundle out = new Bundle();
        if (getContext().checkCallingPermission(PERM) != 0) {
            fail(out, 403, "Only Meridian family apps can use NullCloud.");
            return out;
        }
        String base = NcFamily.endpoint(getContext());
        if ("health".equals(method)) {
            out.putInt("status", base.length() > 0 ? 200 : 503);
            out.putString("answer", base.length() > 0 ? "ready " + base : "no model running");
            return out;
        }
        if (!"ask".equals(method)) { fail(out, 400, "Unknown method."); return out; }
        Bundle e = extras == null ? new Bundle() : extras;
        String mode = e.getString("mode", "summary");
        String task = NcPrompts.task(mode, e.getString("lang", ""), e.getString("q", ""));
        if (task == null) { fail(out, 400, "Unknown mode: " + mode); return out; }
        if (base.length() == 0) {
            fail(out, 503, "No model is running. Load a model in Meridian Chat (family) or in NullCloud (standalone).");
            return out;
        }
        try {
            String source = source(e);
            if (source.trim().length() < 20) { fail(out, 400, "Give a url, text (20+ characters) or pdf_base64."); return out; }
            int max = 12000;
            try { max = Integer.parseInt(getContext().getSharedPreferences("nullcloud", 0).getString("v16_maxChars", "12000")); } catch (Throwable ignored) { /* The text is not a number; the fallback already around this call stands. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/Integer.html#parseInt(java.lang.String) */ }
            if (source.length() > max) source = source.substring(0, max) + "\n[...cut to fit the model...]";
            String answer = complete(base, task, source);
            out.putInt("status", 200);
            out.putString("answer", answer);
        } catch (Throwable t) {
            fail(out, 500, String.valueOf(t.getMessage()));
        }
        return out;
    }

    String source(Bundle e) throws Exception {
        String text = e.getString("text", "");
        if (text != null && text.trim().length() >= 20) return text;
        String pdf = e.getString("pdf_base64", "");
        if (pdf != null && pdf.length() > 0) {
            File f = new File(getContext().getCacheDir(), "family-" + System.nanoTime() + ".pdf");
            FileOutputStream fo = new FileOutputStream(f);
            fo.write(Base64.decode(pdf, 0));
            fo.close();
            NcPdf.Result r = NcPdf.extract(getContext(), null, f);
            f.delete();
            return pdfText(r, false);
        }
        String url = e.getString("url", "");
        if (url != null && url.length() > 0) {
            NcNet.Page p = NcNet.get(url, getContext());
            if (p.pdfFile != null) {
                NcPdf.Result r = NcPdf.extract(getContext(), null, p.pdfFile);
                p.pdfFile.delete();
                return pdfText(r, p.truncated);
            }
            if (p.status >= 400 || p.status == 0) throw new Exception(p.status == 0 ? "The page did not answer." : "The page answered HTTP " + p.status + ".");
            String text = NcNet.htmlToText(p.body);
            if (p.truncated) text = "This download is incomplete. The rest was not read.\n\n" + text;
            return text;
        }
        return "";
    }

    static String pdfText(NcPdf.Result r, boolean downloadCut) throws Exception {
        if (r.error != null && r.text.trim().length() < 20) throw new Exception(r.error);
        String text = r.text == null ? "" : r.text;
        if (r.truncated) text = "This PDF is incomplete. Extraction stopped at the phone's limit (400000 characters or 120 pages). The rest was not read.\n\n" + text;
        else if (downloadCut) text = "This PDF download is incomplete. The file on the phone is not the whole document. The rest was not read.\n\n" + text;
        return text;
    }

    static String complete(String base, String task, String source) throws Exception {
        JSONObject body = new JSONObject();
        JSONArray msgs = new JSONArray();
        msgs.put(new JSONObject().put("role", "system").put("content", NcPrompts.SYSTEM));
        msgs.put(new JSONObject().put("role", "user").put("content", "SOURCE:\n" + source + "\n\nTASK: " + task));
        body.put("messages", msgs);
        body.put("stream", false);
        body.put("temperature", 0.3);
        body.put("max_tokens", 900);
        JSONObject kw = new JSONObject().put("enable_thinking", false);
        body.put("chat_template_kwargs", kw);
        HttpURLConnection c = NcNet.open(base.replaceAll("/+$", "") + "/chat/completions", 5000, 600000);
        try {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            OutputStream os = c.getOutputStream();
            os.write(body.toString().getBytes("UTF-8"));
            os.close();
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            String raw = in == null ? "" : new String(NcNet.readAll(in, 2000000), "UTF-8");
            if (code != 200) throw new Exception("Model answered HTTP " + code + ".");
            JSONObject j = new JSONObject(raw);
            JSONArray ch = j.optJSONArray("choices");
            JSONObject m = ch == null ? null : ch.optJSONObject(0);
            JSONObject msg = m == null ? null : m.optJSONObject("message");
            String s = msg == null ? "" : msg.optString("content", "");
            return s.replaceAll("(?s)<think>.*?</think>", "").trim();
        } finally {
            c.disconnect();
        }
    }

    @Override public boolean onCreate() { return true; }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
