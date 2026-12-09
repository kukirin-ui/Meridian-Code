// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Refresh.java, whole file (lines 1-248)
package com.meridian.core.mind;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 3.0.15: what is new reaches Aurora and the maintenance helpers by itself, on every update and every start of Core.
 *
 * Before: Aurora read the phone's state (screen, setup, Health, running work) fresh at each question, and the knowledge pack
 * came with each new Core, but what Meridian itself can do she knew only from five fixed sentences and what the screen
 * shows; Health's published state (health/maint) was refreshed only when Core's screen opened or the Caretaker ran, so
 * after an update the pages could show the state from before it.
 *
 * Now, when Core's versionCode differs from the one it last refreshed for (checked at every start of Core's process and
 * on MY_PACKAGE_REPLACED), Core:
 *   1. puts Meridian's release history (docs/history/releases.json, shipped in Core as the asset
 *      meridian-docs/releases.json) into Core's Mind as context cards ("ctx"), one per release under a stable id
 *      (meridian-rel-<version>), plus one "what's new" card (the newest three). Owner "aurora", trust SOURCE (it is the
 *      project's own documentation; never VERIFIED: Mind.put caps an app's trust at SOURCE). A card whose text did not
 *      change is not written again; a release no longer in the history is retired (restorable, never deleted). A text
 *      in which Core's secret scan finds anything is refused, not stored.
 *   2. runs Maintenance (its look, and the repairs read-write allows) and the roster, so health/maint and tlm.roster
 *      describe the new release at once;
 *   3. writes its small index to Core data aurora/know {version, code, at, cards, written, retired, refused, why} and one
 *      Trust Ledger record (refresh.version).
 * Nothing new is stored anywhere else: Core's Mind (cards, FTS, mirror, ledger) and Core data are the one connected system.
 * The pure parts (cards from the history, what to retire) are checked by RefreshTest.
 *
 * 3.0.31: Aurora's manual comes the same way. docs/manual/*.md (every part and function of the five apps, and an answer for
 * every problem Health can show) and docs/SUITE-INVENTORY.txt (every page and control) become docs/manual/manual.json
 * (tools/manual.py), shipped as meridian-docs/manual.json; each entry is one context card meridian-man-*, written, kept or
 * retired exactly like the release cards. tests/manualtest.js fails the build when a problem Core can show has no answer in it.
 */
public final class Refresh {
    private Refresh() { }

    static final String STORE = "meridian-refresh", OWNER = "aurora", PREFIX = "meridian-rel-", NEWS = "meridian-whats-new", MANUAL = "meridian-man-";
    static final int MAX_BODY = 3000;

    /** one card: stable id, title, body, url (meridian:release/<version>) */
    public static final class Card {
        public final String id, title, body, url;
        Card(String id, String title, String body, String url) { this.id = id; this.title = title; this.body = body; this.url = url; }
    }

    /* ---------------------------------------------------------------- pure (RefreshTest) */

    public static boolean due(long refreshedFor, long current) { return current > 0 && refreshedFor != current; }

    /** a stable id for a release: meridian-rel-3-0-1-4 */
    public static String releaseId(String version) {
        String v = String.valueOf(version == null ? "" : version).toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        return v.isEmpty() ? null : (PREFIX + v).substring(0, Math.min(64, PREFIX.length() + v.length()));
    }

    /** the notes' markdown as plain words: no bold, no code marks, links as their text */
    public static String plain(String md) {
        return String.valueOf(md == null ? "" : md).replaceAll("\\*\\*|__|`", "").replaceAll("\\[([^\\]]+)\\]\\([^)]*\\)", "$1").replaceAll("\\s+", " ").trim();
    }

    /** the cards of a release history (releases.json: newest first): one per release, then "what's new" (the newest n) */
    public static List<Card> cards(JSONArray releases, int newest) {
        List<Card> out = new ArrayList<>();
        if (releases == null) return out;
        Set<String> seen = new HashSet<>();
        StringBuilder news = new StringBuilder();
        int inNews = 0;
        for (int i = 0; i < releases.length(); i++) {
            JSONObject r = releases.optJSONObject(i);
            if (r == null) continue;
            String version = r.optString("version", "").trim(), id = releaseId(version);
            if (id == null || !seen.add(id)) continue;
            /* the release's notes; a release without notes has its site lines, its highlights or its commit lines */
            JSONArray notes = r.optJSONArray("notes");
            for (String k : new String[] { "site", "highlights", "commits" })
                if (notes == null || notes.length() == 0) notes = r.optJSONArray(k);
            StringBuilder b = new StringBuilder();
            String date = r.optString("date", "");
            b.append("Meridian Family ").append(version).append(date.isEmpty() ? "" : " (" + date + ")").append(". ");
            int n = 0;
            for (int j = 0; notes != null && j < notes.length(); j++) {
                JSONObject x = notes.optJSONObject(j);
                String t = plain(x == null ? notes.optString(j, "") : x.optString("text", ""));
                if (t.isEmpty()) continue;
                String g = x == null ? "" : plain(x.optString("group", ""));
                b.append(g.isEmpty() ? "" : g + ": ").append(t).append(t.endsWith(".") ? " " : ". ");
                n++;
            }
            if (n == 0) continue;
            String body = clip(b.toString().trim(), MAX_BODY);
            out.add(new Card(id, "Meridian " + version + ": what this release brought", body, "meridian:release/" + version));
            if (inNews < newest) { news.append(clip(body, 900)).append("\n"); inNews++; }
        }
        if (inNews > 0) out.add(new Card(NEWS, "What's new in Meridian (the latest " + inNews + " releases)", news.toString().trim(), "meridian:whats-new"));
        return out;
    }

    /** the manual's cards (manual.json {cards:[{id,title,body,url}]}): only ids under meridian-man-, each once, body clipped */
    public static List<Card> manual(JSONObject doc) {
        List<Card> out = new ArrayList<>();
        JSONArray a = doc == null ? null : doc.optJSONArray("cards");
        Set<String> seen = new HashSet<>();
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            if (x == null) continue;
            String id = x.optString("id", ""), title = x.optString("title", "").trim(), body = x.optString("body", "").trim();
            if (!id.startsWith(MANUAL) || id.length() > 64 || title.isEmpty() || body.isEmpty() || !seen.add(id)) continue;
            out.add(new Card(id, title, clip(body, MAX_BODY), x.optString("url", "meridian:manual")));
        }
        return out;
    }

    /** the ids written for an earlier release that this history no longer has: they are retired */
    public static List<String> gone(Set<String> before, List<Card> now) {
        Set<String> keep = new HashSet<>();
        for (Card c : now) keep.add(c.id);
        List<String> out = new ArrayList<>();
        for (String id : before) if (!keep.contains(id)) out.add(id);
        java.util.Collections.sort(out);
        return out;
    }

    /** a short fingerprint of a card's text: a card that did not change is not written (nor ledgered) again */
    public static String print(Card c) {
        try {
            MessageDigest d = MessageDigest.getInstance("SHA-256");
            byte[] h = d.digest((c.title + "\n" + c.body + "\n" + c.url).getBytes(StandardCharsets.UTF_8));
            StringBuilder s = new StringBuilder(); for (int i = 0; i < 8; i++) s.append(String.format(java.util.Locale.ROOT, "%02x", h[i]));
            return s.toString();
        } catch (Exception e) { return String.valueOf((c.title + c.body + c.url).hashCode()); }
    }

    static String clip(String s, int n) { return s.length() <= n ? s : s.substring(0, n - 1).trim() + "…"; }

    /* ---------------------------------------------------------------- on the phone */

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE); }

    /** Core's process started: refresh when this versionCode has not been refreshed for (off the main thread) */
    public static void onStart(final Context c) {
        final Context a = c.getApplicationContext();
        Thread t = new Thread(() -> {
            /* Core's process is new: a page must not read "listening" from before it (Android ended the old one without a
               word); auralis/state says what is true now (off, and whether you wanted it on) */
            try { if (!com.meridian.core.auralis.AuralisService.Companion.running()) com.meridian.core.auralis.Auralis.INSTANCE.put(a, "state", com.meridian.core.auralis.Auralis.INSTANCE.state(a).toString()); }
            catch (Throwable e) { android.util.Log.w("MeridianRefresh", "auralis state", e); }
            try { Thread.sleep(4000); run(a, "start", false); } catch (Throwable e) { android.util.Log.w("MeridianRefresh", "refresh at start failed", e); }
        }, "meridian-refresh");
        t.setDaemon(true); t.start();
    }

    /** the refresh; force: do it even when this versionCode was refreshed already (MY_PACKAGE_REPLACED, a reinstall) */
    public static synchronized JSONObject run(Context c, String why, boolean force) {
        JSONObject o = new JSONObject();
        try {
            long code = 0; String name = "";
            try { android.content.pm.PackageInfo me = c.getPackageManager().getPackageInfo(c.getPackageName(), 0); code = me.getLongVersionCode(); name = me.versionName == null ? "" : me.versionName; }
            catch (Exception e) { android.util.Log.w("MeridianRefresh", "Core cannot read its own version", e); }
            SharedPreferences sp = prefs(c);
            if (!force && !due(sp.getLong("code", -1), code)) return o.put("ok", true).put("skipped", "already refreshed for " + code);
            int written = 0, same = 0, refused = 0, retired = 0;
            List<Card> cards = cards(history(c), 3);
            int rel = cards.size();
            List<Card> man = manual(manualDoc(c));
            cards.addAll(man);
            Set<String> before = new HashSet<>(sp.getStringSet("ids", new HashSet<>()));
            SharedPreferences.Editor ed = sp.edit();
            Set<String> ids = new HashSet<>();
            for (Card k : cards) {
                if (!Secrets.scan(k.title + "\n" + k.body).isEmpty()) { refused++; continue; }   /* never stored with a secret in it */
                String p = print(k);
                ids.add(k.id);
                if (p.equals(sp.getString("p:" + k.id, ""))) { same++; continue; }
                JSONObject r = put(c, new JSONObject().put("kind", "ctx").put("id", k.id).put("title", k.title).put("body", k.body).put("url", k.url).put("trust", "SOURCE"));
                if (r.optBoolean("ok", false)) { written++; ed.putString("p:" + k.id, p); }
                else android.util.Log.w("MeridianRefresh", "card " + k.id + " not stored: " + r.optString("why"));
            }
            /* no history or no manual in this Core (a missing asset): nothing of that kind is retired on that account */
            List<String> drop = new ArrayList<>();
            for (String id : gone(before, cards))
                if (id.startsWith(MANUAL) ? !man.isEmpty() : rel > 0) drop.add(id); else ids.add(id);
            for (String id : drop) {
                JSONObject r = put(c, new JSONObject().put("kind", "ctx").put("id", id).put("retire", true).put("reason", id.startsWith(MANUAL) ? "no longer in Meridian's manual" : "no longer in Meridian's release history"));
                if (r.optBoolean("ok", false)) { retired++; ed.remove("p:" + id); }
            }
            ed.putStringSet("ids", ids).putLong("code", code).putLong("at", System.currentTimeMillis()).apply();
            /* the maintenance helpers read the new release now: Health's look (and the repairs read-write allows), the roster */
            final Context a = c.getApplicationContext();
            Thread m = new Thread(() -> {
                try { Maintenance.roster(a); } catch (Throwable e) { android.util.Log.w("MeridianRefresh", "roster after the update", e); }
                try { Maintenance.auto(a); } catch (Throwable e) { android.util.Log.w("MeridianRefresh", "maintenance after the update", e); }
            }, "meridian-refresh-maint");
            m.setDaemon(true); m.start();
            o.put("ok", true).put("version", name).put("code", code).put("at", System.currentTimeMillis()).put("why", why)
                .put("cards", ids.size()).put("manual", man.size()).put("written", written).put("same", same).put("retired", retired).put("refused", refused);
            FamilyDataProvider.write(c, "aurora", "know", o.toString());
            try { synchronized (Mind.class) { Mind.db(c); Mind.ledger("refresh.version", "core", "release " + name + " (" + code + ")", "refreshed",
                why + ": " + rel + " release cards and " + man.size() + " manual cards (" + written + " written, " + retired + " retired, " + refused + " refused); maintenance and roster looked again"); } }
            catch (Throwable e) { android.util.Log.w("MeridianRefresh", "ledger", e); }
        } catch (Throwable t) {
            try { o.put("ok", false).put("why", String.valueOf(t.getMessage())); } catch (Throwable ignored) { }
        }
        /* 3.0.32 the pulse */
        Beat.mark(c, "core.refresh", o.optBoolean("ok"), 0, why + ": " + o.optInt("cards") + " release cards, " + o.optInt("manual") + " manual cards", o.optBoolean("ok") ? null : o.optString("why"));
        return o;
    }

    private static JSONObject put(Context c, JSONObject in) {
        Bundle x = new Bundle(); x.putString("v", in.toString());
        try { return new JSONObject(Mind.handle(c, "mind.put", x, OWNER).getString("v")); } catch (Throwable e) { return new JSONObject(); }
    }

    /** docs/manual/manual.json as shipped in Core; null when it is missing */
    static JSONObject manualDoc(Context c) {
        try (InputStream in = c.getAssets().open("meridian-docs/manual.json")) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(1 << 18);
            byte[] buf = new byte[1 << 15]; int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            return new JSONObject(new String(o.toByteArray(), StandardCharsets.UTF_8));
        } catch (Throwable t) { android.util.Log.w("MeridianRefresh", "Aurora's manual not in Core", t); return null; }
    }

    /** docs/history/releases.json as shipped in Core (newest first); empty when it is missing */
    static JSONArray history(Context c) {
        try (InputStream in = c.getAssets().open("meridian-docs/releases.json")) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(1 << 17);
            byte[] buf = new byte[1 << 15]; int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            String s = new String(o.toByteArray(), StandardCharsets.UTF_8).trim();
            return s.startsWith("[") ? new JSONArray(s) : new JSONObject(s).optJSONArray("releases");
        } catch (Throwable t) { android.util.Log.w("MeridianRefresh", "release history not in Core", t); return new JSONArray(); }
    }
}
