package com.meridian.glegoo;

import android.content.Context;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import meridian.glegoo.Gemini;
import meridian.kernel.json.Json;
import meridian.glegoo.Mcp;
import meridian.glegoo.Places;
import meridian.glegoo.SignIn;
import meridian.glegoo.Talk;

/**
 * Everything GleGoo does for its page, each request by the same way: Core's rule, the owner's yes where it is wanted, the
 * sign-in, Google, and a line in Core's list. Blocks: never on the main thread.
 */
final class Desk {
    /** Meridian itself, as a service Gemini may open: through Core's door like the others */
    static final String MERIDIAN = "meridian";
    /** where an answer is shown while Gemini writes it; the screen sets it */
    volatile meridian.glegoo.Live.Shown live;
    static final String KEY = "key.vault", CLIENT = "client.vault", TOKENS = "tokens.vault", FORM = "application/x-www-form-urlencoded", JSON = "application/json";
    interface Browser { boolean open(String url); }

    private final Vault vault; private final Door door; private final Browser browser;
    private final Map<String, Map<String, Object>> tools = new ConcurrentHashMap<>();
    private volatile Back back;
    private int id = 1;
    final Files files; private final Talk talk = new Talk();
    Desk(Context c, Browser b) { vault = new Vault(c); door = new Door(c); browser = b; files = new Files(c); }

    private static Map<String, Object> no(String why) { Map<String, Object> m = new LinkedHashMap<>(); m.put("why", why); return m; }
    private static String str(Map<String, Object> a, String k) { return a.get(k) instanceof String ? (String) a.get(k) : ""; }

    Map<String, Object> run(String method, Map<String, Object> a) {
        switch (method) {
            case "state": return state();
            case "tools": return toolsOf(str(a, "service"));
            case "call": return call(str(a, "service"), str(a, "tool"), a.get("args"), Boolean.TRUE.equals(a.get("owner")));
            case "signin": return signIn(str(a, "service"), Boolean.TRUE.equals(a.get("write")));
            case "signin.stop": { Back b = back; if (b != null) b.close(); return state(); }
            case "signout": return signOut();
            case "client.forget": { Map<String, Object> out = signOut(); vault.drop(CLIENT); return out.containsKey("why") ? out : state(); }
            case "key.drop": vault.drop(KEY); talk.clear(); return state();
            case "models": return models();
            case "talk.new": talk.clear(); return state();
            case "talk.say": return say(a);
            case "talk.open": return open(str(a, "service"), Boolean.TRUE.equals(a.get("owner")));
            case "talk.call": return called(str(a, "name"), a.get("args"), Boolean.TRUE.equals(a.get("owner")));
            case "talk.more": return more(a);
            case "places": { Map<String, Object> m = new LinkedHashMap<>(); m.put("places", Places.list()); return m; }
            case "keep": { Map<String, Object> m = new LinkedHashMap<>(); m.put("kept", door.keep(str(a, "title"), str(a, "text"), str(a, "from"), !Boolean.FALSE.equals(a.get("mine")))); return m; }
            case "voice": { String why = door.say(str(a, "text")); return why == null ? new LinkedHashMap<>() : no(why); }
            case "make": return make(a);
            case "research": return research(str(a, "text"));
            case "research.look": return look(str(a, "id"));
            case "file.drop": files.drop(str(a, "id")); return state();
            case "made.save": return files.save(str(a, "id"));
            default: return no("GleGoo has no " + method + ".");
        }
    }

    /** Core's rules with what GleGoo itself knows; never a token, never the client's secret */
    Map<String, Object> state() {
        Map<String, Object> s = door.state(), c = vault.get(CLIENT), t = vault.get(TOKENS);
        Map<String, Object> o = new LinkedHashMap<>(); if (s != null) o.putAll(s);
        o.put("core", s != null); o.put("client", c != null); o.put("project", c == null ? "" : c.get("project")); o.put("signed", t != null); o.put("key", vault.get(KEY) != null); o.put("talking", talk.size());
        if (s != null) for (Object x : (List<?>) s.get("services")) { @SuppressWarnings("unchecked") Map<String, Object> m = (Map<String, Object>) x; m.put("signed", "gemini".equals(m.get("id")) ? vault.get(KEY) != null : Boolean.TRUE.equals(m.get("open")) || t != null && SignIn.covers(String.valueOf(t.get("scope")), SignIn.scopes(String.valueOf(m.get("id")), false))); }
        return o;
    }
    private String url(String service) {
        Map<String, Object> s = door.state();
        if (s != null) for (Object x : (List<?>) s.get("services")) { Map<?, ?> m = (Map<?, ?>) x; if (service.equals(m.get("id")) && Http.google(String.valueOf(m.get("url")))) return String.valueOf(m.get("url")); }
        return null;
    }
    String host(String service) { String u = url(service); return u == null ? null : java.net.URI.create(u).getHost(); }
    private String closed(String service) {
        Map<String, Object> m = door.may(service, "tools", "read");
        return "no".equals(m.get("answer")) ? String.valueOf(m.get("why")) : null;
    }

    /** what a service can do, asked of Google itself: nothing of the owner goes along, not even a sign-in */
    Map<String, Object> toolsOf(String service) {
        Map<String, Object> have = tools.get(service);
        if (have != null) return have;
        String shut = closed(service); if (shut != null) return no(shut);
        if (MERIDIAN.equals(service)) { have = Mcp.tools(200, Mcp.MERIDIAN); tools.put(service, have); return have; }
        String u = url(service); if (u == null) return no("Meridian Core does not know this service.");
        String q = Mcp.list(1); Http.Answer r = Http.post(u, JSON, null, q, 30000);
        Map<String, Object> t = Mcp.tools(r.code, r.body);
        door.done(service, "tools", "read", q.length(), r.in, t.containsKey("tools") ? "sent" : "failed");
        if (t.containsKey("tools")) tools.put(service, t);
        return t;
    }
    private boolean open(String service) {   // a door that needs no account
        Map<String, Object> s = door.state();
        if (s != null) for (Object x : (List<?>) s.get("services")) if (service.equals(((Map<?, ?>) x).get("id"))) return Boolean.TRUE.equals(((Map<?, ?>) x).get("open"));
        return false;
    }
    private Map<?, ?> tool(String service, String name) {
        Object l = toolsOf(service).get("tools");
        if (l instanceof List) for (Object x : (List<?>) l) if (name.equals(((Map<?, ?>) x).get("name"))) return (Map<?, ?>) x;
        return null;
    }

    /** one request: { text, data }, { why }, { ask: true, … } when the owner has to see it first, or { signin: true } */
    Map<String, Object> call(String service, String name, Object args, boolean owner) {
        String shut = closed(service); if (shut != null) return no(shut);
        Map<?, ?> t = tool(service, name); if (t == null) return no("Google does not offer this any more.");
        String kind = String.valueOf(t.get("kind")), body; synchronized (this) { body = Mcp.call(++id, name, args); }
        long size = body.getBytes(StandardCharsets.UTF_8).length;
        Map<String, Object> may = door.may(service, name, kind);
        if ("no".equals(may.get("answer"))) { door.done(service, name, kind, 0, 0, "refused"); return no(String.valueOf(may.get("why"))); }
        if (!"yes".equals(may.get("answer")) && !owner) {
            Map<String, Object> o = new LinkedHashMap<>(); o.put("ask", true); o.put("kind", kind); o.put("service", service); o.put("title", t.get("title")); o.put("host", MERIDIAN.equals(service) ? "on this phone; its answer goes to Gemini" : java.net.URI.create(url(service)).getHost()); o.put("size", (double) size); o.put("note", may.get("why")); return o;
        }
        if (MERIDIAN.equals(service)) {
            Map<String, Object> o = door.family(name, Json.json(args instanceof Map ? args : new LinkedHashMap<String, Object>()));
            door.done(service, name, kind, size, String.valueOf(o.get("text")).length(), o.containsKey("why") ? "failed" : "sent");
            if (o.get("png") instanceof String) {   /* a picture Media made on the phone: shown like one of Google's */
                byte[] b = Files.bytes((String) o.remove("png")); if (b != null) { Map<String, Object> x = new LinkedHashMap<>(); x.put("kind", "made"); x.put("type", "image"); x.put("mime", "image/png"); x.put("data", android.util.Base64.encodeToString(b, android.util.Base64.NO_WRAP)); x.put("id", files.made("image/png", b)); x.put("size", (double) b.length); o.put("made", x); }
            }
            return o;
        }
        if (open(service)) {
            Http.Answer r = Http.post(url(service), JSON, null, body, 90_000); Map<String, Object> o = Mcp.result(r.code, r.body);
            door.done(service, name, kind, size, r.in, r.code == 0 || o.containsKey("why") ? "failed" : "sent"); return o;
        }
        String need = SignIn.scopes(service, !"read".equals(kind));
        Map<String, Object> k = vault.get(TOKENS);
        if (k == null || !SignIn.covers(String.valueOf(k.get("scope")), need)) { Map<String, Object> o = no("Sign in to Google for this first."); o.put("signin", true); o.put("write", !"read".equals(kind)); return o; }
        k = fresh(k, false); if (k.containsKey("why")) { k.put("signin", true); return k; }
        int wait = "execute_code".equals(name) || "create_runtime".equals(name) ? 660_000 : 90_000;
        Http.Answer r = Http.post(url(service), JSON, String.valueOf(k.get("access")), body, wait);
        if (r.code == 401) { k = fresh(k, true); if (k.containsKey("why")) { k.put("signin", true); return k; } r = Http.post(url(service), JSON, String.valueOf(k.get("access")), body, wait); }
        Map<String, Object> o = Mcp.result(r.code, r.body);
        door.done(service, name, kind, size, r.in, r.code == 0 || o.containsKey("why") ? "failed" : "sent");
        return o;
    }

    // ---- Gemini

    private String key() { Map<String, Object> k = vault.get(KEY); return k == null ? null : String.valueOf(k.get("key")); }
    /** the key the owner put into Android's own window; asked of Google at once, so a wrong one is not kept */
    Map<String, Object> keepKey(String key) {
        String shut = closed("gemini"); if (shut != null) return no(shut);
        String k = key == null ? "" : key.trim(); if (!k.matches("[A-Za-z0-9._-]{20,200}")) return no("This is not a key from Google AI Studio.");
        Http.Answer r = Http.gemini(Gemini.MODELS, k, null, 30000); Map<String, Object> m = Gemini.models(r.code, r.body);
        door.done("gemini", "models", "read", 0, r.in, m.containsKey("why") ? "failed" : "sent");
        if (m.containsKey("why")) return m;
        Map<String, Object> v = new LinkedHashMap<>(); v.put("key", k); String why = vault.put(KEY, v); return why == null ? state() : no(why);
    }
    private Map<String, Object> noKey() { Map<String, Object> m = no("Add your key for Gemini first."); m.put("key", true); return m; }
    Map<String, Object> models() {
        String shut = closed("gemini"); if (shut != null) return no(shut);
        String k = key(); if (k == null) return noKey();
        Http.Answer r = Http.gemini(Gemini.MODELS, k, null, 30000); Map<String, Object> m = Gemini.models(r.code, r.body);
        door.done("gemini", "models", "read", 0, r.in, m.containsKey("why") ? "failed" : "sent"); return m;
    }
    private static java.util.Set<String> words(Object l) { java.util.Set<String> s = new java.util.LinkedHashSet<>(); if (l instanceof List) for (Object x : (List<?>) l) if (x instanceof String) s.add((String) x); return s; }

    /** the owner's words (and files) to Gemini: he has just written them, so his tap is the yes */
    private Map<String, Object> say(Map<String, Object> a) {
        List<Object> c = files.content(words(a.get("files"))); if (!str(a, "text").trim().isEmpty()) c.add(Gemini.text(str(a, "text")));
        if (c.isEmpty()) return no("Write something first.");
        if (!Gemini.name(str(a, "model"))) return no("Choose a model first.");
        talk.said(c, str(a, "model"), words(a.get("with")), Boolean.TRUE.equals(a.get("mine")));
        return ask();
    }
    /** what the owner's services answered, or nothing: the last step again */
    private Map<String, Object> more(Map<String, Object> a) {
        if (a.get("results") instanceof List) for (Object o : (List<?>) a.get("results")) if (o instanceof Map) { Map<?, ?> r = (Map<?, ?>) o; talk.answered(String.valueOf(r.get("id")), String.valueOf(r.get("text")), Boolean.TRUE.equals(r.get("fault"))); }
        return ask();
    }
    private Map<String, Object> ask() {
        String shut = closed("gemini"); if (shut != null) return no(shut);
        String k = key(); if (k == null) return noKey();
        if (talk.size() == 0) return no("Write something first.");
        List<String[]> mine = null;
        if (talk.mine) { mine = new java.util.ArrayList<>(); Map<String, Object> s = state(); if (s.get("services") instanceof List) for (Object x : (List<?>) s.get("services")) { Map<?, ?> m = (Map<?, ?>) x; if (!"gemini".equals(m.get("id")) && !"off".equals(m.get("rule")) && Boolean.TRUE.equals(m.get("signed"))) mine.add(new String[] { String.valueOf(m.get("id")), String.valueOf(m.get("name")), String.valueOf(m.get("about")) }); } }
        if (mine != null && !"off".equals(state().get("meridian"))) mine.add(new String[] { MERIDIAN, "Meridian", "The owner's offline workshop on this phone: his library, his Translator, the Fixer, the Sandbox, Media and the Android Lab" });
        String q = talk.question(mine); long size = q.getBytes(StandardCharsets.UTF_8).length;
        long[] last = new long[1];   // the page gets what is written at most eight times a second
        Http.Answer r = Http.live(Gemini.TALK, k, q, 300_000, t -> { long now = System.currentTimeMillis(); if (live != null && now - last[0] > 120) { last[0] = now; live.text(t); } });
        Map<String, Object> m = Gemini.read(r.code, r.body); if (Http.hushed()) { m = no("Stopped by you."); m.put("stopped", true); }
        door.done("gemini", "ask", "read", size, r.in, m.containsKey("why") ? "failed" : "sent");
        if (!m.containsKey("why")) talk.came((List<?>) m.get("steps"), (List<?>) m.get("calls"));
        m.remove("steps"); return shown(m, k);
    }
    /** what Gemini made is kept here and the page gets a number and, for a picture or a sound, a look at it */
    @SuppressWarnings("unchecked")
    private Map<String, Object> shown(Map<String, Object> m, String k) {
        if (m.get("show") instanceof List) for (Object o : (List<?>) m.get("show")) {
            Map<String, Object> x = (Map<String, Object>) o; if (!"made".equals(x.get("kind"))) continue;
            byte[] b = x.get("data") instanceof String ? Files.bytes((String) x.get("data")) : wait(Gemini.fileOf(String.valueOf(x.get("uri"))), k);
            x.remove("uri"); String mime = String.valueOf(x.get("mime")); if (b == null) { x.remove("data"); x.put("why", "It was made, but it did not reach the phone."); continue; }
            if (b.length > 6 << 20 || "video".equals(x.get("type"))) x.remove("data");
            x.put("id", files.made(mime, b)); x.put("size", (double) b.length);
        }
        return m;
    }
    private static byte[] wait(String file, String k) {
        if (file == null) return null;
        for (int i = 0; i < 60; i++) {
            String s = Gemini.state(Http.gemini(file, k, null, 30000).body); if ("ACTIVE".equals(s)) return Http.film(file, k); if ("FAILED".equals(s)) return null;
            try { Thread.sleep(5000); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return null; }
        }
        return null;
    }
    /** Gemini wants one of the owner's services for this talk: asked once for each, unless reading it is free */
    private Map<String, Object> open(String service, boolean owner) {
        String shut = closed(service); if (shut != null) return no(shut);
        Map<String, Object> may = door.may(service, "open", "read"); Map<String, Object> o = new LinkedHashMap<>();
        if ("no".equals(may.get("answer"))) return no(String.valueOf(may.get("why")));
        if (!"yes".equals(may.get("answer")) && !owner) { o.put("ask", true); o.put("service", service); return o; }
        Map<String, Object> t = toolsOf(service); if (!(t.get("tools") instanceof List)) return t;
        o.put("text", talk.open(service, (List<?>) t.get("tools"))); return o;
    }
    private Map<String, Object> called(String name, Object args, boolean owner) { String[] t = talk.tool(name); return t == null ? no("There is no such tool. Call open_service first.") : call(t[0], t[1], args, owner); }

    private Map<String, Object> make(Map<String, Object> a) {
        String kind = str(a, "kind"), shut = closed("gemini"), k = key(); if (shut != null) return no(shut); if (k == null) return noKey();
        if (!kind.matches("picture|speech|music|film") || !Gemini.name(str(a, "model"))) return no("GleGoo does not know how to make this.");
        if (str(a, "text").trim().isEmpty()) return no("Write something first.");
        String q = Gemini.make(kind, str(a, "model"), str(a, "text"), files.content(words(a.get("files"))), a.get("how") instanceof Map ? (Map<?, ?>) a.get("how") : null);
        Http.Answer r = Http.gemini(Gemini.TALK, k, q, 600_000); Map<String, Object> m = Gemini.read(r.code, r.body);
        door.done("gemini", kind, "read", q.getBytes(StandardCharsets.UTF_8).length, r.in, m.containsKey("why") ? "failed" : "sent"); m.remove("steps"); return shown(m, k);
    }
    /** a long look through the web: Google works on while the phone sleeps, and the page asks after it by its number */
    private Map<String, Object> research(String text) {
        String shut = closed("gemini"), k = key(); if (shut != null) return no(shut); if (k == null) return noKey(); if (text.trim().isEmpty()) return no("Write something first.");
        String q = Gemini.research(text); Http.Answer r = Http.gemini(Gemini.TALK, k, q, 60_000); Map<String, Object> m = Gemini.read(r.code, r.body);
        door.done("gemini", "research", "read", q.getBytes(StandardCharsets.UTF_8).length, r.in, m.containsKey("why") ? "failed" : "sent"); m.remove("steps"); return m;
    }
    private Map<String, Object> look(String id) {
        String shut = closed("gemini"), k = key(); if (shut != null) return no(shut); if (k == null) return noKey(); if (!id.matches("[A-Za-z0-9_-]{1,300}")) return no("There is no such research.");
        Http.Answer r = Http.gemini(Gemini.TALK + "/" + id, k, null, 60_000); Map<String, Object> m = Gemini.read(r.code, r.body); m.remove("steps"); return m;
    }

    private synchronized Map<String, Object> fresh(Map<String, Object> k, boolean now) {
        if (!now && k.get("until") instanceof Number && ((Number) k.get("until")).longValue() > System.currentTimeMillis()) return k;
        Map<String, String> c = client(); if (c == null) return no("The client file from Google is missing.");
        Http.Answer r = Http.post(SignIn.TOKEN, FORM, null, SignIn.refresh(c, String.valueOf(k.get("refresh"))), 30000);
        Map<String, Object> n = SignIn.tokens(r.code, r.body, System.currentTimeMillis(), k);
        if (n.containsKey("why")) { if (Boolean.TRUE.equals(n.get("ended"))) vault.drop(TOKENS); return n; }
        String why = vault.put(TOKENS, n); return why == null ? n : no(why);
    }
    private Map<String, String> client() { Map<String, Object> c = vault.get(CLIENT); if (c == null) return null; Map<String, String> r = new LinkedHashMap<>(); for (Map.Entry<String, Object> e : c.entrySet()) r.put(e.getKey(), String.valueOf(e.getValue())); return r; }

    /** the file the owner picked */
    Map<String, Object> keep(String file) {
        Map<String, String> c = SignIn.client(file); if (c.containsKey("why")) return no(c.get("why"));
        String why = vault.put(CLIENT, c); if (why != null) return no(why);
        vault.drop(TOKENS);   // a sign-in belongs to the client it was made with
        return state();
    }

    /** opens the owner's browser at Google and waits for it to come back */
    Map<String, Object> signIn(String service, boolean write) {
        String shut = closed(service); if (shut != null) return no(shut);
        Map<String, String> c = client(); if (c == null) return no("Add the file from Google first.");
        String scopes = SignIn.scopes(service, write); if (scopes.isEmpty()) return no("GleGoo does not know this service.");
        Back old = back; if (old != null) old.close();
        byte[] a = new byte[32], b = new byte[32]; SecureRandom rnd = new SecureRandom(); rnd.nextBytes(a); rnd.nextBytes(b);
        String verifier = SignIn.random(a), state = SignIn.random(b);
        try (Back k = new Back()) {
            back = k;
            if (!browser.open(SignIn.authUrl(c.get("id"), k.port(), scopes, state, SignIn.challenge(verifier)))) return no("No browser opened.");
            Map<String, String> r = k.wait(state);
            if (r == null) return no("The sign-in was not finished.");
            if (r.containsKey("why")) return no(r.get("why"));
            Http.Answer x = Http.post(SignIn.TOKEN, FORM, null, SignIn.exchange(c, r.get("code"), verifier, k.port()), 30000);
            Map<String, Object> t = SignIn.tokens(x.code, x.body, System.currentTimeMillis(), vault.get(TOKENS));
            if (t.containsKey("why")) return no(String.valueOf(t.get("why")));
            String why = vault.put(TOKENS, t); if (why != null) return no(why);
            if (!SignIn.covers(String.valueOf(t.get("scope")), scopes)) return no("At Google a box was left empty, so this service is not connected. Sign in again and tick it.");
            return state();
        } catch (IOException e) { android.util.Log.w("glegoo", "no port to come back to", e); return no("This phone gave no way back from the browser."); }
        finally { back = null; }
    }

    /** ends it at Google and forgets it here; when Google cannot be reached it is forgotten here all the same, and that is said */
    Map<String, Object> signOut() {
        Map<String, Object> t = vault.get(TOKENS); if (t == null) return state();
        String k = String.valueOf(t.get("refresh")); if (k.isEmpty()) k = String.valueOf(t.get("access"));
        Map<String, Object> s = door.state(); boolean online = s != null && Boolean.TRUE.equals(s.get("online"));
        int code = online ? Http.post(SignIn.REVOKE, FORM, null, SignIn.form("token", k), 20000).code : 0;
        vault.drop(TOKENS);
        return code == 200 ? state() : no("Signed out on this phone. Google was not told: end it there too, at myaccount.google.com, Security, third-party apps.");
    }
}
