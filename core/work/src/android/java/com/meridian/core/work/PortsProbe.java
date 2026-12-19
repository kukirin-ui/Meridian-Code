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
 * short timeouts): a port kept always that does not answer is a problem; one started on demand that sleeps is not.
 * It asks the ports only; it starts and stops nothing.
 */
public final class PortsProbe implements Probe {
    private final Context c;
    public PortsProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "core/work"; }
    @Override public long maxAgeMs() { return 15_000L; }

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
            String part = "port-" + port, ev = "health " + health + ", keep " + keep + (p.optBoolean("paused") ? ", paused" : "");
            switch (health) {
                case "UP": up++; out.add(Fact.ok(part, what + " answers.").evidence(ev)); break;
                case "BUSY": up++; out.add(Fact.ok(part, what + " answers and is busy with a job.").evidence(ev)); break;
                case "LOADING": out.add(Fact.draft(part, Fact.State.WORKING, what + " is loading its model.").evidence(ev)); break;
                default:
                    if ("always".equals(keep)) out.add(Fact.failed(part, what + " should always run and does not answer. The Supervisor restarts it; the Flight recorder says why it stopped.").evidence(ev));
                    else if ("manual".equals(keep)) out.add(Fact.draft(part, Fact.State.OFF, what + " is off; you start it on Core's page.").evidence(ev));
                    else out.add(Fact.draft(part, Fact.State.OFF, what + " sleeps; it starts when a job needs it.").evidence(ev));
            }
        }
        out.add(Fact.ok("ports", up + " of " + ports.length() + " model ports answer now."));
        return out;
    }
}
