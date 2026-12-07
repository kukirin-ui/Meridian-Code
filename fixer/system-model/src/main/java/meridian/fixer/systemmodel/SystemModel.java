package meridian.fixer.systemmodel;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.fixer.hittingsets.HittingSets;
import meridian.kernel.jscompat.Js;
import meridian.kernel.json.Json;

/**
 * The system description the diagnosis reasons from: components (Termux, packages, the project, the network, the engine,
 * resources ...) with a prior fault probability and what each depends on, spellings made one (aliases), components made
 * from templates (proc.<name>, pkg.<name>, code.<lang>.memory ...), and the maps (command -> package, library -> package,
 * package -> its dependencies ...). From Parallel's meridian-mbd.js (DEFAULT_SD as data in mbd-system.json; Model,
 * patternRegex, fill, mapLookup, libLookup, applyTree), the same components in the same order.
 *   a failure of X is explained by X or any ancestor (conflictScope); a success of X clears X and the ancestors it exercises
 *   (exercisedScope: edges not marked exercised:false)
 */
public final class SystemModel {
    /** one component */
    public static final class Comp {
        public final String id, label, origin; public final double p; public final List<Dep> deps; public final boolean tool, dynamic;
        Comp(String id, double p, List<Dep> deps, String label, String origin, boolean tool) { this.id = id; this.p = p; this.deps = deps; this.label = label; this.origin = origin; this.tool = tool; this.dynamic = !"sd".equals(origin); }
    }
    /** one dependency edge */
    public static final class Dep {
        public final String id; public boolean exercised; public String side;
        Dep(String id, boolean exercised, String side) { this.id = id; this.exercised = exercised; this.side = side; }
    }

    /** a pattern "pkg.{name}" as a regular expression and its variable names */
    public static final class Tpl {
        public final Map<String, Object> t; public final Pattern re; public final List<String> names;
        Tpl(Map<String, Object> t, Pattern re, List<String> names) { this.t = t; this.re = re; this.names = names; }
        /** the variables when id matches, else null */
        public Map<String, String> match(String id) {
            Matcher m = re.matcher(id);
            if (!m.matches()) return null;
            Map<String, String> v = new HashMap<>();
            for (int k = 0; k < names.size(); k++) v.put(names.get(k), m.group(k + 1));
            return v;
        }
    }

    private static final Pattern VAR = Pattern.compile("\\{([a-zA-Z_]+)\\}");
    public static Tpl template(Map<String, Object> t) {
        String match = String.valueOf(t.get("match"));
        List<String> names = new ArrayList<>(); StringBuilder src = new StringBuilder();
        Matcher m = VAR.matcher(match); int last = 0;
        while (m.find()) {
            if (m.start() > last) src.append(Pattern.quote(match.substring(last, m.start())));
            names.add(m.group(1));
            last = m.end();
            src.append(last == match.length() ? "(" + Js.DOT + "+)" : "(" + Js.DOT + "+?)");   /* a middle variable may hold dots */
        }
        if (last < match.length()) src.append(Pattern.quote(match.substring(last)));
        return new Tpl(t, Pattern.compile(src.toString()), names);
    }

    /** "{name}" filled from vars ("" for a missing one) */
    public static String fill(Object str, Map<String, String> vars) {
        Matcher m = VAR.matcher(str == null ? "undefined" : Js.string(str));
        StringBuffer b = new StringBuffer();
        while (m.find()) { String v = vars == null ? null : vars.get(m.group(1)); m.appendReplacement(b, Matcher.quoteReplacement(v != null ? v : "")); }
        m.appendTail(b);
        return b.toString();
    }

    /** exact key first, then the longest "prefix*" key */
    @SuppressWarnings("unchecked")
    public static Object mapLookup(Object map, String key) {
        if (!(map instanceof Map) || key == null) return null;
        Map<String, Object> mp = (Map<String, Object>) map;
        if (mp.containsKey(key)) return mp.get(key) == null ? NULL : mp.get(key);
        String best = null;
        for (String k : Js.keyOrder(mp.keySet()))
            if (k.endsWith("*") && key.startsWith(k.substring(0, k.length() - 1)) && (best == null || k.length() > best.length())) best = k;
        return best == null ? null : mp.get(best) == null ? NULL : mp.get(best);
    }
    /** a key that is there with the value null (JavaScript's null, not undefined) */
    public static final Object NULL = new Object();

    private static final Pattern DIR = Pattern.compile("^" + Js.DOT + "*/"), SO_VER = Pattern.compile("\\.so(\\.[0-9.]+)?\\z"),
        SO_ANY = Pattern.compile("\\.so" + Js.DOT + "*\\z"), VER_TAIL = Pattern.compile("[-.][0-9.]+\\z");
    /** library file -> package: exact, then without the version suffix, then without ".so" */
    public static Object libLookup(Object map, Object soname) {
        String s = DIR.matcher(Js.string(soname)).replaceFirst("");
        Object v = mapLookup(map, s);
        if (v == null) v = mapLookup(map, SO_VER.matcher(s).replaceFirst(""));
        if (v == null) v = mapLookup(map, VER_TAIL.matcher(SO_ANY.matcher(s).replaceFirst("")).replaceFirst(""));
        return v;
    }

    public final Map<String, Object> sd;
    public final Map<String, Comp> comps = new HashMap<>();
    public final List<String> order = new ArrayList<>(), notes = new ArrayList<>();
    final List<Tpl> templates = new ArrayList<>(), aliasTpl = new ArrayList<>();

    @SuppressWarnings("unchecked")
    public SystemModel(Map<String, Object> sd) {
        this.sd = sd;
        for (Object t : list(sd.get("templates"))) templates.add(template((Map<String, Object>) t));
        for (Object t : list(sd.get("aliasTemplates"))) aliasTpl.add(template((Map<String, Object>) t));
        Map<String, Object> raw = sd.get("components") instanceof Map ? (Map<String, Object>) sd.get("components") : new LinkedHashMap<String, Object>();
        Map<String, Map<String, Object>> specs = new HashMap<>();
        for (String k : Js.keyOrder(raw.keySet())) specs.put(canonical(k), (Map<String, Object>) raw.get(k));
        List<String> ids = HittingSets.uniqSorted(specs.keySet());
        for (String id : ids) add(id, specs.get(id), "sd", null);
        for (String id : ids) ensureDeps(id, new HashSet<String>());
    }

    @SuppressWarnings("unchecked")
    static List<Object> list(Object v) { return v instanceof List ? (List<Object>) v : new ArrayList<Object>(); }
    @SuppressWarnings("unchecked")
    Map<String, Object> maps() { return sd.get("maps") instanceof Map ? (Map<String, Object>) sd.get("maps") : new LinkedHashMap<String, Object>(); }
    double defaultPrior() { Object d = sd.get("defaultPrior"); return d instanceof Double && (Double) d != 0 ? (Double) d : 0.05; }

    /** one spelling per component: exact aliases, then alias templates (variables rewritten through maps) */
    @SuppressWarnings("unchecked")
    public String canonical(String id) {
        if (id == null) return null;
        Map<String, Object> al = sd.get("aliases") instanceof Map ? (Map<String, Object>) sd.get("aliases") : new LinkedHashMap<String, Object>();
        Map<String, Object> maps = maps();
        for (int guard = 0; guard < 4; guard++) {
            String before = id;
            if (al.containsKey(id)) id = Js.string(al.get(id));
            for (Tpl t : aliasTpl) {
                Map<String, String> vars = t.match(id);
                if (vars == null) continue;
                boolean changed = false;
                Map<String, Object> tm = t.t.get("map") instanceof Map ? (Map<String, Object>) t.t.get("map") : null;
                for (String n : t.names) {
                    Object mp = tm == null ? null : tm.get(n);
                    Object v = mp != null && !"".equals(mp) ? mapLookup(maps.get(Js.string(mp)), vars.get(n)) : null;
                    if (v instanceof String && !((String) v).isEmpty() && !v.equals(vars.get(n))) { vars.put(n, (String) v); changed = true; }
                }
                if (changed) id = fill(t.t.get("match"), vars);
            }
            if (id.equals(before)) break;
        }
        return id;
    }

    private static final Pattern AT_MAP = Pattern.compile("@([a-zA-Z_]+):(" + Js.DOT + "*)");

    @SuppressWarnings("unchecked")
    List<Dep> normDeps(Object deps, Map<String, String> vars) {
        List<Dep> out = new ArrayList<>(); Map<String, Object> maps = maps();
        for (Object d : list(deps)) {
            boolean ex = d instanceof String || !(d instanceof Map) || !Boolean.FALSE.equals(((Map<String, Object>) d).get("exercised"));
            Map<String, Object> dm = d instanceof Map ? (Map<String, Object>) d : null;
            String side = dm != null && truthy(dm.get("side")) ? Js.string(dm.get("side")) : null;
            if (dm != null && truthy(dm.get("fromMap"))) {
                String key = fill(dm.get("key"), vars), pre = truthy(dm.get("prefix")) ? Js.string(dm.get("prefix")) : "";
                Object v = mapLookup(maps.get(Js.string(dm.get("fromMap"))), key);
                List<String> names = new ArrayList<>();
                if (v == null || v == NULL) {
                    if (!truthy(dm.get("fallback"))) continue;
                    String fb = fill(dm.get("fallback"), vars);
                    push(out, fb, ex, side);
                    if (!pre.isEmpty() && fb.startsWith(pre)) names.add(fb.substring(pre.length()));
                } else {
                    for (Object x : v instanceof List ? (List<Object>) v : java.util.Collections.singletonList(v)) {
                        if (truthy(dm.get("via"))) { x = libLookup(maps.get(Js.string(dm.get("via"))), x); if (x == NULL) x = null; }
                        if (x instanceof String && !((String) x).isEmpty()) { push(out, pre + x, ex, side); names.add((String) x); }
                    }
                }
                if (truthy(dm.get("closure"))) {                  /* everything these names need, breadth first, each once */
                    Object cm = maps.get(Js.string(dm.get("closure")));
                    Set<String> seen = new HashSet<>(names); List<String> q = new ArrayList<>(names);
                    for (int qi = 0; qi < q.size(); qi++) {
                        Object ys = mapLookup(cm == null ? new LinkedHashMap<String, Object>() : cm, q.get(qi));
                        for (Object y : ys == null || ys == NULL ? new ArrayList<Object>() : ys instanceof List ? (List<Object>) ys : java.util.Collections.singletonList(ys))
                            if (y instanceof String && !((String) y).isEmpty() && seen.add((String) y)) { q.add((String) y); push(out, pre + y, false, side); }
                    }
                }
                continue;
            }
            String id = fill(d instanceof String ? d : dm == null ? null : dm.get("id"), vars);
            Matcher m = AT_MAP.matcher(id);
            if (m.matches()) {
                Object v = mapLookup(maps.get(m.group(1)), m.group(2));
                for (Object x : v == null || v == NULL ? new ArrayList<Object>() : v instanceof List ? (List<Object>) v : java.util.Collections.singletonList(v)) push(out, x, ex, side);
                continue;
            }
            push(out, id, ex, side);
        }
        /* no self-dependency (the caller), one edge per target (exercised wins) */
        Map<String, Dep> by = new HashMap<>(); List<Dep> res = new ArrayList<>();
        for (Dep e : out) {
            Dep b = by.get(e.id);
            if (b != null) { b.exercised = b.exercised || e.exercised; if (e.side == null) b.side = null; }
            else { by.put(e.id, e); res.add(e); }
        }
        return res;
    }
    void push(List<Dep> out, Object id, boolean ex, String side) { if (id instanceof String && !((String) id).isEmpty()) out.add(new Dep(canonical((String) id), ex, side)); }

    void add(String id, Map<String, Object> spec, String origin, Map<String, String> vars) {
        Object po = spec.get("p");
        double p = po instanceof Double ? (Double) po : po instanceof String ? number((String) po) : Double.NaN;
        if (!(p > 0 && p < 1)) p = defaultPrior();
        List<Dep> deps = new ArrayList<>();
        for (Dep e : normDeps(spec.get("deps"), vars)) if (!e.id.equals(id)) deps.add(e);
        comps.put(id, new Comp(id, p, deps, fill(truthy(spec.get("label")) ? spec.get("label") : id, vars), origin, truthy(spec.get("tool"))));
        order.add(id);
    }
    static double number(String s) { try { return s.trim().isEmpty() ? 0 : Double.parseDouble(s.trim()); } catch (NumberFormatException e) { return Double.NaN; } }

    void ensureDeps(String id, Set<String> guard) {
        if (!guard.add(id)) return;
        for (Dep d : comps.get(id).deps) ensure(d.id, guard);
    }

    /** the component for id (canonical), made from a template or as an unknown when it is not there */
    public Comp ensure(String id) { return ensure(id, new HashSet<String>()); }
    Comp ensure(String id, Set<String> guard) {
        id = canonical(id);
        if (comps.containsKey(id)) return comps.get(id);
        boolean made = false;
        for (int i = 0; i < templates.size() && !made; i++) {
            Map<String, String> vars = templates.get(i).match(id);
            if (vars == null) continue;
            add(id, templates.get(i).t, "template", vars);
            made = true;
        }
        if (!made) {
            Map<String, Object> spec = new LinkedHashMap<>(); spec.put("p", defaultPrior()); spec.put("deps", new ArrayList<Object>());
            add(id, spec, "unknown", null);
            notes.add("component " + id + " is not in the model; added with default prior and no dependencies (never repaired)");
        }
        ensureDeps(id, guard);
        return comps.get(id);
    }

    /** X and all its ancestors: what can explain a failure of X (edges of side skipSide left out) */
    public List<String> conflictScope(String id, String skipSide) {
        List<String> out = new ArrayList<>(); Set<String> seen = new HashSet<>();
        List<String> stack = new ArrayList<>(); stack.add(canonical(id));
        while (!stack.isEmpty()) {
            String x = stack.remove(stack.size() - 1);
            if (!seen.add(x)) continue;
            out.add(x);
            Comp c = ensure(x);
            for (Dep d : c.deps) if (skipSide == null || !skipSide.equals(d.side)) stack.add(d.id);
        }
        return HittingSets.uniqSorted(out);
    }
    public List<String> conflictScope(String id) { return conflictScope(id, null); }

    /** X and the ancestors reached through exercised edges: what a success shows to be working */
    public List<String> exercisedScope(String id) {
        List<String> out = new ArrayList<>(); Set<String> seen = new HashSet<>();
        List<String> stack = new ArrayList<>(); stack.add(canonical(id));
        while (!stack.isEmpty()) {
            String x = stack.remove(stack.size() - 1);
            if (!seen.add(x)) continue;
            out.add(x);
            for (Dep d : ensure(x).deps) if (d.exercised) stack.add(d.id);
        }
        return HittingSets.uniqSorted(out);
    }

    public int depth(String id) { return conflictScope(id).size() - 1; }

    /** the built-in description (mbd-system.json: sd, probes, probeTemplates, repairs) */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> builtIn() {
        try (java.io.InputStream in = SystemModel.class.getResourceAsStream("/mbd-system.json")) {
            return (Map<String, Object>) Json.parse(new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8));
        } catch (java.io.IOException e) { throw new IllegalStateException(e); }
    }

    /** a deep copy, as JSON (JavaScript's clone) */
    public static Object copy(Object x) { return Json.parse(Json.json(x)); }

    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9._+-]{1,80}");
    /**
     * The real dependency tree read on the phone (command -> package, the libraries a binary links, library -> package,
     * package -> installed dependencies) replaces the hand-written maps for everything it names; the maps stay only as the
     * fallback. Returns a new description with "tree" set to what was read.
     */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> applyTree(Map<String, Object> sd0, Map<String, Object> tree) {
        Map<String, Object> sd = (Map<String, Object>) copy(sd0);
        if (!(sd.get("maps") instanceof Map)) sd.put("maps", new LinkedHashMap<String, Object>());
        Map<String, Object> maps = (Map<String, Object>) sd.get("maps");
        Map<String, Object> info = new LinkedHashMap<>();
        boolean read = tree != null && truthy(tree.get("read"));
        info.put("read", read); info.put("cmds", new ArrayList<Object>()); info.put("pkgs", 0.0); info.put("libs", 0.0); info.put("notes", new ArrayList<Object>());
        for (String k : new String[] { "cmdpkg", "cmdlibs", "libpkg", "pkgdeps", "cmdextra" }) if (!truthy(maps.get(k))) maps.put(k, new LinkedHashMap<String, Object>());
        if (!read) { sd.put("tree", info); return sd; }
        Map<String, Object> libs = obj(tree.get("libs")), cmds = obj(tree.get("cmds")), pkgs = obj(tree.get("pkgs"));
        Map<String, Object> libpkg = (Map<String, Object>) maps.get("libpkg"), cmdpkg = (Map<String, Object>) maps.get("cmdpkg"), cmdlibs = (Map<String, Object>) maps.get("cmdlibs"), pkgdeps = (Map<String, Object>) maps.get("pkgdeps");
        for (String so : Js.keyOrder(libs.keySet())) {
            Map<String, Object> l = obj(libs.get(so));
            if (!truthy(l.get("pkg")) || !NAME.matcher(Js.string(l.get("pkg"))).matches()) continue;
            String base = SO_VER.matcher(DIR.matcher(so).replaceFirst("")).replaceFirst("");
            libpkg.put(so, l.get("pkg")); libpkg.put(base, l.get("pkg")); info.put("libs", (Double) info.get("libs") + 1);
        }
        for (String c : Js.keyOrder(cmds.keySet())) {
            Map<String, Object> x = obj(cmds.get(c));
            if (!truthy(cmds.get(c)) || truthy(x.get("missing")) || !NAME.matcher(c).matches()) continue;
            if (truthy(x.get("pkg")) && NAME.matcher(Js.string(x.get("pkg"))).matches()) cmdpkg.put(c, x.get("pkg"));
            List<Object> own = new ArrayList<>();
            for (Object so : list(x.get("libs"))) { Map<String, Object> l = obj(libs.get(Js.string(so))); if (truthy(l.get("pkg"))) own.add(so); }
            cmdlibs.put(c, own);
            ((List<Object>) info.get("cmds")).add(c);
        }
        for (String p : Js.keyOrder(pkgs.keySet())) {
            Map<String, Object> x = obj(pkgs.get(p));
            if (!truthy(pkgs.get(p)) || Boolean.FALSE.equals(x.get("installed")) || !NAME.matcher(p).matches()) continue;
            List<Object> deps = new ArrayList<>();
            for (Object d : list(x.get("depends"))) {
                String ds = Js.string(d);
                Map<String, Object> dx = obj(pkgs.get(ds));
                boolean installed = !truthy(pkgs.get(ds)) || !Boolean.FALSE.equals(dx.get("installed"));
                if (NAME.matcher(ds).matches() && installed && !ds.equals(p)) deps.add(d);
            }
            pkgdeps.put(p, deps);
            info.put("pkgs", (Double) info.get("pkgs") + 1);
        }
        info.put("notes", new ArrayList<Object>(list(tree.get("notes"))));
        sd.put("tree", info);
        return sd;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> obj(Object v) { return v instanceof Map ? (Map<String, Object>) v : new LinkedHashMap<String, Object>(); }
    public static boolean truthy(Object v) {
        if (v == null || Boolean.FALSE.equals(v)) return false;
        if (v instanceof String) return !((String) v).isEmpty();
        if (v instanceof Double) { double d = (Double) v; return d != 0 && !Double.isNaN(d); }
        return true;
    }
}
