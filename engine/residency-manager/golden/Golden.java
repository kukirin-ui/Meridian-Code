package com.meridian.core.work;

import java.util.HashMap;
import java.util.Map;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs the OLD Residency (unchanged) on random owner choices and server states; ResidencyTest.sameAsOld checks the new code. */
public final class Golden {
    static final int[] PORTS = { 8080, 8081, 8082, 8083, 8089, 8087, 9999, 1 };
    static final String[] KEEPS = { "always", "demand", "manual", "bogus", "", "ALWAYS" };
    static final Object[] IDLES = { 0, 3, 10, 30, 720, 721, -1, 30.9, "15", "abc", "1e1", true, JSONObject.NULL, 0.5, 719.99 };
    static final String[] NAMES = { "aurora", "chat", "classify", "fix", "format", "helper", "judge", "read", "write", "nojob", "8080", "8081", "8082", "8083", "8089", "8099", "808", "080800", "rm -rf", null };
    static final ModelGate.Health[] H = ModelGate.Health.values();

    public static void main(String[] a) throws Exception {
        Random r = new Random(20261208); JSONArray cases = new JSONArray();
        for (int k = 0; k < 2500; k++) {
            String eng = engine(r);
            final Map<Integer, ModelGate.Health> hs = new HashMap<>(); JSONObject hj = new JSONObject();
            for (int p : new int[] { 8080, 8081, 8082, 8083, 8089 }) if (r.nextInt(4) != 0) { ModelGate.Health h = H[r.nextInt(H.length)]; hs.put(p, h); hj.put(String.valueOf(p), h.name()); }
            boolean noProbe = r.nextInt(12) == 0;
            ModelGate.Probe probe = noProbe ? null : port -> { ModelGate.Health h = hs.get(port); return h == null ? ModelGate.Health.DOWN : h; };
            JSONObject c = new JSONObject().put("engine", eng == null ? JSONObject.NULL : eng).put("health", noProbe ? JSONObject.NULL : hj);
            JSONArray keep = new JSONArray(), idle = new JSONArray(), wake = new JSONArray();
            for (int p : PORTS) { keep.put(Residency.keep(p, eng)); idle.put(Residency.idle(p, eng)); wake.put(Residency.wakeable(p, eng)); }
            JSONArray target = new JSONArray(), portOf = new JSONArray();
            for (String n : NAMES) { target.put(Residency.target(n, probe, eng)); portOf.put(Residency.portOf(n, eng)); }
            int sp = PORTS[r.nextInt(5)];
            c.put("keep", keep).put("idle", idle).put("wakeable", wake).put("target", target).put("portOf", portOf).put("scriptPort", sp).put("script", Residency.wakeScript(sp, eng));
            cases.put(c);
        }
        System.out.println(new JSONObject().put("cases", cases).toString());
    }

    static String engine(Random r) {
        switch (r.nextInt(10)) {
            case 0: return null;
            case 1: return "";
            case 2: return "not json";
            case 3: return "[1]";
            case 4: return "{\"framework\":[1,2]}";
            default:
                JSONObject f = new JSONObject();
                for (int p : PORTS) if (r.nextInt(3) == 0) {
                    if (r.nextInt(8) == 0) { f.put(String.valueOf(p), "demand"); continue; }
                    JSONObject o = new JSONObject();
                    if (r.nextInt(4) != 0) o.put("keep", r.nextInt(10) == 0 ? (Object) 1 : KEEPS[r.nextInt(KEEPS.length)]);
                    if (r.nextBoolean()) o.put("idle", IDLES[r.nextInt(IDLES.length)]);
                    f.put(String.valueOf(p), o);
                }
                JSONObject m = new JSONObject().put("framework", f);
                if (r.nextInt(4) == 0) m.put("url", "http://127.0.0.1:8080/v1");
                return r.nextInt(6) == 0 ? new JSONObject().put("data", m).toString() : m.toString();
        }
    }
}
