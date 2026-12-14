package com.meridian.core.work;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import meridian.bus.ports.Ports;
import meridian.engine.residency.Residency;
import meridian.engine.router.Breaker;
import meridian.engine.router.Router;
import meridian.engine.router.Table;

/**
 * The model servers and jobs Core routes by, read once from the files the app carries: assets/topology/ports/PORT/
 * {port.json, preset.env} (the repository's ports/PORT/conf) and assets/topology/jobs.json (engine/router/conf/jobs.json).
 * The same files every other copy is made from (tools/gen/genports.py), so Core and the apps never disagree.
 */
public final class Topology {
    private Topology() { }

    private static volatile Router router;
    private static volatile Residency residency;
    public static final Breaker BREAKER = new Breaker();

    public static Router router(Context c) { load(c); return router; }
    public static Residency residency(Context c) { load(c); return residency; }

    private static synchronized void load(Context c) {
        if (router != null) return;
        try {
            Map<Integer, String> ports = new TreeMap<>(), roles = new TreeMap<>();
            String[] dirs = c.getAssets().list("topology/ports");
            if (dirs != null) for (String d : dirs) {
                if (!d.matches("\\d+")) continue;
                int p = Integer.parseInt(d);
                String pj = text(c, "topology/ports/" + d + "/port.json"), pr = text(c, "topology/ports/" + d + "/preset.env");
                if (pj == null) continue;
                ports.put(p, pj);
                if (pr != null) for (String l : pr.split("\n")) if (l.startsWith("ROLE='") && l.endsWith("'")) roles.put(p, l.substring(6, l.length() - 1));
            }
            Set<String> apps = new LinkedHashSet<>(); for (String[] a : Ports.APPS) apps.add(a[0]);
            Table t = Table.assemble(ports, roles, text(c, "topology/jobs.json"), apps);
            residency = new Residency(t);
            router = new Router(t);
        } catch (Exception e) { throw new IllegalStateException("Core's topology could not be read: " + e.getMessage(), e); }
    }

    static String text(Context c, String path) {
        try (InputStream in = c.getAssets().open(path)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            return new String(o.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }
}
