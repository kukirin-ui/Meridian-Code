package com.meridian.core.mirror;

import android.content.Context;
import android.os.SharedMemory;
import android.system.OsConstants;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.mind.MindApi;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.IntFunction;
import java.util.function.Supplier;

import meridian.bus.ports.MirrorLayout;
import meridian.kernel.json.Json;
import meridian.library.mirror.Budget;

/**
 * Core's hall of mirrors: one shared memory region (MirrorLayout) every family app maps read-only (MindService hands it
 * out). Each section comes from the store that owns it, registered by Core's composition root: rows (a JSON array filled to
 * the section's budget) or text (a JSON value as it is). A change of knowledge (MindApi.changed) rebuilds it at most every
 * 300 ms; then tlm.mind says the new version. The old Core Mirror and Mind.refreshMirror.
 *
 * Core keeps its one read-write mapping; the region's own protection is set to read-only, so every copy handed to an app can
 * only be mapped for reading (only Core writes: the kernel enforces it).
 */
public final class MirrorApi {
    private MirrorApi() { }

    private static final Map<String, Supplier<String>> SECTIONS = new LinkedHashMap<>();
    private static final List<Runnable> AFTER = new java.util.concurrent.CopyOnWriteArrayList<>();
    private static SharedMemory mem;
    private static MirrorLayout.Writer writer;
    private static ByteBuffer ro;
    private static volatile boolean ok = true;
    private static boolean queued;
    private static Context app;
    private static final ScheduledExecutorService LATER = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "meridian-mirror"); t.setDaemon(true); return t; });

    /** a section of rows from its store, filled to budget bytes; the store reads at most Budget.rows(budget) */
    public static synchronized void rows(String section, int budget, IntFunction<List<Map<String, Object>>> rows) {
        SECTIONS.put(check(section), () -> Budget.fill(rows.apply(Budget.rows(budget)), budget));
    }
    /** a section that is one JSON value as it is (the ledger's head, the caretaker's plan, the knowledge pack) */
    public static synchronized void text(String section, Supplier<String> json) { SECTIONS.put(check(section), json); }
    /** after each new version (the ledger announces tlm.trust) */
    public static void after(Runnable r) { AFTER.add(r); }
    private static String check(String s) { for (String n : MirrorLayout.SECTIONS) if (n.equals(s)) return s; throw new IllegalArgumentException("not a mirror section: " + s); }

    public static synchronized void install(Context c) {
        app = c.getApplicationContext() != null ? c.getApplicationContext() : c;   /* null inside Application.attachBaseContext: then c is the Application */
        MindApi.onChange(MirrorApi::queue);
    }

    /** the region (made once), mapped read-write here and protected read-only for everyone else */
    static synchronized SharedMemory region() throws Exception {
        if (mem != null) return mem;
        SharedMemory m = SharedMemory.create("meridian-mind", MirrorLayout.SIZE);
        MirrorLayout.Writer w = new MirrorLayout.Writer(m.mapReadWrite());
        if (!m.setProtect(OsConstants.PROT_READ)) throw new IllegalStateException("could not make the mirror read-only");
        mem = m; writer = w; ro = m.mapReadOnly().order(ByteOrder.LITTLE_ENDIAN);
        return mem;
    }

    /** rebuild at most every 300 ms: many writes in a burst become one new version */
    public static void queue() {
        synchronized (MirrorApi.class) { if (queued || app == null) return; queued = true; }
        LATER.schedule(() -> {
            synchronized (MirrorApi.class) { queued = false; }
            try { refresh(); } catch (Throwable ignored) { }
        }, 300, TimeUnit.MILLISECONDS);
    }

    /** a new version from every registered section; a section that fails keeps its last text */
    public static void refresh() throws Exception {
        if (app == null) return;
        region();
        Map<String, Supplier<String>> secs;
        synchronized (MirrorApi.class) { secs = new LinkedHashMap<>(SECTIONS); }
        Map<String, String> next = new HashMap<>();
        for (Map.Entry<String, Supplier<String>> e : secs.entrySet()) {
            if ("pack".equals(e.getKey()) && writer.has("pack")) continue;   /* the pack changes only with a new Core */
            try { String s = e.getValue().get(); if (s != null) next.put(e.getKey(), s); } catch (Throwable ignored) { }
        }
        int v;
        try { v = writer.write(next); ok = true; } catch (RuntimeException t) { ok = false; throw t; }
        Map<String, Object> tlm = new LinkedHashMap<>();
        tlm.put("version", (double) v); tlm.put("at", (double) System.currentTimeMillis()); tlm.put("bytes", (double) writer.bytes());
        tlm.put("sections", java.util.Arrays.asList(MirrorLayout.SECTIONS));
        FamilyDataProvider.publish(app, "tlm.mind", Json.json(tlm));
        for (Runnable r : AFTER) try { r.run(); } catch (Throwable ignored) { }
    }

    /** the last write went in (Survival Mode's mirror check) */
    public static boolean ok() { return ok; }
    public static synchronized int version() { return writer == null ? 0 : writer.version(); }
    /** Core's own read of one section (Core's page is in this process) */
    public static synchronized String section(String name) { return writer == null ? "" : writer.section(name); }

    /** the region for MindService, built the first time it is asked for */
    static SharedMemory forApp() throws Exception {
        SharedMemory m = region();
        if (version() == 0) refresh();
        return m;
    }

    /** the mirror's table for Core's own page, read through the same reader the apps use; built the first time it is asked */
    public static String index() {
        try { if (version() == 0) refresh(); } catch (Throwable ignored) { }
        synchronized (MirrorApi.class) { return ro == null ? "" : MirrorLayout.index(ro); }
    }
}
