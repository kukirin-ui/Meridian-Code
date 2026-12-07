package com.meridian.core.mind;

import java.io.PrintStream;
import java.util.*;

/**
 * Runs the old Reasoner (Clean-Meridian's Reasoner.java and Kernel.java, compiled as they are) over random cases and prints
 * the cases and its answers as JSON, so the new station is held to the same.
 *   javac -d /tmp/old <old>/mind/Kernel.java <old>/mind/Reasoner.java golden/Golden.java && java -cp /tmp/old com.meridian.core.mind.Golden > out.json
 */
public class Golden {
    static String q(String s) { if (s == null) return "null"; StringBuilder b = new StringBuilder("\""); for (char c : s.toCharArray()) { if (c == '"' || c == '\\') b.append('\\'); b.append(c); } return b.append('"').toString(); }
    static String list(Collection<String> xs) { StringJoiner j = new StringJoiner(",", "[", "]"); for (String x : xs) j.add(q(x)); return j.toString(); }

    public static void main(String[] a) {
        Random g = new Random(20261207);
        String[] comps = { "module", "pip", "python", "clang", "libc", "path", "perm", "net", "disk", "gpu", "ram", "cfg" };
        PrintStream o = System.out; o.print("{\"cases\":[");
        for (int n = 0; n < 2000; n++) {
            Reasoner.Case c = new Reasoner.Case(); StringBuilder in = new StringBuilder();
            c.family = "fam" + g.nextInt(4);
            int k = g.nextInt(5); List<String> confs = new ArrayList<>();
            for (int i = 0; i < k; i++) { Set<String> s = new LinkedHashSet<>(); int m = g.nextInt(4); for (int j = 0; j < m; j++) s.add(comps[g.nextInt(comps.length)]); c.conflicts.add(new HashSet<>(s)); confs.add(list(new TreeSet<>(s))); }
            List<String> pri = new ArrayList<>();
            for (String x : comps) if (g.nextInt(4) == 0) { double p = g.nextInt(10) == 0 ? (g.nextBoolean() ? 0 : 1) : g.nextDouble(); c.priors.put(x, p); pri.add(q(x) + ":" + p); }
            List<String> chk = new ArrayList<>();
            int nc = g.nextInt(5); for (int i = 0; i < nc; i++) { String id = "check" + i, comp = comps[g.nextInt(comps.length)]; double cost = g.nextInt(6) == 0 ? 0 : 1 + g.nextInt(3); c.checks.add(new Reasoner.Check(id, comp, cost)); chk.add("[" + q(id) + "," + q(comp) + "," + cost + "]"); }
            List<String> att = new ArrayList<>();
            int na = g.nextInt(4); for (int i = 0; i < na; i++) { Set<String> e = new TreeSet<>(); int m = g.nextInt(3); for (int j = 0; j < m; j++) e.add("f" + g.nextInt(4) + ":" + g.nextInt(3)); double p = g.nextInt(5) == 0 ? -0.5 : g.nextDouble() * 1.4; c.attempts.add(new Reasoner.Attempt("a" + i, e, p)); att.add("[" + q("a" + i) + "," + list(e) + "," + p + "]"); }
            List<String> ana = new ArrayList<>();
            int nn = g.nextInt(3); for (int i = 0; i < nn; i++) { double s = g.nextInt(5) == 0 ? -1 : g.nextDouble(); c.analogs.add(new Reasoner.Analog("card-" + i, "title " + i, s)); ana.add("[" + q("card-" + i) + "," + q("title " + i) + "," + s + "]"); }
            c.hops = g.nextInt(6) - 1;
            Map<String, Kernel.Arm> arms = null; List<String> armj = new ArrayList<>();
            if (g.nextBoolean()) { arms = new HashMap<>(); for (String s : Reasoner.STRATEGIES) if (g.nextBoolean()) { double al = 1 + g.nextInt(20), be = 1 + g.nextInt(20); arms.put(s, new Kernel.Arm(al, be, 1)); armj.add(q(s) + ":[" + al + "," + be + "]"); } }
            long seed = g.nextLong();
            /* a second round sometimes: what the first offered is marked as tried */
            boolean again = g.nextInt(3) == 0;
            if (again) { Reasoner.Result r0 = Reasoner.solve(c, arms == null ? null : copy(arms), new Random(seed)); c.visited.addAll(r0.visited); }
            Reasoner.Result r = Reasoner.solve(c, arms, new Random(seed));
            o.print((n > 0 ? "," : "") + "{\"family\":" + q(c.family) + ",\"conflicts\":[" + String.join(",", confs) + "],\"priors\":{" + String.join(",", pri) + "},\"checks\":[" + String.join(",", chk) +
                "],\"attempts\":[" + String.join(",", att) + "],\"analogs\":[" + String.join(",", ana) + "],\"hops\":" + c.hops + ",\"arms\":" + (arms == null ? "null" : "{" + String.join(",", armj) + "}") +
                ",\"seed\":\"" + seed + "\",\"again\":" + again + ",\"answer\":{\"status\":" + q(r.status) + ",\"next\":" + q(r.next == null ? null : r.next.id) + ",\"gain\":" + r.gain + ",\"hops\":" + r.hops +
                ",\"complete\":" + r.complete + ",\"order\":" + list(r.order) + ",\"visited\":" + list(r.visited) + ",\"top\":[");
            for (int i = 0; i < r.top.size(); i++) { Reasoner.Hypothesis h = r.top.get(i); o.print((i > 0 ? "," : "") + "{\"strategy\":" + q(h.strategy) + ",\"kind\":" + q(h.kind) + ",\"what\":" + list(h.what) + ",\"p\":" + h.p + ",\"check\":" + q(h.check) + ",\"why\":" + q(h.why) + ",\"key\":" + q(h.key) + "}"); }
            o.print("]}}");
        }
        o.println("]}");
    }
    static Map<String, Kernel.Arm> copy(Map<String, Kernel.Arm> m) { Map<String, Kernel.Arm> o = new HashMap<>(); for (Map.Entry<String, Kernel.Arm> e : m.entrySet()) o.put(e.getKey(), new Kernel.Arm(e.getValue().alpha, e.getValue().beta, 1)); return o; }
}
