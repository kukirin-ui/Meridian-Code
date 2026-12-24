package com.meridian.core.work;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The model ports for the Board, as Core routes them (CorePorts.state: each port's own /health and /slots, asked with
 * short timeouts): a port kept always that does not answer is being brought back (the Supervisor's verdict); one
 * started on demand that sleeps is not a problem.
 * It asks the ports only; it starts and stops nothing.
 */
public final class PortsProbe implements Probe {
    private final Context c;
    public PortsProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "core/work"; }
    @Override public long maxAgeMs() { return 15_000L; }

    /* IS / IS NOT (fixer/isisnot, Kepner-Tregoe) over each port's measured runs (the Mind's build cards): the settings
       every failed run shared and no working run had. Read at most every 5 minutes; nothing when there is nothing to compare. */
    private final java.util.Map<Integer, String> why = new java.util.concurrent.ConcurrentHashMap<>();
    private volatile long whyAt;

    String whyFailed(int port) {
        long now = System.currentTimeMillis();
        if (now - whyAt > 300_000L) {
            whyAt = now; why.clear();
            try {
                java.util.Map<String, meridian.fixer.isisnot.ProblemAnalysis> byPort = new java.util.HashMap<>();
                java.util.Map<String, int[]> counts = new java.util.HashMap<>();
                for (java.util.Map<String, Object> r : com.meridian.core.mind.MindApi.mind(c).cards("build-")) {
                    meridian.library.mind.BuildCard b = meridian.library.mind.BuildCard.of(String.valueOf(r.get("body")));
                    if (b == null || b.port == null) continue;
                    java.util.Map<String, String> v = new java.util.LinkedHashMap<>();
                    v.put("model", b.model); v.put("build", b.build); v.put("CTX", b.ctx); v.put("THREADS", b.threads); v.put("CORES", b.cores); v.put("NGL", b.ngl); v.put("ARGS", b.args); v.put("method", b.method);
                    v.values().removeIf(x -> x == null || x.isEmpty());
                    meridian.fixer.isisnot.ProblemAnalysis a = byPort.computeIfAbsent(b.port, k -> new meridian.fixer.isisnot.ProblemAnalysis());
                    int[] n = counts.computeIfAbsent(b.port, k -> new int[2]);
                    if (b.ok) { a.passed(new meridian.fixer.isisnot.ProblemAnalysis.Case(v)); n[0]++; } else { a.failed(new meridian.fixer.isisnot.ProblemAnalysis.Case(v)); n[1]++; }
                }
                for (java.util.Map.Entry<String, meridian.fixer.isisnot.ProblemAnalysis> e : byPort.entrySet()) {
                    int[] n = counts.get(e.getKey());
                    if (n[0] == 0 || n[1] == 0) continue;
                    java.util.List<String> d = new java.util.ArrayList<>();
                    for (meridian.fixer.isisnot.ProblemAnalysis.Distinction x : e.getValue().distinctions()) d.add(x.toString());
                    if (!d.isEmpty() && e.getKey().matches("\\d{1,5}")) why.put(Integer.parseInt(e.getKey()), "the " + n[1] + " measured runs that failed all had " + String.join(", ", d) + "; none of the " + n[0] + " that worked did");
                }
            } catch (Throwable t) { android.util.Log.w("core.ports", "the measured runs were not compared", t); }
        }
        return why.get(port);
    }

    @Override public List<Fact.Draft> look() throws Exception {
        List<Fact.Draft> out = new ArrayList<>();
        JSONArray ports = new JSONObject(CorePorts.state(c)).optJSONArray("ports");
        if (ports == null || ports.length() == 0) { out.add(Fact.missing("ports", "Core carries no model ports in this build.")); return out; }
        int up = 0;
        for (int i = 0; i < ports.length(); i++) {
            JSONObject p = ports.getJSONObject(i);
            int port = p.optInt("port");
            String name = p.optString("name", ""), model = p.optString("model", ""), keep = p.optString("keep", ""), health = p.optString("health", "DOWN");
            String what = "Port " + port + (name.isEmpty() ? "" : " (" + name + ")") + (model.isEmpty() ? "" : ", " + model);
            String why = whyFailed(port);
            String part = "port-" + port, ev = "health " + health + ", keep " + keep + (p.optBoolean("paused") ? ", paused" : "") + (why == null ? "" : "; " + why);
            switch (health) {
                case "UP": up++; out.add(Fact.ok(part, what + " answers.").evidence(ev)); break;
                case "BUSY": up++; out.add(Fact.ok(part, what + " answers and is busy with a job.").evidence(ev)); break;
                case "LOADING": out.add(Fact.draft(part, Fact.State.WORKING, what + " is loading its model.").evidence(ev)); break;
                default:
                    /* the verdict on a port kept always is the Supervisor's (care/supervisor: FAILED once it gives up), not said twice here */
                    if ("always".equals(keep)) out.add(Fact.draft(part, Fact.State.WORKING, what + " should always run and does not answer now; the Supervisor brings it back and says so on the Board if it gives up.").evidence(ev));
                    else if ("manual".equals(keep)) out.add(Fact.draft(part, Fact.State.OFF, what + " is off; you start it on Core's page.").evidence(ev));
                    else out.add(Fact.draft(part, Fact.State.OFF, what + " sleeps; it starts when a job needs it.").evidence(ev));
            }
        }
        out.add(Fact.ok("ports", up + " of " + ports.length() + " model ports answer now."));
        return out;
    }
}
