package com.meridian.core.lang;

import android.content.Context;
import android.os.Bundle;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.settings.SettingsApi;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;
import meridian.lang.translate.LangPack;
import meridian.lang.translate.LangText;

/**
 * Core's Translator, a model-free helper (off until the owner tells Aurora to turn it on; core/settings Switches).
 * The family's models speak English only; this turns the owner's Croatian into English before a model reads it and the
 * model's English back into Croatian after.
 *   1. the glossary (resource lang/glossary.tsv): fixed phrases, exact, the same every time
 *   2. LangText.protect: code, commands, paths, URLs, flags, card ids never reach the engine
 *   3. Mozilla's Bergamot engine, on this phone, in Core's own ":lang" process (LangProvider); the Croatian pack (LangPack)
 *      is downloaded once, when the owner switches the Translator on, through Core's internet switches
 *   4. LangText.restore: a placeholder the engine lost makes the answer ok:false with the original text
 * No Google service and no account; the text never leaves the phone; nothing it translates is stored.
 *
 * Methods (FamilyDataProvider "lang.*"); answer {ok, ...}:
 *   lang.status {} | lang.prepare {} | lang.translate {text, to, from?} | lang.detect {text}
 */
public final class Lang {
    private Lang() { }

    static final String HELPER = "translator";
    static final int PART = 1500;               /* characters per engine call; LangText.chunks keeps sentences whole */

    private static volatile LangText.Glossary glossary;
    private static volatile String downloading = null;
    private static volatile long done = 0, total = 0;
    private static volatile String failed = "";

    public static void install(final Context app) {
        FamilyDataProvider.extend("lang.", (ctx, method, x, caller) -> handle(app, method, x, caller));
        SettingsApi.onChange(s -> keep(app));
        keep(app);
    }

    /** the pack comes by itself while the Translator is on; one that did not arrive is asked for again at Core's next start */
    static void keep(Context c) { if (on(c) && !pack(c).ready()) prepare(c); }
    public static boolean downloading() { return downloading != null; }
    public static double progress() { return total > 0 ? (double) done / total : 0; }
    /** why the last download failed, or "" */
    public static String failed() { return failed; }

    public static LangPack pack(Context c) { return new LangPack(new File(c.getFilesDir(), "lang"), url -> SettingsApi.netAllowed(c, url)); }
    private static Map<String, Object> obj(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    @SuppressWarnings("unchecked")
    public static Bundle handle(Context ctx, String method, Bundle x, String caller) {
        Map<String, Object> r;
        try {
            if (caller == null) throw new IllegalArgumentException("only family apps can use Core's Translator");
            String raw = x == null || x.getString("v") == null ? "{}" : x.getString("v");
            Object p = Json.parse(raw);
            Map<String, Object> in = p instanceof Map ? (Map<String, Object>) p : new LinkedHashMap<>();
            switch (method) {
                case "lang.status": r = status(ctx); break;
                case "lang.prepare": r = prepare(ctx); break;
                case "lang.translate": r = translate(ctx, in); break;
                case "lang.detect": { String t = str(in, "text", ""); boolean hr = LangText.looksCroatian(t); r = obj("ok", true, "lang", hr ? "hr" : "en", "unmarked", hr && LangText.unmarked(t)); break; }
                default: throw new IllegalArgumentException("unknown Translator method " + method);
            }
        } catch (Throwable t) { r = obj("ok", false, "why", String.valueOf(t.getMessage())); }
        Bundle out = new Bundle(); out.putString("v", Json.json(r));
        return out;
    }

    static String str(Map<String, Object> m, String k, String d) { Object v = m.get(k); return v instanceof String ? (String) v : d; }
    public static boolean on(Context ctx) { return SettingsApi.state(ctx).helperOn(HELPER); }

    static LangText.Glossary glossary() {
        LangText.Glossary g = glossary;
        if (g != null) return g;
        String tsv = "";
        try (InputStream is = Lang.class.getResourceAsStream("/lang/glossary.tsv")) {
            if (is != null) { ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n; while ((n = is.read(buf)) > 0) b.write(buf, 0, n); tsv = new String(b.toByteArray(), StandardCharsets.UTF_8); }
        } catch (Throwable ignored) { /* The read ends when the stream is closed; that exception stops the loop. https://developer.android.com/reference/java/io/FileInputStream#FileInputStream(java.io.File) */ }
        glossary = g = LangText.Glossary.parse(tsv);
        return g;
    }

    static String packState(Context ctx) {
        if (downloading != null) return "downloading";
        if (pack(ctx).ready()) return "ready";
        return failed.isEmpty() ? "missing" : "failed";
    }

    static Map<String, Object> status(Context ctx) {
        String p = packState(ctx);
        Map<String, Object> o = obj("ok", true, "on", on(ctx), "pack", p, "glossary", (double) glossary().size(), "total", (double) LangPack.totalBytes());
        if ("downloading".equals(p)) o.put("done", (double) done);
        if ("failed".equals(p)) o.put("why", failed);
        return o;
    }

    public static Map<String, Object> prepare(final Context ctx) {
        if (!on(ctx)) return obj("ok", false, "why", "Core's Translator is off. Tell Aurora: turn on the translator");
        if (!SettingsApi.netAllowed(ctx, "https://github.com/"))
            return obj("ok", false, "why", "the internet is off for Core: Core › Health switches it on, or ask Aurora. The pack is about 30 MB, downloaded once");
        synchronized (Lang.class) {
            if (pack(ctx).ready()) return obj("ok", true, "pack", "ready");
            if (downloading != null) return obj("ok", true, "pack", "downloading");
            downloading = ""; done = 0; failed = "";
        }
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try { pack(app).download((d, t) -> { done = d; total = t; }); }
            catch (Throwable t) { failed = String.valueOf(t.getMessage()); }
            finally { downloading = null; }
        }, "meridian-lang-pack").start();
        return obj("ok", true, "pack", "downloading");
    }

    /** one part through the engine in Core's ":lang" process */
    static String engine(Context ctx, String pair, String text) throws Exception {
        Bundle in = new Bundle(); in.putString("text", text);
        Bundle r;
        try { r = ctx.getContentResolver().call(LangProvider.URI, "translate", pair, in); }
        catch (Throwable t) { throw new Exception("the translation failed (the engine stopped)"); }
        if (r == null || !r.getBoolean("ok")) throw new Exception(r == null ? "the translation failed" : r.getString("why", "the translation failed"));
        return r.getString("text", "");
    }

    static Map<String, Object> translate(Context ctx, Map<String, Object> in) throws Exception {
        String text = str(in, "text", ""), to = str(in, "to", "en");
        if (!"en".equals(to) && !"hr".equals(to)) throw new IllegalArgumentException("to must be en or hr");
        if (!on(ctx)) return obj("ok", false, "text", text, "why", "Core's Translator is off. Tell Aurora: turn on the translator");
        if (text.trim().isEmpty()) return obj("ok", true, "text", text, "engine", "same", "kept", 0.0);
        String from = str(in, "from", "");
        if (from.isEmpty()) from = LangText.looksCroatian(text) ? "hr" : "en";
        if (from.equals(to)) return obj("ok", true, "text", text, "engine", "same", "kept", 0.0);
        String fixed = glossary().exact(text, to);
        if (fixed != null) return obj("ok", true, "text", fixed, "engine", "glossary", "kept", 0.0);
        if (!"ready".equals(packState(ctx))) return obj("ok", false, "text", text, "why", "the Croatian pack is not on this phone yet: Core downloads it by itself while the Translator is on and there is internet");
        LangText.Protected p = LangText.protect(text);
        StringBuilder out = new StringBuilder();
        String pair = LangPack.pair(from, to);
        List<String> parts = LangText.chunks(p.text, PART);
        for (String part : parts) {
            if (part.trim().isEmpty() || part.trim().matches("(⟦\\d+⟧\\s*)+")) { out.append(part); continue; }   /* only kept parts: nothing to translate */
            String lead = part.substring(0, part.length() - part.replaceAll("^\\s+", "").length());
            String tail = part.substring(part.replaceAll("\\s+$", "").length());
            out.append(lead).append(engine(ctx, pair, part.trim())).append(tail);
        }
        LangText.Restored r = LangText.restore(out.toString(), p.parts);
        if (r.lost > 0) return obj("ok", false, "text", text, "why", "the translation damaged " + r.lost + " protected part(s) (code, a command or a path); the original is shown");
        return obj("ok", true, "text", r.text, "engine", "bergamot", "kept", (double) p.parts.size());
    }
}
