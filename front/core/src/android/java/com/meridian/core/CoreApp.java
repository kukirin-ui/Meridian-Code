package com.meridian.core;

import android.app.Application;
import android.content.Context;

import com.meridian.core.auralis.Auralis;
import com.meridian.core.auralis.AuralisKeep;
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
import meridian.library.mind.Split;
import com.meridian.core.mind.MindApi;
import com.meridian.core.mirror.MirrorApi;
import com.meridian.core.peer.PeerApi;
import com.meridian.core.reasoner.ReasonApi;
import com.meridian.core.refresh.Refresh;
import com.meridian.core.refresh.RefreshReceiver;
import com.meridian.core.pulse.CoreBoard;
import com.meridian.core.settings.SettingsApi;
import com.meridian.core.setup.MeridianSetup;
import com.meridian.core.survival.Survival;
import com.meridian.core.vpn.CoreVpn;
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
        if (standby()) return;   /* the stand-in has none of Core's parts: that is why it is up in a moment */
        com.meridian.port.Crash.start(this);   /* a crash from here on is written down and shown at the next start */
        watchdog(this);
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

    /** this process is ":standby" (bus/ports StandbyProvider), not Core itself */
    private static boolean standby() {
        if (android.os.Build.VERSION.SDK_INT >= 28) return Application.getProcessName().endsWith(":standby");
        try (java.io.FileInputStream in = new java.io.FileInputStream("/proc/self/cmdline")) {
            byte[] b = new byte[256]; int n = in.read(b); return n > 0 && new String(b, 0, n, java.nio.charset.StandardCharsets.UTF_8).trim().endsWith(":standby");
        } catch (java.io.IOException e) { return false; }
    }

    @Override public void onCreate() {
        super.onCreate();
        if (standby()) return;
        step("MemoryGovernor.init", () -> MemoryGovernor.init(this));
        step("Caretaker.schedule", () -> Caretaker.schedule(this));
    }

    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (standby()) return;
        MemoryGovernor.onTrimMemory(level);
    }

    static void wire(final Context app) {
        /* GleGoo has no crash file of its own: Core writes it like every other app's */
        com.meridian.core.google.GoogleDoor.falls = t -> com.meridian.port.Download.text(app, com.meridian.port.CrashFile.name("glegoo", System.currentTimeMillis()), t);
        /* the ledger first: every later part records through MindApi.recorder() */
        step("LedgerApi.install", () -> LedgerApi.install(app));
        step("Survival.install", () -> Survival.install(app));                     /* the Mind's write gate (storage, recovery) */
        step("ConstitutionApi.install", () -> ConstitutionApi.install(app));
        step("SettingsApi.install", () -> SettingsApi.install(app));
        step("Switches.board", () -> SettingsApi.onChange(x -> CoreBoard.poke(app, "care/maintenance")));   /* a switch changed: Health and Aurora know at once */
        step("HeatGuard", () -> {   /* the owner's Heat Guard is the Governor's and every job's: one rule for all heavy work */
            java.util.function.Consumer<meridian.core.settings.Suite.State> f = s ->
                com.meridian.core.mem.CoreGovernor.heatRule(app, s.heatOn, s.heat[0], s.safe[0], s.holdMin * 60_000L, s.own);
            com.meridian.core.mem.CoreGovernor.onHeat(HeatNotice::heard);
            f.accept(SettingsApi.state(app)); SettingsApi.onChange(f);
            com.meridian.core.work.WorkService.HEAT = new com.meridian.core.work.WorkService.HeatGate() {
                private meridian.hardware.memoryguard.Heat.Work of(String work) { return meridian.hardware.memoryguard.Heat.Work.of(work); }
                @Override public String why(String work) { return of(work) == null ? "" : com.meridian.core.mem.CoreGovernor.heat().why(of(work)); }
                @Override public void waits(Context c, String work) { if (of(work) != null) HeatNotice.waits(c, of(work), com.meridian.core.mem.CoreGovernor.heat()); }
            };
        });
        step("CoreVpn.state", () -> CoreVpn.onChange(on -> SettingsApi.setHardOffline(app, on)));
        step("ReasonApi.install", () -> ReasonApi.install(app));
        step("EpisodesApi.install", () -> EpisodesApi.install(app));
        step("LibApi.install", () -> LibApi.install(app));                       /* lib.* */
        step("LearnedApi.install", () -> LearnedApi.install(app));                   /* the learned namespaces live in the Mind's database */
        step("PeerApi.install", () -> PeerApi.install(app));                      /* peer.* */
        step("Lang.install", () -> Lang.install(app));                         /* lang.* */
        step("Auralis.install", () -> Auralis.install(app));                      /* auralis.* */
        step("FixerApi", () -> com.meridian.core.fixer.FixerApi.install(app));   /* fixer.* : the one read-only guard */
        step("CoreJournal.install", () -> com.meridian.core.ledger.CoreJournal.install(app));   /* journal.* : every app's Flight recorder reads the Journal */
        step("ProvenApi", () -> com.meridian.core.proven.ProvenApi.install(app));   /* proven.* : a port's best measured settings, for every app */
        step("FixerEngine", () -> com.meridian.core.fixer.FixerEngine.install(app));   /* Core's Fixer (core/fixer): the tested engine, learned rules, the model record, for every app */
        step("EngineApi.dispatcher", () -> {
            FamilyDataProvider.extend("engine.", (ctx, method, x, caller) -> EngineApi.handle(method, x));
            EngineApi.warm();
            com.meridian.core.engine.FindTuner.load(app);   /* the search's bars, as last measured on this phone */
        });                    /* engine.* */
        step("OnlineApi", () -> { com.meridian.core.online.OnlineApi.install(app); com.meridian.core.setup.SelfTestRun.gate = meridian.peer.online.GateCheck::run; com.meridian.core.online.OnlineApi.work = AGENT; });   /* online.* : the tools for an agent outside, off until the owner switches it on */
        step("CoreAsks", () -> CoreAsks.install(app));   /* the engines' asks between the apps (bus/ports AskDesk) */
        FamilyDataProvider.extend("mind.", (ctx, method, x, caller) -> MindApi.handle(app, method, x, caller));

        step("MirrorApi.install", () -> MirrorApi.install(app));
        step("mirror", () -> mirror(app));

        FamilyDataProvider.on(new FamilyDataProvider.Events() {
            @Override public void started(Context ctx) {
                Refresh.onStart(ctx);
                background("meridian-start", () -> Maintenance.keepSearch(app));
                /* the profile's verified rows: the Mind's build cards whose run worked (engine/bench-runner, proven-settings) */
                com.meridian.core.work.PlatformKeeper.measures(c -> {
                    StringBuilder b = new StringBuilder();
                    for (java.util.Map<String, Object> r : com.meridian.core.mind.MindApi.mind(c).cards("build-")) {
                        meridian.library.mind.BuildCard bc = meridian.library.mind.BuildCard.of(String.valueOf(r.get("body")));
                        if (bc == null || !bc.ok) continue;
                        b.append(String.join("|", "B", bc.port, bc.role, bc.model.replace('|', '/'), bc.build, bc.method, "true",
                            String.format(java.util.Locale.ROOT, "%.1f", bc.ppTps), String.format(java.util.Locale.ROOT, "%.1f", bc.tgTps),
                            String.valueOf(bc.rssMb), String.valueOf(r.get("at")), String.valueOf(r.get("trust")))).append('\n');
                    }
                    return b.toString();
                });
                background("meridian-platform", () -> com.meridian.core.work.PlatformKeeper.ensure(app, false));   /* the profile: built only when its key changed */
            }
            /* work sent to an app wakes it (wake: true); release: true lets Core close the sender again if Core opened it */
            @Override public void sent(Context ctx, String port, String from, String json) {
                try {
                    JSONObject m = new JSONObject(json);
                    String to = PortRules.ownerOf(port);
                    if (m.optBoolean("wake", false) && to != null && !to.equals(from)) AppWake.open(ctx, to, PortRules.pkgOf(to), from, m.optString("kind", ""));
                    if (m.optBoolean("release", false) && from != null && !"core".equals(from)) AppWake.release(ctx, from, PortRules.pkgOf(from));
                } catch (Throwable ignored) { android.util.Log.w("front.core", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            }
            /* an app's check-in is judged at once, so tlm.roster follows it */
            @Override public void published(Context ctx, String port, String from) {
                if (port.startsWith("tlm.app.")) background("meridian-roster", () -> Maintenance.roster(app));
            }
        });

        Refresh.after(c -> { Maintenance.roster(c); Maintenance.auto(c); });
        /* a model start asks the Governor (hardware/memory-guard) after the Fit says it fits: who gets the phone */
        com.meridian.core.work.WorkService.GATE = new com.meridian.core.work.WorkService.WakeGate() {
            final java.util.Map<Integer, Long> held = new java.util.concurrent.ConcurrentHashMap<>();
            @Override public String admit(Context c, int port, long needMb, java.util.List<Integer> leaving) {
                Long old = held.remove(port);
                if (old != null) com.meridian.core.mem.CoreGovernor.release(c, old);
                try {   /* a port that stopped answering no longer holds its share */
                    org.json.JSONArray ps = new JSONObject(com.meridian.core.work.CorePorts.state(c)).optJSONArray("ports");
                    if (ps != null) for (int i = 0; i < ps.length(); i++) {
                        JSONObject p = ps.getJSONObject(i);
                        if ("DOWN".equals(p.optString("health"))) { Long id = held.remove(p.optInt("port")); if (id != null) com.meridian.core.mem.CoreGovernor.release(c, id); }
                    }
                } catch (Throwable e) { android.util.Log.w("front.core", "the ports were not read for the Governor", e); }
                boolean pausable = com.meridian.core.work.CorePorts.sleepable(c, port);
                meridian.hardware.memoryguard.Governor.Need need = meridian.hardware.memoryguard.Governor.Need.of(needMb, 0);
                java.util.List<String> out = new java.util.ArrayList<>(); for (int p : leaving) out.add("port " + p);
                meridian.hardware.memoryguard.Governor.Answer a = out.isEmpty()
                    ? com.meridian.core.mem.CoreGovernor.ask(c, "port " + port, meridian.hardware.memoryguard.Governor.Rank.MODEL, need, pausable, 0)
                    : com.meridian.core.mem.CoreGovernor.askReplacing(c, "port " + port, meridian.hardware.memoryguard.Governor.Rank.MODEL, need, pausable, out);
                if (a.kind == meridian.hardware.memoryguard.Governor.Kind.GRANTED) { held.put(port, a.lease.id); return null; }
                if (a.kind == meridian.hardware.memoryguard.Governor.Kind.QUEUED) com.meridian.core.mem.CoreGovernor.release(c, a.lease.id);   /* a start does not wait in line: it says why now */
                return a.why;
            }
            @Override public void ended(Context c, int port) { Long id = held.remove(port); if (id != null) com.meridian.core.mem.CoreGovernor.release(c, id); }
        };
        /* between two models that do a job as well, the faster one: the speed the server measured with that model on that port */
        com.meridian.core.work.WorkService.SPEED = (port, model) -> {
            for (meridian.engine.proven.Proven.Ranked r : meridian.engine.proven.Proven.best(MindApi.mind(app), String.valueOf(port), 200))   /* fastest first */
                if (meridian.engine.router.Choice.key(r.card.model).equals(meridian.engine.router.Choice.key(model))) return r.card.tgTps;
            return 0;
        };
        /* Turbo's cores: what was measured on this phone for the model, before what is published for its chip */
        com.meridian.core.work.PhoneCores.measured = model -> meridian.engine.proven.Proven.fastest(MindApi.mind(app), model, android.os.Build.MODEL);
        /* heavy Termux, model-download and search-index jobs in core/work ask the same Governor */
        com.meridian.core.work.WorkService.JOB_GATE = new com.meridian.core.work.WorkService.JobGate() {
            @Override public long acquire(Context c, String job, String kind, long ramMb, int bigCores, boolean net, boolean mobileDataOk, boolean pausable, long maxMs, String[] whyOut) {
                meridian.hardware.memoryguard.Governor.Rank rank =
                    "build".equals(kind) || "test".equals(kind) ? meridian.hardware.memoryguard.Governor.Rank.BUILD
                    : "download".equals(kind) ? meridian.hardware.memoryguard.Governor.Rank.DOWNLOAD
                    : "index".equals(kind) ? meridian.hardware.memoryguard.Governor.Rank.INDEX
                    : meridian.hardware.memoryguard.Governor.Rank.UPKEEP;
                meridian.hardware.memoryguard.Governor.Need need = meridian.hardware.memoryguard.Governor.Need.of(ramMb, bigCores);
                if (net) need.net(mobileDataOk);
                if ("test".equals(kind)) need.alone();
                return com.meridian.core.mem.CoreGovernor.acquire(c, job, rank, need, pausable, maxMs, whyOut);
            }
            @Override public void release(Context c, long leaseId) {
                com.meridian.core.mem.CoreGovernor.release(c, leaseId);
            }
        };
        /* a pause the Governor decides (memory, heat, a job that ranks higher) is a real one: a model's port that is idle is
           stopped (it starts again when it is asked), a job in Termux stands still with everything it started and goes on
           where it was; Core's own jobs wait by themselves (CoreGovernor.goOn) */
        com.meridian.core.mem.CoreGovernor.setPauseHandler(new com.meridian.core.mem.CoreGovernor.PauseHandler() {
            @Override public boolean pause(Context c, meridian.hardware.memoryguard.Governor.Lease lease) {
                if (lease == null || lease.job == null) return false;
                if (!lease.job.startsWith("port ")) return com.meridian.core.work.WorkService.holdJob(lease.job, true);
                try { return com.meridian.core.work.CorePorts.stopIfIdle(c, Integer.parseInt(lease.job.substring(5).trim())); }
                catch (NumberFormatException e) { return false; }
            }
            @Override public void resume(Context c, meridian.hardware.memoryguard.Governor.Lease lease) {
                if (!lease.job.startsWith("port ")) com.meridian.core.work.WorkService.holdJob(lease.job, false);
            }
        });
        /* what must always run is brought back when it dies (care/supervisor, OTP rules) */
        com.meridian.core.supervisor.CoreSupervisor.start(app);
        step("StandIn", () -> StandIn.start(app));   /* Core and its stand-in watch each other */
        step("MorningNotice", () -> MorningNotice.start(app));   /* what happened in the night, at the day's first look */
        step("OnlyMeridian", () -> OnlyMeridian.start(app));   /* while Meridian is used, only Meridian and the basics run */
        /* every change on the Board is a line in the Journal: what it was, what it is, in which build */
        com.meridian.core.pulse.CoreBoard.onChanges((c, changes) -> {
            for (meridian.checks.pulse.Board.Change x : changes)
                com.meridian.core.ledger.CoreJournal.write(c, meridian.core.ledger.Journal.CHANGE, x.id,
                    x.from == null ? null : x.from.word(), x.to == null ? "gone" : x.to.word(), x.words, null);
        });
        Refresh.after(MeridianSetup::check);
        /* Aurora's models: fetched, brought back from Termux's copy or copied there, each time Core starts */
        step("MeridianSetup.aurora", () -> new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> MeridianSetup.aurora(app), 15000));
        step("RefreshReceiver.onBoot", () -> RefreshReceiver.onBoot((c, why) -> AuralisKeep.resume(c, false, why)));

        /* cap.now (MeridianCap in every app): whether Core's helper runs, and whether as root (HelperMode, chosen once when
           Core starts). Written now and on every helper state change; this is Elevation's one state listener. */
        step("cap.now", () -> {
            com.meridian.core.elevation.Elevation.get(app).setListener((state, detail) -> {
                background("meridian-cap", () -> publishCap(app));
                if (state == com.meridian.core.elevation.Elevation.STATE_RUNNING) background("meridian-tune-again", () -> tuneAgain(app));
            });
            com.meridian.core.work.TermuxDone.changed = () -> background("meridian-cap", () -> publishCap(app));
            background("meridian-cap", () -> publishCap(app));
        });
    }

    /** A restart takes away what Android keeps only in memory (the thermal override, the fixed mode, the heat guard); the page would go on
     *  saying "Performance". Core puts the owner's own choice back as soon as its helper runs, and writes that down */
    static void tuneAgain(Context app) {
        com.meridian.core.elevation.ElevationResult r = com.meridian.core.elevation.Elevation.get(app).runOp("com.meridian.core", "tune.again", new String[0]);
        String out = r == null || r.stdout == null ? "" : r.stdout.trim(); int at = out.lastIndexOf("AGAIN=");
        if (at < 0 || out.length() == at + 6) return;
        com.meridian.core.ledger.CoreJournal.write(app, meridian.core.ledger.Journal.CHANGE, "phone tuning", null, "put back", "The phone had restarted, so Core applied your choice again: " + out.substring(at + 6).trim(), null);
    }

    /* "wake" is left out on purpose: with it the apps stop opening each other and leave that to Core (meridian-bus.js
       coreWakes), a separate change */
    static void publishCap(Context app) {
        com.meridian.core.elevation.Elevation e = com.meridian.core.elevation.Elevation.get(app);
        boolean shell = e.liveState() == com.meridian.core.elevation.Elevation.STATE_RUNNING;
        boolean root = shell && meridian.phone.elevation.HelperMode.ROOT.equals(e.mode());
        try {
            JSONObject cap = new JSONObject().put("level", root ? "root" : shell ? "shell" : "none").put("shell", shell).put("root", root).put("wake", shell);   /* with the helper Core opens an app for its work itself (AppWake) */
            Boolean tx = com.meridian.core.work.TermuxDone.answers(app); if (tx != null) cap.put("termux", tx.booleanValue());
            android.os.Bundle b = FamilyDataProvider.publish(app, "cap.now", cap.toString());
            if (b != null && b.containsKey("err")) android.util.Log.w("MeridianCore", "cap.now was refused: " + b.getString("err"));
        } catch (org.json.JSONException bad) {
            android.util.Log.w("MeridianCore", "cap.now could not be built", bad);   /* Log.w keeps the failure: https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */
        }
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
                List<Map<String, Object>> r = AndroidDb.get(app, Split.LEDGER).rows("SELECT COUNT(*) AS n FROM trust");
                records = r.isEmpty() ? 0 : ((Number) r.get(0).get("n")).longValue();
                return new JSONObject().put("records", records).put("head", LedgerApi.get(app).head()).put("ok", LedgerApi.get(app).ok()).toString();
            } catch (Exception e) { return "{}"; }
        });
        MirrorApi.text("care", () -> Caretaker.last(app));
        MirrorApi.text("pack", Pack::text);
        MirrorApi.queue();
    }

    /** true once Core's screen has drawn (CoreActivity) */
    public static volatile boolean shown;
    static volatile long tick;

    /**
     * Main-thread watchdog for as long as Core runs (the ANR-WatchDog pattern): every 5 s it posts a tick to the main
     * thread; when the tick has not run for 15 s, the main thread is stuck, and every thread's stack (the main thread
     * first) and the joining errors are written to Download as meridian-core-stuck-<time>.txt, once per hang. Android
     * 10+ lets an app add a file to Download without a permission (MediaStore).
     */
    static void watchdog(final Context app) {
        final android.os.Handler main = new android.os.Handler(android.os.Looper.getMainLooper());
        Thread t = new Thread(() -> {
            boolean written = false;
            while (true) {
                final long sent = android.os.SystemClock.uptimeMillis();
                main.post(() -> tick = sent);
                try { Thread.sleep(15_000); } catch (InterruptedException e) { return; }
                if (tick >= sent) { written = false; continue; }
                if (written) continue;
                written = true;
                dump(app, "Meridian Core's main thread has not answered for 15 s" + (shown ? "" : " (its screen has not drawn yet)") + ".");
            }
        }, "meridian-watchdog");
        t.setDaemon(true); t.start();
    }

    static void dump(Context app, String head) {
        StringBuilder b = new StringBuilder(head + "\n\njoining errors: " + WIRE_ERRORS + "\n\n");
        Thread main = android.os.Looper.getMainLooper().getThread();
        b.append("== main (").append(main.getState()).append(")\n");
        for (StackTraceElement e : main.getStackTrace()) b.append("  at ").append(e).append('\n');
        for (Map.Entry<Thread, StackTraceElement[]> e : Thread.getAllStackTraces().entrySet()) {
            if (e.getKey() == main) continue;
            b.append("\n== ").append(e.getKey().getName()).append(" (").append(e.getKey().getState()).append(")\n");
            StackTraceElement[] st = e.getValue();
            for (int i = 0; i < Math.min(st.length, 25); i++) b.append("  at ").append(st[i]).append('\n');
        }
        android.util.Log.e("MeridianCore", b.toString());
        com.meridian.port.Download.text(app, "meridian-core-stuck-" + System.currentTimeMillis() + ".txt", b.toString());
    }

    /** one part joined; a failure is kept and logged, and the others are still joined */
    /** how many parts step() joined or tried (CoreStartProbe) */
    public static final java.util.concurrent.atomic.AtomicInteger STEPS = new java.util.concurrent.atomic.AtomicInteger();
    static void step(String what, Runnable r) {
        STEPS.incrementAndGet();
        try { r.run(); }
        catch (Throwable t) { WIRE_ERRORS.add(what + ": " + t); android.util.Log.e("MeridianCore", "joining " + what, t); }
    }

    static IntFunction<List<Map<String, Object>>> locked(IntFunction<List<Map<String, Object>>> f) {
        return f;   /* the readers serve the mirror: no lock, nothing waits for it (kernel/db Pool) */
    }

    static void background(String name, Runnable r) {
        Thread t = new Thread(() -> { try { r.run(); } catch (Throwable e) { android.util.Log.w("MeridianCore", name, e); } }, name);
        t.setDaemon(true); t.start();
    }

    /** what an outside agent's allowed call needs of Setup and Self-Test (peer/online stands below them) */
    private static final com.meridian.core.online.OnlineApi.Work AGENT = new com.meridian.core.online.OnlineApi.Work() {
        @Override public org.json.JSONObject termux(Context c, String script, long ms, boolean heavy) throws Exception { return com.meridian.core.setup.MeridianSetup.agentJob(c, script, ms, heavy); }
        @Override public org.json.JSONObject selfTest(Context c, String what, String size) throws Exception {
            boolean did = true;
            if ("start".equals(what)) did = com.meridian.core.setup.SelfTestRun.start(c, meridian.update.setup.SelfTest.Size.of(size), "");
            else if ("stop".equals(what)) com.meridian.core.setup.SelfTestRun.stop(c);
            return com.meridian.core.setup.SelfTestRun.state(c).put("ok", did);
        }
    };
}
