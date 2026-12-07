package meridian.fixer.mbd;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.fixer.hittingsets.HittingSets;
import meridian.fixer.systemmodel.SystemModel;
import meridian.kernel.jscompat.Js;

/**
 * Model-based, consistency-based diagnosis: it does not match error text, it reasons from the system model and from
 * observations. From Parallel's meridian-mbd.js (session), the same diagnoses, checks, repairs and explanation.
 *   evidence: a failure of X conflicts with X and its ancestors; a success clears X and what it exercises; a later
 *   observation from the same source on the same component (and file) supersedes an earlier one; text (weak) evidence only
 *   leans the ranking and never confirms
 *   diagnoses: the minimal hitting sets of the conflicts (Reiter); weight = prior odds of the faulty set x locationWeight per
 *   located failure x per weak report r (0.7) if explained, 1 - r if not; normalised to probabilities
 *   next check: the one that minimises the expected entropy of the diagnoses (de Kleer and Williams 1987, GDE), a failure
 *   no suspect explains counted as noise from the priors; ties: cheaper, then more specific, then id
 *   repair: only when the top diagnosis has p >= 0.8, the component is in the model, and a check confirmed it directly
 * The engine never runs commands: checks are read-only and the user runs them and reports pass or fail.
 */
public final class Session {
    /** the settings of a session; null takes the built-in */
    public static final class Config {
        public Map<String, Object> sd, tree; public List<Object> probes, repairs, probeTemplates;
        public Double repairThreshold, locationWeight; public Integer maxCard, nodeBudget;
    }

    /** one candidate diagnosis */
    public static final class Diagnosis {
        public final List<String> abnormal; public double w, p;
        Diagnosis(List<String> abnormal, double w) { this.abnormal = abnormal; this.w = w; }
        @Override public String toString() { return abnormal + " " + p; }
    }

    /** a check as scored for the next measurement */
    public static final class Scored {
        public Map<String, Object> probe; public double expected, gain, pFail, H0; public List<Diagnosis> fail = new ArrayList<>(), pass = new ArrayList<>(); public int scope;
    }

    static final class Rec {
        int seq; Map<String, Object> src; String source, component, kind, file; boolean ok, weak, informational, superseded, externalKill, illegal, launcher;
        List<String> normal, conflict; String located;
    }
    static final class ProbeResult { Map<String, Object> probe; boolean ok; List<String> normal, conflict; }
    static final class Conflict { List<String> set, full; String from; Conflict(List<String> set, List<String> full, String from) { this.set = set; this.full = full; this.from = from; } }
    static final class State {
        List<Diagnosis> ds; List<Conflict> conflicts, soft; HittingSets.Result hs; Map<String, Boolean> normals = new LinkedHashMap<>(); Map<String, String> normalWhy = new HashMap<>();
        List<String> contradictions = new ArrayList<>(); List<Rec> live; List<ProbeResult> probeList;
    }

    final Map<String, Object> sd;
    final SystemModel model;
    final List<Object> repairs;
    final double repairThreshold, weakR, locationWeight; final int maxCard, nodeBudget;
    final Map<String, Map<String, Object>> probeById = new HashMap<>();
    final Set<String> soloTested = new HashSet<>();
    final List<SystemModel.Tpl> probeTpl = new ArrayList<>(), repairTpl = new ArrayList<>();
    int instantiatedUpTo = 0;
    final List<Rec> obs = new ArrayList<>();
    final Map<String, ProbeResult> probeResults = new HashMap<>();
    final List<String> ignored = new ArrayList<>();
    State cache;
    final Set<String> probeSources, killKinds, killCodes, userCodeKinds, sigillCodes, launcherFiles, androidSources;
    final List<String> weakPrefixes = new ArrayList<>();
    final Map<String, Object> kill, sigill, launcher;

    @SuppressWarnings("unchecked")
    public Session(Config cfg) {
        if (cfg == null) cfg = new Config();
        Map<String, Object> builtIn = SystemModel.builtIn();
        Map<String, Object> sd0 = (Map<String, Object>) SystemModel.copy(cfg.sd != null ? cfg.sd : builtIn.get("sd"));
        if (cfg.tree != null) sd0 = SystemModel.applyTree(sd0, cfg.tree);
        sd = sd0;
        List<Object> probes = (List<Object>) SystemModel.copy(cfg.probes != null ? cfg.probes : builtIn.get("probes"));
        repairs = (List<Object>) SystemModel.copy(cfg.repairs != null ? cfg.repairs : builtIn.get("repairs"));
        repairThreshold = cfg.repairThreshold == null ? 0.8 : cfg.repairThreshold;
        maxCard = cfg.maxCard == null ? 4 : cfg.maxCard;
        nodeBudget = cfg.nodeBudget == null ? 50000 : cfg.nodeBudget;
        model = new SystemModel(sd);
        for (Object p : probes) addProbe(p instanceof Map ? (Map<String, Object>) p : null);
        for (Object t : (List<Object>) SystemModel.copy(cfg.probeTemplates != null ? cfg.probeTemplates : builtIn.get("probeTemplates")))
            if (t instanceof Map && SystemModel.truthy(((Map<String, Object>) t).get("match"))) probeTpl.add(SystemModel.template((Map<String, Object>) t));
        for (Object r : repairs) if (r instanceof Map && SystemModel.truthy(((Map<String, Object>) r).get("match"))) repairTpl.add(SystemModel.template((Map<String, Object>) r));
        probeSources = strings(sd.get("probeSources"), false);
        for (Object w : list(sd.get("weakSources"))) weakPrefixes.add(Js.string(w));
        double wr = num(sd.get("weakReliability"));
        weakR = wr > 0.5 && wr < 1 ? wr : 0.7;
        kill = obj(sd.get("externalKill")); killKinds = strings(kill.get("kinds"), false); killCodes = strings(kill.get("codes"), true);
        userCodeKinds = strings(sd.get("userCodeKinds"), false);
        sigill = obj(sd.get("illegalInstruction")); sigillCodes = strings(sigill.get("codes"), true);
        launcher = obj(sd.get("launcher")); launcherFiles = strings(launcher.get("files"), false);
        androidSources = strings(sd.get("androidSources"), false);
        locationWeight = cfg.locationWeight != null ? cfg.locationWeight : sd.get("locationWeight") instanceof Double ? (Double) sd.get("locationWeight") : 1;
    }

    /* ------------------------------------------------------------------ checks */
    @SuppressWarnings("unchecked")
    void addProbe(Map<String, Object> p) {
        if (p == null || !SystemModel.truthy(p.get("id")) || !(p.get("tests") instanceof List) || probeById.containsKey(Js.string(p.get("id")))) return;
        p.put("label", "CHECK");
        p.put("cost", num(p.get("cost")) > 0 ? p.get("cost") : 1.0);
        List<String> ids = new ArrayList<>();
        for (Object t : (List<Object>) p.get("tests")) ids.add(model.ensure(Js.string(t)).id);
        List<String> tests = HittingSets.uniqSorted(ids);
        p.put("tests", new ArrayList<Object>(tests));
        probeById.put(Js.string(p.get("id")), p);
        if (tests.size() == 1) soloTested.add(tests.get(0));
    }

    /** check templates for the components the model gained since the last call */
    @SuppressWarnings("unchecked")
    void instantiateProbes() {
        while (instantiatedUpTo < model.order.size()) {
            String id = model.order.get(instantiatedUpTo++);
            SystemModel.Comp c = model.comps.get(id);
            if (soloTested.contains(id)) continue;
            for (SystemModel.Tpl tp : probeTpl) {
                Map<String, String> vars = tp.match(id); Map<String, Object> t = tp.t;
                if (vars == null || (SystemModel.truthy(t.get("skipTools")) && c.tool) || "unknown".equals(c.origin)) continue;
                if (SystemModel.truthy(t.get("when"))) {
                    Map<String, Object> w = obj(t.get("when"));
                    Map<String, Object> mp = obj(obj(sd.get("maps")).get(Js.string(w.get("map"))));
                    if (!mp.containsKey(SystemModel.fill(w.get("key"), vars))) continue;
                }
                Map<String, Object> np = new LinkedHashMap<>();
                np.put("id", SystemModel.fill(t.get("id"), vars));
                np.put("title", SystemModel.fill(SystemModel.truthy(t.get("title")) ? t.get("title") : t.get("id"), vars));
                np.put("command", SystemModel.fill(t.get("command"), vars));
                np.put("cost", t.get("cost"));
                np.put("exact", SystemModel.truthy(t.get("exact")));
                np.put("scope", t.get("scope"));
                List<Object> tests = new ArrayList<>(); for (Object x : list(t.get("tests"))) tests.add(SystemModel.fill(x, vars));
                np.put("tests", tests);
                np.put("templated", true);
                addProbe(np);
                break;
            }
        }
    }

    /* ------------------------------------------------------------------ evidence */
    boolean isWeak(String source) { for (String pre : weakPrefixes) if (!pre.isEmpty() && source.startsWith(pre)) return true; return false; }
    private static final Pattern USER_PATH = Pattern.compile("/files/usr/|^/usr/|^/system/|^/apex/|^/proc/"), DIR = Pattern.compile("^" + Js.DOT + "*/"),
        EXT = Pattern.compile("\\.([A-Za-z0-9]+)\\z");
    boolean userDataFile(String f) { return f != null && f.startsWith("/") && !USER_PATH.matcher(f).find(); }
    boolean launcherFile(String f) { return f != null && launcherFiles.contains(DIR.matcher(f).replaceFirst("")); }
    boolean projectFile(String f) {
        if (f == null || f.isEmpty()) return false;
        for (Object part : list(sd.get("runtimePaths"))) if (f.contains(Js.string(part))) return false;
        return true;
    }
    String userCodeLang(String comp, String file) {
        if (!comp.startsWith("proc.")) return null;
        Map<String, Object> maps = obj(sd.get("maps")); Matcher m;
        if (projectFile(file) && (m = EXT.matcher(file)).find()) { Object l = SystemModel.mapLookup(maps.get("extlang"), m.group(1).toLowerCase(java.util.Locale.ROOT)); if (SystemModel.truthy(real(l))) return Js.string(l); }
        String name = comp.substring(5);
        if ((m = EXT.matcher(name)).find() && name.indexOf(".") > 0) { Object l2 = SystemModel.mapLookup(maps.get("extlang"), m.group(1).toLowerCase(java.util.Locale.ROOT)); if (SystemModel.truthy(real(l2))) return Js.string(l2); }
        Object l3 = SystemModel.mapLookup(maps.get("interplang"), name);
        return SystemModel.truthy(real(l3)) ? Js.string(l3) : null;
    }

    @SuppressWarnings("unchecked")
    Rec normalise(Object o0, int seq) {
        if (!(o0 instanceof Map)) { ignored.add("an observation that is not an object"); return null; }
        Map<String, Object> o = (Map<String, Object>) o0;
        if (!(o.get("component") instanceof String) || ((String) o.get("component")).isEmpty()) { ignored.add("an observation without a component"); return null; }
        if (!(o.get("ok") instanceof Boolean)) { ignored.add("an observation on " + o.get("component") + " without ok:true/false"); return null; }
        String comp = model.ensure((String) o.get("component")).id;
        String sev = (SystemModel.truthy(o.get("severity")) ? Js.string(o.get("severity")) : "").toLowerCase(java.util.Locale.ROOT);
        String source = SystemModel.truthy(o.get("source")) ? Js.string(o.get("source")) : "?";
        boolean weak = isWeak(source);
        String k0 = SystemModel.truthy(o.get("kind")) ? Js.string(o.get("kind")) : "";
        String kind = weak ? ("probe".equals(k0) ? "log" : k0) : probeSources.contains(source) ? "probe" : k0;
        Rec rec = new Rec();
        rec.seq = seq; rec.src = o; rec.source = source; rec.component = comp; rec.kind = kind; rec.ok = (Boolean) o.get("ok");
        rec.file = SystemModel.truthy(o.get("file")) ? Js.string(o.get("file")) : ""; rec.weak = weak;
        rec.informational = !rec.ok && ("info".equals(sev) || "hint".equals(sev));
        List<String> extra = new ArrayList<>();
        Object ev = o.get("evidence");
        if (ev instanceof Map && ((Map<String, Object>) ev).get("requires") instanceof List)
            for (Object x : (List<Object>) ((Map<String, Object>) ev).get("requires")) if (x instanceof String) extra.add(model.ensure((String) x).id);
        if (rec.ok) rec.normal = model.exercisedScope(comp);
        else {
            List<String> sc = new ArrayList<>();
            String code = (o.get("code") == null ? "" : Js.string(o.get("code"))).toLowerCase(java.util.Locale.ROOT);
            if (killKinds.contains(kind) || killCodes.contains(code)) {
                rec.externalKill = true;                       /* killed from outside: only the killers explain it */
                for (Object x : list(kill.get("explainers"))) sc.addAll(model.conflictScope(Js.string(x)));
            } else if (sigillCodes.contains(code) && comp.startsWith("proc.")) {
                rec.illegal = true;                            /* built for another CPU: the build explains it */
                String pname = comp.substring(5); Map<String, Object> maps = obj(sd.get("maps"));
                Object b = real(SystemModel.mapLookup(maps.get(Js.string(sigill.get("buildMap"))), pname));
                if (SystemModel.truthy(b)) for (Object x : b instanceof List ? (List<Object>) b : Arrays.asList(b)) sc.addAll(model.conflictScope(Js.string(x)));
                if (!SystemModel.truthy(b)) {
                    Object pk = real(SystemModel.mapLookup(maps.get("cmdpkg"), pname));
                    sc.addAll(model.conflictScope("pkg." + (pk instanceof String && !((String) pk).isEmpty() ? (String) pk : pname)));
                }
                if (sc.isEmpty()) sc = new ArrayList<>(model.conflictScope(comp));
            } else {
                sc.addAll(model.conflictScope(comp, androidSources.contains(source) ? "termux" : null));
                if (userCodeKinds.contains(kind)) {
                    String lang = userCodeLang(comp, rec.file);
                    if (lang != null && !lang.isEmpty()) {
                        String cm = model.ensure("code." + lang + ".memory").id;
                        sc.addAll(model.conflictScope(cm));
                        if (projectFile(rec.file)) rec.located = cm;
                    }
                }
            }
            if (SystemModel.truthy(launcher.get("component")) && launcherFile(rec.file)) { sc.addAll(model.conflictScope(Js.string(launcher.get("component")))); rec.launcher = true; }
            if (SystemModel.truthy(sd.get("projectPlace")) && userDataFile(rec.file) && !rec.externalKill) {
                String place = model.ensure(Js.string(sd.get("projectPlace"))).id;
                if (!comp.equals(place) && model.conflictScope(place).contains(comp)) sc.addAll(model.conflictScope(place));
            }
            for (String x : extra) sc.addAll(model.conflictScope(x));
            rec.conflict = HittingSets.uniqSorted(sc);
        }
        return rec;
    }

    /** one observation or a list of them */
    @SuppressWarnings("unchecked")
    public Session observe(Object x) {
        List<Object> arr = x instanceof List ? (List<Object>) x : Arrays.asList(x);
        for (Object o : arr) {
            Rec rec = normalise(o, obs.size());
            if (rec == null) continue;
            for (Rec q : obs)
                if (!q.superseded && q.source.equals(rec.source) && q.component.equals(rec.component) && (rec.file.isEmpty() || q.file.equals(rec.file)) && q.ok != rec.ok)
                    q.superseded = true;
            obs.add(rec);
        }
        cache = null;
        return this;
    }

    @SuppressWarnings("unchecked")
    List<String> probePassScope(Map<String, Object> p) {
        List<String> n = new ArrayList<>(); boolean exact = SystemModel.truthy(p.get("exact"));
        for (Object t : (List<Object>) p.get("tests")) n.addAll(exact ? Arrays.asList((String) t) : model.exercisedScope((String) t));
        return HittingSets.uniqSorted(n);
    }
    @SuppressWarnings("unchecked")
    List<String> probeFailList(Map<String, Object> p) {
        List<String> c = new ArrayList<>(); boolean exact = SystemModel.truthy(p.get("exact"));
        for (Object t : (List<Object>) p.get("tests"))
            c.addAll(exact ? Arrays.asList((String) t) : "exercised".equals(p.get("scope")) ? model.exercisedScope((String) t) : model.conflictScope((String) t));
        return HittingSets.uniqSorted(c);
    }

    /** the user ran check id: it passed or failed (running it again replaces the result) */
    public Session recordProbe(String id, boolean passed) {
        instantiateProbes();
        Map<String, Object> p = probeById.get(id);
        if (p == null) throw new IllegalArgumentException("unknown probe " + id);
        ProbeResult r = new ProbeResult(); r.probe = p; r.ok = passed;
        if (r.ok) r.normal = probePassScope(p); else r.conflict = probeFailList(p);
        probeResults.put(id, r);
        cache = null;
        return this;
    }

    /* ------------------------------------------------------------------ diagnoses */
    State compute() {
        if (cache != null) return cache;
        State st = new State();
        List<Conflict> raw = new ArrayList<>();
        st.live = new ArrayList<>(); for (Rec r : obs) if (!r.superseded) st.live.add(r);
        st.probeList = new ArrayList<>(new TreeMap<>(probeResults).values());
        for (Rec r : st.live) if (r.ok && !r.weak) addNormal(st, r.normal, "seen working (" + r.source + " on " + r.component + ")");
        for (ProbeResult r : st.probeList) if (r.ok) addNormal(st, r.normal, "check " + r.probe.get("id") + " passed");
        for (Rec r : st.live) if (!r.ok && !r.informational && !r.weak) raw.add(new Conflict(r.conflict, r.conflict, r.source + " reported " + r.component + " failing"));
        for (ProbeResult r : st.probeList) if (!r.ok) raw.add(new Conflict(r.conflict, r.conflict, "check " + Js.string(r.probe.get("id")) + " failed"));
        st.conflicts = new ArrayList<>();
        for (Conflict rc : raw) {
            List<String> reduced = new ArrayList<>(); for (String c : rc.set) if (!st.normals.containsKey(c)) reduced.add(c);
            if (reduced.isEmpty()) {
                st.contradictions.add(rc.from + ", but every component that could explain it was seen working (" + String.join(", ", rc.set) + "): an intermittent fault or a gap in the model; this conflict is kept without the exonerations");
                reduced = rc.set;
            }
            st.conflicts.add(new Conflict(reduced, rc.set, rc.from));
        }
        List<List<String>> sets = new ArrayList<>(); for (Conflict c : st.conflicts) sets.add(c.set);
        st.hs = HittingSets.find(sets, maxCard, nodeBudget);
        st.soft = new ArrayList<>();
        for (Rec r : st.live) {
            if (r.ok || r.informational || !r.weak) continue;
            List<String> red = new ArrayList<>(); for (String c : r.conflict) if (!st.normals.containsKey(c)) red.add(c);
            if (!red.isEmpty()) st.soft.add(new Conflict(red, red, r.source + " (text) suggests " + r.component));
        }
        List<List<String>> candSets = new ArrayList<>(st.hs.sets);
        if (!st.soft.isEmpty()) {
            List<List<String>> all = new ArrayList<>(sets); for (Conflict c : st.soft) all.add(c.set);
            HittingSets.Result hsAll = HittingSets.find(all, maxCard, nodeBudget);
            Set<String> have = new HashSet<>(); for (List<String> x : candSets) have.add(String.join("\u0001", x));
            for (List<String> x : hsAll.sets) if (have.add(String.join("\u0001", x))) candSets.add(x);
        }
        List<String> located = new ArrayList<>();
        for (Rec r : st.live) if (!r.ok && !r.informational && !r.weak && r.located != null) located.add(r.located);
        st.ds = new ArrayList<>();
        for (List<String> s : candSets) {
            double w = 1;
            for (String c : s) { double p = model.comps.get(c).p; w *= p / (1 - p); }
            for (String l : located) if (s.contains(l)) w *= locationWeight;
            Set<String> ss = new HashSet<>(s);
            for (Conflict sc : st.soft) { boolean hit = false; for (String c : sc.set) if (ss.contains(c)) { hit = true; break; } w *= hit ? weakR : 1 - weakR; }
            st.ds.add(new Diagnosis(new ArrayList<>(s), w));
        }
        double tot = 0; for (Diagnosis d : st.ds) tot += d.w;
        for (Diagnosis d : st.ds) d.p = tot > 0 ? d.w / tot : 0;
        st.ds.sort((a, b) -> { int c = Double.compare(b.p, a.p); if (b.p - a.p != 0) return c; int l = a.abnormal.size() - b.abnormal.size(); return l != 0 ? l : String.join("\u0001", a.abnormal).compareTo(String.join("\u0001", b.abnormal)); });
        cache = st;
        return st;
    }
    static void addNormal(State st, List<String> list, String why) { for (String c : list) if (!st.normals.containsKey(c)) { st.normals.put(c, true); st.normalWhy.put(c, why); } }

    public List<Diagnosis> diagnoses() {
        List<Diagnosis> out = new ArrayList<>();
        for (Diagnosis d : compute().ds) { Diagnosis x = new Diagnosis(new ArrayList<>(d.abnormal), d.w); x.p = d.p; out.add(x); }
        return out;
    }

    public Map<String, Double> marginals() { return marginals(compute().ds); }
    static Map<String, Double> marginals(List<Diagnosis> ds) {
        Map<String, Double> m = new LinkedHashMap<>();
        for (Diagnosis d : ds) for (String c : d.abnormal) m.put(c, m.getOrDefault(c, 0.0) + d.p);
        return m;
    }

    static List<String> suspects(List<Diagnosis> list) { List<String> s = new ArrayList<>(); for (Diagnosis d : list) s.addAll(d.abnormal); return HittingSets.uniqSorted(s); }

    /** every check not run yet, by the entropy expected after it (lowest first) */
    public List<Scored> scoreProbes() {
        State st = compute(); List<Diagnosis> ds = st.ds;
        List<Scored> scored = new ArrayList<>();
        if (ds.size() < 2) return scored;
        instantiateProbes();
        List<Double> ps = new ArrayList<>(); for (Diagnosis d : ds) ps.add(d.p);
        double H0 = HittingSets.entropy(ps);
        Set<String> suspected = new HashSet<>(suspects(ds));
        for (String id : new TreeMap<>(probeById).keySet()) {
            if (probeResults.containsKey(id)) continue;
            Map<String, Object> p = probeById.get(id);
            List<String> scope = probeFailList(p); Set<String> scopeSet = new HashSet<>(scope);
            double okAll = 1;                     /* a failure no suspect explains: noise from the priors */
            for (String c : scope) if (!suspected.contains(c) && !st.normals.containsKey(c)) okAll *= 1 - model.comps.get(c).p;
            double noise = 1 - okAll, pf = 0;
            List<Double> wf = new ArrayList<>(), wp = new ArrayList<>();
            Scored s = new Scored();
            for (Diagnosis d : ds) {
                boolean hit = false; for (String c : d.abnormal) if (scopeSet.contains(c)) { hit = true; break; }
                double f = hit ? 1 : noise;
                (hit ? s.fail : s.pass).add(d);
                wf.add(d.p * f); wp.add(d.p * (1 - f)); pf += d.p * f;
            }
            double EH = pf * HittingSets.entropy(wf) + (1 - pf) * HittingSets.entropy(wp);
            if (Math.abs(H0 - EH) < 1e-12) EH = H0;
            s.probe = p; s.expected = EH; s.gain = H0 - EH; s.pFail = pf; s.H0 = H0; s.scope = scope.size();
            scored.add(s);
        }
        scored.sort((a, b) -> {
            double d = a.expected - b.expected;
            if (Math.abs(d) > 1e-12) return d < 0 ? -1 : 1;
            double c = num(a.probe.get("cost")) - num(b.probe.get("cost"));
            if (c != 0) return c < 0 ? -1 : 1;
            if (a.scope != b.scope) return a.scope - b.scope;
            return Js.string(a.probe.get("id")).compareTo(Js.string(b.probe.get("id")));
        });
        return scored;
    }

    /** the next check: the best separating one, with why; null when no check tells anything */
    @SuppressWarnings("unchecked")
    public Map<String, Object> nextProbe() {
        List<Scored> sc = scoreProbes();
        if (sc.isEmpty() || sc.get(0).gain <= 1e-9) return null;
        Scored b = sc.get(0); List<String> fs = suspects(b.fail), ps = suspects(b.pass);
        String why = "It separates the suspects: it should fail if " + (fs.isEmpty() ? "nothing" : String.join(" or ", fs)) + " is at fault and pass if the fault is "
            + (ps.isEmpty() ? "elsewhere" : String.join(" or ", ps)) + ". Chance it fails: " + fmtP(b.pFail) + ". Uncertainty now " + Js.fixed(b.H0, 2)
            + " bits over " + (b.fail.size() + b.pass.size()) + " candidate diagnoses; expected after this check " + Js.fixed(b.expected, 2) + " bits.";
        Map<String, Object> p = b.probe, probe = new LinkedHashMap<>();
        probe.put("id", p.get("id")); probe.put("label", "CHECK"); probe.put("title", SystemModel.truthy(p.get("title")) ? p.get("title") : p.get("id"));
        probe.put("command", p.get("command")); probe.put("tests", new ArrayList<>((List<Object>) p.get("tests"))); probe.put("exact", SystemModel.truthy(p.get("exact"))); probe.put("cost", p.get("cost"));
        Map<String, Object> out = new LinkedHashMap<>(); out.put("probe", probe); out.put("gain", b.gain); out.put("why", why);
        return out;
    }

    /* ------------------------------------------------------------------ repair */
    @SuppressWarnings("unchecked")
    List<String> confirmedBy(String id) {
        State st = compute(); List<String> out = new ArrayList<>();
        for (ProbeResult r : st.probeList) if (!r.ok && ((List<Object>) r.probe.get("tests")).contains(id)) out.add("check " + Js.string(r.probe.get("id")) + " failed");
        for (Rec r : st.live) if (!r.ok && "probe".equals(r.kind) && r.component.equals(id)) out.add(r.source + " probe failed");
        return out;
    }

    @SuppressWarnings("unchecked")
    Object[] findRepair(String id) {
        for (Object r0 : repairs) {
            if (!(r0 instanceof Map)) continue;
            Map<String, Object> r = (Map<String, Object>) r0;
            if (SystemModel.truthy(r.get("component")) && model.canonical(Js.string(r.get("component"))).equals(id)) return new Object[] { r, new HashMap<String, String>() };
        }
        for (SystemModel.Tpl t : repairTpl) { Map<String, String> v = t.match(id); if (v != null) return new Object[] { t.t, v }; }
        return null;
    }

    /** a repair for the top diagnosis, or null: p >= threshold, a known component, a check that confirmed it */
    @SuppressWarnings("unchecked")
    public Map<String, Object> repair() {
        List<Diagnosis> ds = compute().ds;
        if (ds.isEmpty() || ds.get(0).abnormal.isEmpty()) return null;
        Diagnosis top = ds.get(0);
        if (top.p < repairThreshold) return null;
        Map<String, Double> m = marginals(ds);
        List<String> comps = new ArrayList<>(top.abnormal);
        comps.sort((a, b) -> { int d = model.depth(a) - model.depth(b); return d != 0 ? d : a.compareTo(b); });
        for (String c : comps) {
            if ("unknown".equals(model.comps.get(c).origin)) continue;
            List<String> conf = confirmedBy(c);
            if (conf.isEmpty()) continue;
            Object[] f = findRepair(c);
            if (f == null) continue;
            Map<String, Object> r = (Map<String, Object>) f[0]; Map<String, String> vars = (Map<String, String>) f[1];
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("label", "REPAIR"); out.put("component", c); out.put("confidence", top.p); out.put("marginal", m.get(c));
            out.put("risk", SystemModel.truthy(r.get("risk")) ? r.get("risk") : "unknown"); out.put("diagnosis", new ArrayList<>(top.abnormal)); out.put("confirmedBy", conf);
            List<Object> steps = new ArrayList<>();
            for (Object s0 : list(r.get("steps"))) {
                Map<String, Object> s = obj(s0), o = new LinkedHashMap<>();
                o.put("text", SystemModel.fill(s.get("text"), vars));
                if (SystemModel.truthy(s.get("command"))) o.put("command", SystemModel.fill(s.get("command"), vars));
                steps.add(o);
            }
            out.put("steps", steps);
            return out;
        }
        return null;
    }

    /* ------------------------------------------------------------------ in words */
    @SuppressWarnings("unchecked")
    public String explain() {
        State st = compute(); List<String> L = new ArrayList<>();
        List<Rec> fails = new ArrayList<>(), oks = new ArrayList<>(), weakFails = new ArrayList<>(), info = new ArrayList<>();
        for (Rec r : st.live) { if (!r.ok && !r.informational && !r.weak) fails.add(r); if (r.ok && !r.weak) oks.add(r); if (!r.ok && !r.informational && r.weak) weakFails.add(r); if (r.informational) info.add(r); }
        L.add("Evidence: " + fails.size() + " failing and " + oks.size() + " passing observation(s), " + st.probeList.size() + " check result(s).");
        for (Rec r : fails) {
            Map<String, Object> o = r.src;
            String where = SystemModel.truthy(o.get("file")) ? " at " + Js.string(o.get("file")) + (o.get("line") != null ? ":" + Js.string(o.get("line")) : "") : "";
            L.add("  - failing: " + r.component + " (" + r.source + where + (SystemModel.truthy(o.get("message")) ? ": " + cut(Js.string(o.get("message")), 120) : "") + ")");
        }
        for (Rec r : oks) L.add("  - working: " + r.component + " (" + r.source + ")");
        for (ProbeResult r : st.probeList) L.add("  - check " + Js.string(r.probe.get("id")) + (r.ok ? " passed" : " failed"));
        if (!info.isEmpty()) L.add("  (" + info.size() + " info/hint observation(s) recorded but not treated as faults)");
        if (!weakFails.isEmpty()) {
            L.add("Read from the error text (weak evidence: it leans the ranking and suggests checks, it never decides and never confirms a repair):");
            for (Rec r : weakFails) { Map<String, Object> o = r.src; L.add("  - suggests: " + r.component + " (" + r.source + (SystemModel.truthy(o.get("message")) ? ": " + cut(Js.string(o.get("message")), 120) : "") + ")"); }
        }
        Map<String, Object> ti = obj(sd.get("tree"));
        boolean anyProc = false; for (Rec r : st.live) if (!r.ok && r.component.startsWith("proc.")) anyProc = true;
        if (SystemModel.truthy(sd.get("tree")) && SystemModel.truthy(ti.get("read"))) {
            List<Object> cmds = list(ti.get("cmds")); List<String> cs = new ArrayList<>(); for (Object c : cmds) cs.add(Js.string(c));
            List<String> notes = new ArrayList<>(); for (Object n : list(ti.get("notes"))) notes.add(Js.string(n));
            L.add("Dependency tree: read on this phone (dpkg, " + (cs.isEmpty() ? "" : "programs " + String.join(", ", cs) + ", ") + Js.string(ti.get("pkgs")) + " packages, " + Js.string(ti.get("libs")) + " libraries); built-in maps are used only for what it does not cover." + (notes.isEmpty() ? "" : " " + String.join("; ", notes) + "."));
        } else if (anyProc)
            L.add("Dependency tree: not read on this phone yet, so the built-in maps were used (fallback): a program they do not know ends at its own package.");
        List<String> ex = new ArrayList<>(st.normals.keySet()); ex.sort(null);
        if (!ex.isEmpty()) L.add("Shown to be working: " + String.join(", ", ex) + ".");
        if (!st.conflicts.isEmpty()) {
            L.add("Conflicts (at least one member of each must be faulty):");
            for (List<String> c : st.hs.conflicts) L.add("  - {" + String.join(", ", c) + "}");
        } else L.add("No failing evidence, so no conflicts: everything is assumed to work.");
        for (String c : st.contradictions) L.add("Contradiction: " + c + ".");
        if (st.hs.empty) L.add("A failure cannot be explained by any component.");
        if (!st.ds.isEmpty() && !st.ds.get(0).abnormal.isEmpty()) {
            L.add("Diagnoses (minimal sets of faulty components, with probability from the priors):");
            for (Diagnosis d : st.ds.subList(0, Math.min(6, st.ds.size()))) L.add("  - " + String.join(" + ", d.abnormal) + "  p=" + fmtP(d.p));
            if (st.ds.size() > 6) L.add("  - ... " + (st.ds.size() - 6) + " more");
        } else if (!st.conflicts.isEmpty() && st.ds.isEmpty()) L.add("No diagnosis with at most " + maxCard + " faulty components was found.");
        if (!st.hs.complete) L.add("Search was bounded (" + (st.hs.budgetExhausted ? "node budget reached" : "at most " + maxCard + " faults per diagnosis") + "); larger diagnoses were not explored.");
        Map<String, Object> np = nextProbe();
        if (np != null) { Map<String, Object> p = (Map<String, Object>) np.get("probe"); L.add("Next check: " + Js.string(p.get("title")) + " -> " + Js.string(p.get("command")) + ". " + np.get("why")); }
        Map<String, Object> rp = repair();
        if (rp != null) {
            List<String> ss = new ArrayList<>();
            for (Object s0 : (List<Object>) rp.get("steps")) { Map<String, Object> s = obj(s0); ss.add(Js.string(s.get("text")) + (SystemModel.truthy(s.get("command")) ? " [" + Js.string(s.get("command")) + "]" : "")); }
            L.add("Repair (confidence " + fmtP((Double) rp.get("confidence")) + "): " + rp.get("component") + ": " + String.join(" ", ss));
        } else if (!st.ds.isEmpty() && !st.ds.get(0).abnormal.isEmpty()) {
            if (st.ds.get(0).p < repairThreshold) L.add("No repair yet: the top diagnosis has p=" + fmtP(st.ds.get(0).p) + ", below the " + fmtP(repairThreshold) + " needed.");
            else L.add("No repair yet: no check has directly confirmed " + String.join(" + ", st.ds.get(0).abnormal) + " (a symptom alone is not enough), or no repair is known for it.");
        }
        for (String n : model.notes) L.add("Note: " + n + ".");
        for (String n : ignored) L.add("Ignored: " + n + ".");
        return String.join("\n", L);
    }

    /* ------------------------------------------------------------------ the rest of the old API */
    public List<List<String>> conflicts() { List<List<String>> o = new ArrayList<>(); for (List<String> c : compute().hs.conflicts) o.add(new ArrayList<>(c)); return o; }
    public String canonical(String id) { return model.canonical(id); }
    public List<String> components() { return new ArrayList<>(model.order); }
    public List<Map<String, Object>> probes() { instantiateProbes(); List<Map<String, Object>> o = new ArrayList<>(); for (String k : new TreeMap<>(probeById).keySet()) o.add(probeById.get(k)); return o; }
    public SystemModel.Comp component(String id) { return model.comps.get(model.canonical(id)); }
    public boolean complete() { return compute().hs.complete; }
    public int nodes() { return compute().hs.nodes; }
    public List<String> contradictions() { return new ArrayList<>(compute().contradictions); }

    /* ------------------------------------------------------------------ helpers */
    static String fmtP(double p) { return Js.fixed(Math.round(p * 100) / 100.0, 2); }
    static String cut(String s, int n) { return s.length() > n ? s.substring(0, n) : s; }
    static Object real(Object v) { return v == SystemModel.NULL ? null : v; }
    static double num(Object v) { return v instanceof Double ? (Double) v : v instanceof Boolean ? ((Boolean) v ? 1 : 0) : v instanceof String ? parse((String) v) : Double.NaN; }
    static double parse(String s) { try { return s.trim().isEmpty() ? 0 : Double.parseDouble(s.trim()); } catch (NumberFormatException e) { return Double.NaN; } }
    @SuppressWarnings("unchecked")
    static List<Object> list(Object v) { return v instanceof List ? (List<Object>) v : new ArrayList<Object>(); }
    @SuppressWarnings("unchecked")
    static Map<String, Object> obj(Object v) { return v instanceof Map ? (Map<String, Object>) v : new LinkedHashMap<String, Object>(); }
    static Set<String> strings(Object v, boolean lower) { Set<String> s = new HashSet<>(); for (Object x : list(v)) s.add(lower ? Js.string(x).toLowerCase(java.util.Locale.ROOT) : Js.string(x)); return s; }
}
