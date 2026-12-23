package com.meridian.core.refresh;

import android.content.Context;
import android.content.SharedPreferences;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.mind.MindApi;
import com.meridian.core.pulse.Beats;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

import meridian.core.secrets.SecretScan;
import meridian.kernel.json.Json;
import meridian.library.refresh.RefreshCards;
import meridian.library.refresh.RefreshCards.Card;

/**
 * On every update and every start of Core (when Core's versionCode differs from the one it last refreshed for): the
 * release history and Aurora's manual go into Core's Mind as context cards (RefreshCards; owner aurora, trust SOURCE at
 * most), a card with a secret in it is refused, an unchanged card is not written again, one no longer shipped is retired;
 * then the maintenance helpers look again (after: Core's composition root adds them) and the index goes to Core data
 * aurora/know, with one ledger record. The old Core Refresh.
 */
public final class Refresh {
    private Refresh() { }

    static final String STORE = "meridian-refresh";
    private static final List<Consumer<Context>> AFTER = new java.util.concurrent.CopyOnWriteArrayList<>();
    /** what runs after a refresh (the maintenance look, the roster) */
    public static void after(Consumer<Context> r) { AFTER.add(r); }

    /** Core's process started: refresh when this versionCode has not been refreshed for (off the main thread) */
    public static void onStart(final Context c) {
        final Context a = c.getApplicationContext();
        Thread t = new Thread(() -> { try { Thread.sleep(4000); run(a, "start", false); } catch (Throwable e) { android.util.Log.w("MeridianRefresh", "refresh at start failed", e); } }, "meridian-refresh");
        t.setDaemon(true); t.start();
    }

    private static Map<String, Object> obj(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    /** the refresh; force: even when this versionCode was refreshed already (MY_PACKAGE_REPLACED, a reinstall) */
    public static synchronized Map<String, Object> run(Context c, String why, boolean force) {
        String[] govWhy = new String[1];
        long lease = com.meridian.core.mem.CoreGovernor.acquire(c, "library-refresh",
            meridian.hardware.memoryguard.Governor.Rank.INDEX,
            meridian.hardware.memoryguard.Governor.Need.of(64, 1), true, 0L, govWhy);
        if (lease == 0L) return obj("ok", false, "deferred", true, "why", "Governor held back refresh: " + govWhy[0]);
        running = true;
        try { com.meridian.core.mem.CoreGovernor.works(lease); return runNow(c, why, force); }
        finally {
            com.meridian.core.mem.CoreGovernor.release(c, lease);
            running = false;
            com.meridian.core.pulse.CoreBoard.poke(c, "library/refresh");
        }
    }

    /** a refresh is running now (the Board's look says so) */
    static volatile boolean running;

    private static Map<String, Object> runNow(Context c, String why, boolean force) {
        Map<String, Object> o = new LinkedHashMap<>();
        try {
            long code = 0; String name = "";
            try { android.content.pm.PackageInfo me = c.getPackageManager().getPackageInfo(c.getPackageName(), 0); code = me.getLongVersionCode(); name = me.versionName == null ? "" : me.versionName; }
            catch (Exception e) { android.util.Log.w("MeridianRefresh", "Core cannot read its own version", e); }
            SharedPreferences sp = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
            if (!force && !RefreshCards.due(sp.getLong("code", -1), code)) { o.put("ok", true); o.put("skipped", "already refreshed for " + code); return o; }
            int written = 0, same = 0, refused = 0, retired = 0, failed = 0;
            List<Card> cards = RefreshCards.cards(RefreshCards.history(), 3);
            int rel = cards.size();
            List<Card> man = RefreshCards.manual(RefreshCards.manualDoc());
            cards.addAll(man);
            Set<String> before = new HashSet<>(sp.getStringSet("ids", new HashSet<>()));
            SharedPreferences.Editor ed = sp.edit();
            Set<String> ids = new HashSet<>();
            for (Card k : cards) {
                com.meridian.core.mem.CoreGovernor.goOn();
                if (!SecretScan.scan(k.title + "\n" + k.body).isEmpty()) { refused++; if (before.contains(k.id)) ids.add(k.id); continue; }   /* never stored with a secret in it */
                String p = RefreshCards.print(k);
                ids.add(k.id);
                if (p.equals(sp.getString("p:" + k.id, ""))) { same++; continue; }
                Map<String, Object> r = put(c, obj("kind", "ctx", "id", k.id, "title", k.title, "body", k.body, "url", k.url, "trust", "SOURCE"));
                if (Boolean.TRUE.equals(r.get("ok"))) { written++; ed.putString("p:" + k.id, p); }
                else { failed++; android.util.Log.w("MeridianRefresh", "card " + k.id + " not stored: " + r.get("why")); }
            }
            /* no history or no manual in this Core (a missing resource): nothing of that kind is retired on that account */
            for (String id : RefreshCards.gone(before, cards)) {
                if (id.startsWith(RefreshCards.MANUAL) ? man.isEmpty() : rel == 0) { ids.add(id); continue; }
                Map<String, Object> r = put(c, obj("kind", "ctx", "id", id, "retire", true, "reason", id.startsWith(RefreshCards.MANUAL) ? "no longer in Meridian's manual" : "no longer in Meridian's release history"));
                if (Boolean.TRUE.equals(r.get("ok"))) { retired++; ed.remove("p:" + id); }
                else { failed++; ids.add(id); android.util.Log.w("MeridianRefresh", "card " + id + " not retired: " + r.get("why")); }
            }
            /* A partial refresh must be retried on the next Core start; preserve ids whose retirement failed. */
            ed.putStringSet("ids", ids).putLong("code", failed == 0 ? code : -1).putLong("at", System.currentTimeMillis()).apply();
            final Context a = c.getApplicationContext();
            Thread m = new Thread(() -> { for (Consumer<Context> h : AFTER) try { h.accept(a); } catch (Throwable e) { android.util.Log.w("MeridianRefresh", "after the refresh", e); } }, "meridian-refresh-maint");
            m.setDaemon(true); m.start();
            o.put("ok", failed == 0); o.put("failed", (double) failed); o.put("version", name); o.put("code", (double) code); o.put("at", (double) System.currentTimeMillis()); o.put("why", why);
            o.put("cards", (double) ids.size()); o.put("manual", (double) man.size()); o.put("written", (double) written); o.put("same", (double) same); o.put("retired", (double) retired); o.put("refused", (double) refused);
            FamilyDataProvider.write(c, "aurora", "know", Json.json(o));
            MindApi.recorder().record("refresh.version", "core", "release " + name + " (" + code + ")", failed == 0 ? "refreshed" : "partial; retry next Core start",
                why + ": " + rel + " release cards and " + man.size() + " manual cards (" + written + " written, " + retired + " retired, " + refused + " refused, " + failed + " failed); maintenance and roster looked again");
        } catch (Throwable t) { o.put("ok", false); o.put("why", String.valueOf(t.getMessage())); }
        boolean ok = Boolean.TRUE.equals(o.get("ok"));
        Beats.mark(c, "core.refresh", ok, 0, why + ": " + o.get("cards") + " cards (" + o.get("manual") + " from the manual)", ok ? null : "partial refresh; " + o.get("failed") + " card operation(s) failed and will be retried on next Core start");
        return o;
    }

    /** the card is Aurora's (owner aurora), so trust is capped at SOURCE by the Mind's own rule */
    private static Map<String, Object> put(Context c, Map<String, Object> in) {
        android.os.Bundle x = new android.os.Bundle(); x.putString("v", Json.json(in));
        try { Object r = Json.parse(MindApi.handle(c, "mind.put", x, RefreshCards.OWNER).getString("v")); return r instanceof Map ? cast(r) : new LinkedHashMap<>(); }
        catch (Throwable e) { return new LinkedHashMap<>(); }
    }
    @SuppressWarnings("unchecked") private static Map<String, Object> cast(Object o) { return (Map<String, Object>) o; }
}
