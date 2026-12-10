package com.meridian.core;

import android.app.Application;
import android.content.Context;

import com.meridian.core.auralis.Auralis;
import com.meridian.core.care.Caretaker;
import com.meridian.core.care.Maintenance;
import com.meridian.core.constitution.ConstitutionApi;
import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.engine.EngineApi;
import com.meridian.core.episodes.EpisodesApi;
import com.meridian.core.fixes.LibApi;
import com.meridian.core.lang.Lang;
import com.meridian.core.learned.LearnedApi;
import com.meridian.core.ledger.LedgerApi;
import com.meridian.core.mem.MemoryGovernor;
import com.meridian.core.mind.AndroidDb;
import com.meridian.core.mind.MindApi;
import com.meridian.core.mirror.MirrorApi;
import com.meridian.core.peer.PeerApi;
import com.meridian.core.reasoner.ReasonApi;
import com.meridian.core.refresh.Refresh;
import com.meridian.core.settings.SettingsApi;
import com.meridian.core.setup.MeridianSetup;
import com.meridian.core.survival.Survival;
import com.meridian.core.work.AppWake;

import org.json.JSONObject;

import java.util.List;
import java.util.Map;
import java.util.function.IntFunction;

import meridian.bus.ports.PortRules;
import meridian.library.pack.Pack;

/**
 * Core's composition root: the one place that knows every part of Core and joins them. Each part only offers hooks
 * (FamilyDataProvider.extend/own/on, MindApi.gate/recorder/onChange, MirrorApi.rows/text, Refresh.after,
 * RefreshReceiver.onBoot); nothing else in Core calls across parts. attachBaseContext runs before any provider is
 * created, so the family's first call already finds every route.
 */
public final class CoreApp extends Application {
    /** the mirror's budgets in bytes, never a count (Constitution C7); the old Core's numbers */
    static final int CARDS = 6 << 20, FIXES = 8 << 20, LESSONS = 2 << 20, LEARNED = 6 << 20, DOCS = 1 << 20, ARMS = 1 << 20;

    /** what failed while joining Core's parts (shown by the page's core.info); Core keeps running without that part */
    public static final java.util.List<String> WIRE_ERRORS = new java.util.concurrent.CopyOnWriteArrayList<>();

    @Override protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        com.meridian.port.Crash.start(this);   /* a crash from here on is written down and shown at the next start */
        wire(this);
    }

    /**
     * Android sets the application context only after attachBaseContext returns, so until then
     * getApplicationContext() is null, and every part that keeps the app context (the data provider's database, the Mind,
     * the ledger) would fail while being joined. The Application is that context: answer with it.
     */
    @Override public Context getApplicationContext() {
        Context c = super.getApplicationContext();
        return c != null ? c : this;
    }

    @Override public void onCreate() {
        super.onCreate();
        step("MemoryGovernor.init", () -> MemoryGovernor.init(this));
        step("Caretaker.schedule", () -> Caretaker.schedule(this));
    }

    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        MemoryGovernor.onTrimMemory(level);
    }

    static void wire(final Context app) {
        /* the ledger first: every later part records through MindApi.recorder() */
        step("LedgerApi.install", () -> LedgerApi.install(app));
        step("Survival.install", () -> Survival.install(app));                     /* the Mind's write gate (storage, recovery) */
        step("ConstitutionApi.install", () -> ConstitutionApi.install(app));
        step("SettingsApi.install", () -> SettingsApi.install(app));
        step("ReasonApi.install", () -> ReasonApi.install(app));
        step("EpisodesApi.install", () -> EpisodesApi.install(app));
        step("LibApi.install", () -> LibApi.install(app));                       /* lib.* */
        step("LearnedApi.install", () -> LearnedApi.install(app));                   /* the learned namespaces live in the Mind's database */
        step("PeerApi.install", () -> PeerApi.install(app));                      /* peer.* */
        step("Lang.install", () -> Lang.install(app));                         /* lang.* */
        step("Auralis.install", () -> Auralis.install(app));                      /* auralis.* */
        step("EngineApi.install", () -> EngineApi.install(app));                    /* engine.* */
        FamilyDataProvider.extend("mind.", (ctx, method, x, caller) -> MindApi.handle(app, method, x, caller));

        step("MirrorApi.install", () -> MirrorApi.install(app));
        step("mirror", () -> mirror(app));

        FamilyDataProvider.on(new FamilyDataProvider.Events() {
            @Override public void started(Context ctx) {
                Refresh.onStart(ctx);
                background("meridian-start", () -> Maintenance.keepSearch(app));
            }
            /* work sent to an app wakes it (wake: true); release: true lets Core close the sender again if Core opened it */
            @Override public void sent(Context ctx, String port, String from, String json) {
                try {
                    JSONObject m = new JSONObject(json);
                    String to = PortRules.ownerOf(port);
                    if (m.optBoolean("wake", false) && to != null && !to.equals(from)) AppWake.open(ctx, to, PortRules.pkgOf(to), from, m.optString("kind", ""));
                    if (m.optBoolean("release", false) && from != null && !"core".equals(from)) AppWake.release(ctx, from, PortRules.pkgOf(from));
                } catch (Throwable ignored) { }
            }
            /* an app's check-in is judged at once, so tlm.roster follows it */
            @Override public void published(Context ctx, String port, String from) {
                if (port.startsWith("tlm.app.")) background("meridian-roster", () -> Maintenance.roster(app));
            }
        });

        Refresh.after(c -> { Maintenance.roster(c); Maintenance.auto(c); });
        Refresh.after(MeridianSetup::check);
    }

    /** the nine mirror sections, each from the part that keeps it */
    static void mirror(final Context app) {
        MirrorApi.rows("cards", CARDS, locked(n -> MindApi.mind(app).mirrorCards(n)));
        MirrorApi.rows("fixes", FIXES, locked(n -> LibApi.lib(app).mirror("fix", n, MindApi.mind(app))));
        MirrorApi.rows("lessons", LESSONS, locked(n -> LibApi.lib(app).mirror("lesson", n, MindApi.mind(app))));
        MirrorApi.rows("learned", LEARNED, locked(n -> LearnedApi.cards(app).mirror(n)));
        MirrorApi.rows("docs", DOCS, locked(n -> MindApi.mind(app).mirrorDocs(n)));
        MirrorApi.rows("arms", ARMS, locked(n -> MindApi.mind(app).mirrorArms(n)));
        MirrorApi.text("trust", () -> {
            try {
                long records;
                synchronized (AndroidDb.LOCK) {
                    List<Map<String, Object>> r = AndroidDb.get(app).rows("SELECT COUNT(*) AS n FROM trust");
                    records = r.isEmpty() ? 0 : ((Number) r.get(0).get("n")).longValue();
                }
                return new JSONObject().put("records", records).put("head", LedgerApi.get(app).head()).put("ok", LedgerApi.get(app).ok()).toString();
            } catch (Exception e) { return "{}"; }
        });
        MirrorApi.text("care", () -> Caretaker.last(app));
        MirrorApi.text("pack", Pack::text);
    }

    /** one part joined; a failure is kept and logged, and the others are still joined */
    static void step(String what, Runnable r) {
        try { r.run(); }
        catch (Throwable t) { WIRE_ERRORS.add(what + ": " + t); android.util.Log.e("MeridianCore", "joining " + what, t); }
    }

    static IntFunction<List<Map<String, Object>>> locked(IntFunction<List<Map<String, Object>>> f) {
        return n -> { synchronized (AndroidDb.LOCK) { return f.apply(n); } };
    }

    static void background(String name, Runnable r) {
        Thread t = new Thread(() -> { try { r.run(); } catch (Throwable e) { android.util.Log.w("MeridianCore", name, e); } }, name);
        t.setDaemon(true); t.start();
    }
}
