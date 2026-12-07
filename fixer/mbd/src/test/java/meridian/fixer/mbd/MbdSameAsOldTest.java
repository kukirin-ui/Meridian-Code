package meridian.fixer.mbd;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;
import meridian.fixer.hittingsets.HittingSets;
import meridian.fixer.systemmodel.SystemModel;
import meridian.kernel.json.Json;

/**
 * Differential test: Parallel's meridian-mbd.js, run in node, went through 160 random sessions over the real system
 * description (observations of every kind, external kills, illegal instructions, launcher scripts, weak text evidence,
 * Android network measurements, a dependency tree read on the phone, then the checks it asked for, passed or failed at
 * random): 663 states. At each state these stations must give exactly the same diagnoses and probabilities, ranked checks,
 * next check and why, repair, explanation, conflicts, marginals, components and checks; and the same hitting sets for 300
 * random conflict collections (golden-mbd.json).
 */
public class MbdSameAsOldTest {
    @SuppressWarnings("unchecked")
    @Test public void sameAnswers() throws Exception {
        Map<String, Object> g = (Map<String, Object>) Json.parse(new String(MbdSameAsOldTest.class.getResourceAsStream("/golden-mbd.json").readAllBytes(), StandardCharsets.UTF_8));
        int si = 0, states = 0;
        for (Object o : (List<Object>) g.get("sessions")) {
            Map<String, Object> rec = (Map<String, Object>) o, cfgJ = (Map<String, Object>) rec.get("cfg");
            Session.Config cfg = new Session.Config();
            if (cfgJ.get("tree") != null) cfg.tree = (Map<String, Object>) cfgJ.get("tree");
            if (cfgJ.get("maxCard") != null) cfg.maxCard = ((Double) cfgJ.get("maxCard")).intValue();
            if (cfgJ.get("nodeBudget") != null) cfg.nodeBudget = ((Double) cfgJ.get("nodeBudget")).intValue();
            if (cfgJ.get("locationWeight") != null) cfg.locationWeight = (Double) cfgJ.get("locationWeight");
            if (cfgJ.get("repairThreshold") != null) cfg.repairThreshold = (Double) cfgJ.get("repairThreshold");
            Session s = new Session(cfg);
            List<Object> steps = (List<Object>) rec.get("steps"), st = (List<Object>) rec.get("states");
            for (int k = 0; k < steps.size(); k++) {
                Map<String, Object> step = (Map<String, Object>) steps.get(k);
                String at = "session " + si + " step " + k;
                if (step.containsKey("observe")) s.observe(step.get("observe"));
                else if (step.containsKey("net")) { List<Object> obs = AndroidNet.observations(step.get("net")); same(at + " net", step.get("obs"), obs); s.observe(obs); }
                else s.recordProbe((String) step.get("probe"), (Boolean) step.get("pass"));
                same(at, st.get(k), snap(s));
                states++;
            }
            si++;
        }
        assertEquals(663, states);
        for (Object o : (List<Object>) g.get("hs")) {
            Map<String, Object> h = (Map<String, Object>) o, opt = (Map<String, Object>) h.get("opt"), r = (Map<String, Object>) h.get("r");
            List<List<String>> C = new ArrayList<>(); for (Object c : (List<Object>) h.get("C")) { List<String> l = new ArrayList<>(); for (Object x : (List<Object>) c) l.add((String) x); C.add(l); }
            HittingSets.Result got = HittingSets.find(C, ((Double) opt.get("maxCard")).intValue(), ((Double) opt.get("nodeBudget")).intValue());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("sets", got.sets); m.put("complete", got.complete); m.put("cardLimited", got.cardLimited); m.put("budgetExhausted", got.budgetExhausted); m.put("nodes", (double) got.nodes); m.put("conflicts", got.conflicts);
            if (got.empty) m.put("empty", true);
            same("hitting sets " + h.get("C"), r, m);
        }
        Session s = new Session(null);
        for (Object o : (List<Object>) g.get("canon")) { List<Object> p = (List<Object>) o; assertEquals((String) p.get(1), s.canonical((String) p.get(0))); }
        Map<String, Object> maps = (Map<String, Object>) ((Map<String, Object>) SystemModel.builtIn().get("sd")).get("maps");
        for (Object o : (List<Object>) g.get("lib")) { List<Object> p = (List<Object>) o; Object v = SystemModel.libLookup(maps.get("libpkg"), p.get(0)); assertEquals(p.get(1), v instanceof String ? "pkg." + v : null); }
    }

    static Map<String, Object> snap(Session s) {
        Map<String, Object> m = new LinkedHashMap<>();
        Map<String, Object> np = s.nextProbe();
        List<Object> ds = new ArrayList<>(); for (Session.Diagnosis d : s.diagnoses()) { Map<String, Object> x = new LinkedHashMap<>(); x.put("abnormal", d.abnormal); x.put("p", d.p); ds.add(x); }
        m.put("ds", ds);
        List<Object> rank = new ArrayList<>(); for (Session.Scored sc : s.scoreProbes()) { Map<String, Object> x = new LinkedHashMap<>(); x.put("id", sc.probe.get("id")); x.put("expected", sc.expected); x.put("gain", sc.gain); x.put("pFail", sc.pFail); rank.add(x); }
        m.put("rank", rank); m.put("next", np); m.put("repair", s.repair()); m.put("explain", s.explain()); m.put("conflicts", s.conflicts()); m.put("marginals", s.marginals()); m.put("comps", s.components());
        List<Object> ps = new ArrayList<>(); for (Map<String, Object> p : s.probes()) { List<Object> x = new ArrayList<>(); x.add(p.get("id")); x.add(p.get("tests")); x.add(p.get("cost")); x.add(SystemModel.truthy(p.get("exact"))); x.add(p.get("title")); x.add(p.get("command")); ps.add(x); }
        m.put("probes", ps);
        Map<String, Object> status = new LinkedHashMap<>(); status.put("complete", s.complete()); status.put("nodes", (double) s.nodes()); status.put("contradictions", s.contradictions());
        m.put("status", status);
        return m;
    }

    /** the same value: maps by the golden's keys (a key the old code left out is null here), lists in order, numbers exactly */
    @SuppressWarnings("unchecked")
    static void same(String at, Object want, Object got) {
        if (want instanceof Map) {
            if (!(got instanceof Map)) fail(at + ": want an object, got " + got);
            Map<String, Object> w = (Map<String, Object>) want, gm = (Map<String, Object>) got;
            for (String k : w.keySet()) same(at + "." + k, w.get(k), gm.get(k));
            for (String k : gm.keySet()) if (!w.containsKey(k) && gm.get(k) != null) fail(at + "." + k + ": not in the old answer, got " + gm.get(k));
        } else if (want instanceof List) {
            if (!(got instanceof List)) fail(at + ": want a list " + want + ", got " + got);
            List<Object> w = (List<Object>) want, gl = (List<Object>) got;
            if (w.size() != gl.size()) fail(at + ": want " + w.size() + " items " + w + ", got " + gl.size() + " " + gl);
            for (int i = 0; i < w.size(); i++) same(at + "[" + i + "]", w.get(i), gl.get(i));
        } else if (want instanceof Double) {
            if (!(got instanceof Number)) fail(at + ": want " + want + ", got " + got);
            if (((Double) want).doubleValue() != ((Number) got).doubleValue()) fail(at + ": want " + want + ", got " + got);
        } else assertEquals(at, want, got);
    }
}
