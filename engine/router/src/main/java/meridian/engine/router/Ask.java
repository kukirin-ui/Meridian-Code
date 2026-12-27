package meridian.engine.router;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.checks.pulse.Pulse;
import meridian.engine.gguf.Gguf;
import meridian.engine.memory.Context;
import meridian.engine.memory.Fit;
import meridian.engine.memory.Memory;
import meridian.engine.memory.Room;
import meridian.engine.speed.Speed;
import meridian.kernel.json.Json;
import meridian.library.index.Index;
import meridian.library.learngate.LearnGate;
import meridian.library.modelcontext.FindTune;
import meridian.library.modelcontext.ModelContext;
import meridian.library.pack.Pack;
import meridian.library.search.Search;

/**
 * The answers the page asks Core for. Each one calls the station that already owns the rule. This class does not decide
 * a second time.
 */
public final class Ask {
    private Ask() { }

    private static volatile Pack pack;
    private static volatile Search found;
    private static volatile ModelContext model;

    static Pack pack() {
        Pack p = pack;
        if (p != null) return p;
        synchronized (Ask.class) {
            if (pack == null) pack = Pack.builtIn();
            return pack;
        }
    }
    static Search found() {
        Search s = found;
        if (s != null) return s;
        synchronized (Ask.class) {
            if (found != null) return found;
            Pack p = pack();
            s = new Search(new Index(p.cards));
            model = new ModelContext(p, s);
            found = s;
            return s;
        }
    }
    /** Load the pack once, off the page's first question. */
    public static void warm() { found(); }
    static ModelContext model() { found(); return model; }

    /* the bars of the search by meaning, measured with this phone's models (FindTune); Core sets them at start and after a run */
    private static volatile FindTune.Bars bars = FindTune.Bars.DEFAULT;
    public static void bars(FindTune.Bars b) { bars = b == null ? FindTune.Bars.DEFAULT : b; }
    public static FindTune.Bars bars() { return bars; }
    /** ask the question set through this phone's search and choose the bars (slow: about 170 questions) */
    public static FindTune.Result tune(FindTune.Meaning meaning, String of) { return FindTune.run(model(), found(), meaning, of); }
    /** a card as the search server gives it, for tune's Meaning */
    public static Search.Hit hit(String id, double cosine, double rerank) { return FindTune.hit(found(), id, cosine, rerank); }

    public static String answer(String method, String json) {
        try {
            if ("engine.speed".equals(method)) return speed(json);
            if ("engine.fit".equals(method)) return fit(json);
            if ("engine.memory".equals(method)) return memory(json);
            /* how hard a message is and how each model did on messages like it, before any model sees it (native/learning difficulty) */
            if ("engine.weigh".equals(method)) return meridian.kernel.rust.RustCore.call("weigh", json);
            /* the optimizer: which llama-bench run comes next, what one said, what wins (native/tune) */
            if ("engine.tune".equals(method)) return meridian.kernel.rust.RustCore.call("tune", json);
            if ("engine.room".equals(method)) return room(json);
            if ("engine.judge".equals(method)) return meridian.kernel.rust.RustCore.call("judge", json);
            if ("engine.tokens".equals(method)) return tokens(json);
            if ("engine.learn".equals(method)) return learn(json);
            if ("engine.pulse".equals(method)) return pulse(json);
            if ("engine.pack".equals(method)) return packOp(json);
            return no("unknown method " + method);
        } catch (RuntimeException e) {
            return no(e.getMessage() == null ? "could not answer" : e.getMessage());
        }
    }

    @SuppressWarnings("unchecked")
    static String speed(String json) {
        Map<String, Object> a = obj(json);
        Map<String, Object> model = a.get("model") instanceof Map ? (Map<String, Object>) a.get("model") : null;
        Speed.Phone ph = new Speed.Phone();
        Object models = a.get("models");
        if (models instanceof List) for (Object x : (List<Object>) models) if (x instanceof Map) ph.models.add((Map<String, Object>) x);
        if (ph.models.isEmpty() && model != null) ph.models.add(model);
        Object fits = a.get("fits");
        if (fits instanceof List) for (Object x : (List<Object>) fits) if (x instanceof Map) ph.fits.add((Map<String, Object>) x);
        if (a.get("autotune") instanceof Map) ph.autotune = (Map<String, Object>) a.get("autotune");
        ph.dir = a.get("dir");
        ph.params = m -> m.get("paramsB") instanceof Number ? ((Number) m.get("paramsB")).doubleValue() : 0;
        String backend = a.get("backend") instanceof String && !((String) a.get("backend")).isEmpty() ? (String) a.get("backend") : null;
        double ngl = a.get("ngl") instanceof Number ? ((Number) a.get("ngl")).doubleValue() : 0;
        if ("bytes".equals(a.get("op"))) {
            if (model == null) return no("no model");
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("bytes", Speed.bytesPerToken(model, ph.params.applyAsDouble(model)));
            return Json.json(o);
        }
        Speed.Prediction p = Speed.predict(model, backend, ngl, ph);
        if (p == null) return no("no prediction");
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("tg", p.tg); o.put("measured", p.measured); o.put("basis", p.basis); o.put("backend", p.backend);
        return Json.json(o);
    }

    @SuppressWarnings("unchecked")
    static String fit(String json) {
        Map<String, Object> a = obj(json);
        List<Map<String, Object>> messages = new ArrayList<>();
        Object raw = a.get("messages");
        if (raw instanceof List) for (Object x : (List<Object>) raw) if (x instanceof Map) messages.add(new LinkedHashMap<>((Map<String, Object>) x));
        double ctx = a.get("ctx") instanceof Number ? ((Number) a.get("ctx")).doubleValue() : 0;
        Double overhead = a.get("overhead") instanceof Number ? ((Number) a.get("overhead")).doubleValue() : null;
        Context.Fit f = Context.fit(messages, ctx, a.get("n"), overhead);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("est", f.est); o.put("room", f.room); o.put("ctx", f.ctx); o.put("reply", f.reply); o.put("cut", f.cut);
        o.put("messages", messages);
        return Json.json(o);
    }

    /** the model and its settings as engine.memory and engine.room name them; freeBytes: the RAM free now, for the one Fit */
    @SuppressWarnings("unchecked")
    private static Fit.Request request(Map<String, Object> a) {
        Memory.Model m = new Memory.Model();
        m.bytes = num(a.get("bytes")); m.params = num(a.get("params")); m.mtp = a.get("mtp") instanceof Number ? num(a.get("mtp")) : Double.NaN;
        m.meta = meta(a.get("meta"));
        Memory.Run r = new Memory.Run();
        r.ctx = num(a.get("ctx")); r.ctk = a.get("ctk") instanceof String && !((String) a.get("ctk")).isEmpty() ? (String) a.get("ctk") : "f16";
        r.spec = a.get("spec") instanceof String ? (String) a.get("spec") : "auto";
        r.mmapOff = Boolean.TRUE.equals(a.get("mmapOff")); r.mlockOn = Boolean.TRUE.equals(a.get("mlockOn"));
        if (a.get("bytesPerToken") instanceof Number) r.bytesPerToken = num(a.get("bytesPerToken"));
        if (a.get("draft") instanceof Map) {
            Map<String, Object> d = (Map<String, Object>) a.get("draft");
            Memory.Model draft = new Memory.Model(); draft.bytes = num(d.get("bytes")); draft.params = num(d.get("params")); draft.meta = meta(d.get("meta"));
            r.draft = draft;
        }
        Fit.Request q = new Fit.Request();
        q.model = m; q.run = r;
        q.gpuShare = a.get("gpuShare") instanceof Number ? num(a.get("gpuShare")) : 0;
        q.cpuMoe = Boolean.TRUE.equals(a.get("cpuMoe"));
        if (num(a.get("virtualFreeBytes")) > 0) q.policy.virtual((long) (num(a.get("virtualFreeBytes")) / 1048576));
        q.availMb = num(a.get("freeBytes")) > 0 ? (long) (num(a.get("freeBytes")) / 1048576) : -1;
        return q;
    }
    /** the one Fit's word; a model whose header was not read is judged by its size, with the same rule, and says so */
    private static Fit.Status judge(Fit.Request q, Fit.Result f) {
        if (!"NO_HEADER".equals(f.reason)) return f.status;
        double need = Memory.estimate(q.model, q.run).need;
        return Double.isNaN(need) || Double.isInfinite(need) ? Fit.Status.UNKNOWN : Fit.status((long) Math.ceil(need / 1048576), q.policy.marginMb, q.policy.capMb, q.availMb);
    }

    /** the largest context that fits, at least the one set now, and the KV cache type it fits with: {ctx (0: none fits, or
     *  nobody can tell), ctk, status}. The cache is halved to q8_0 only when lower is true (the owner left the type to us
     *  and flash attention is not off) and the context set now does not fit without that. */
    static String room(String json) {
        Map<String, Object> a = obj(json);
        Fit.Request q = request(a);
        int now = Math.max(512, (int) num(a.get("ctx"))), max = num(a.get("trainCtx")) > 0 ? (int) num(a.get("trainCtx")) : 32768;
        java.util.function.Function<Integer, Fit.Result> at = c -> { q.run.ctx = c; return Fit.evaluate(q); };
        String ctk = q.run.ctk;
        if (Boolean.TRUE.equals(a.get("lower")) && "f16".equals(ctk)) {
            Fit.Status full = at.apply(now).status;
            q.run.ctk = "q8_0";
            /* only when it helps: from too big to tight, or from tight to a fit */
            if (full != Fit.Status.UNKNOWN && at.apply(now).status.ordinal() < full.ordinal()) ctk = "q8_0"; else q.run.ctk = ctk;
        }
        Room.Pick p = Room.largest(now, Math.max(now, Math.min(max, Room.MAX)), at);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("ok", true); o.put("ctx", p.ctx); o.put("ctk", ctk); o.put("status", p.fit == null ? "UNKNOWN" : p.fit.status.name()); o.put("why", p.fit == null ? "" : p.fit.why);
        return Json.json(o);
    }

    static String memory(String json) {
        Fit.Request q = request(obj(json));
        Memory.Estimate e = Memory.estimate(q.model, q.run);
        Map<String, Object> o = new LinkedHashMap<>();
        if (q.availMb >= 0) { Fit.Result f = Fit.evaluate(q); o.put("status", judge(q, f).name()); o.put("realMb", f.needMb); }
        o.put("need", e.need); o.put("stream", e.stream); o.put("kv", e.kv); o.put("rec", e.rec); o.put("spec", e.spec); o.put("exact", e.exact);
        return Json.json(o);
    }

    static String tokens(String json) {
        Map<String, Object> a = obj(json);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("tokens", Context.tokens(num(a.get("chars"))));
        return Json.json(o);
    }

    static String learn(String json) {
        LearnGate.Decision d = LearnGate.check(json == null ? "" : json);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("allow", d.allow); o.put("reason", d.reason); o.put("domains", d.independentDomains);
        return Json.json(o);
    }

    static String pulse(String json) {
        Map<String, Object> a = obj(json);
        String runs = a.get("runs") instanceof String ? (String) a.get("runs") : "";
        long every = a.get("everyMin") instanceof Number ? ((Number) a.get("everyMin")).longValue() : 0;
        long now = a.get("now") instanceof Number ? ((Number) a.get("now")).longValue() : 0;
        long up = a.get("upMs") instanceof Number ? ((Number) a.get("upMs")).longValue() : 0;
        Pulse.Beat beat = a.get("beat") instanceof Map ? Pulse.parse(Json.json(a.get("beat"))) : null;
        Pulse.State state = Pulse.judge(runs, every, beat, now, up);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("state", state.name());
        o.put("sentence", Pulse.sentence(state, a.get("name") instanceof String ? (String) a.get("name") : "", every, beat, now));
        return Json.json(o);
    }

    @SuppressWarnings("unchecked")
    static String packOp(String json) {
        Map<String, Object> a = obj(json);
        String op = a.get("op") instanceof String ? (String) a.get("op") : "";
        Pack p = pack();
        if ("size".equals(op)) {
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("size", Pack.sizeFor(num(a.get("b")), Boolean.TRUE.equals(a.get("tiny"))));
            return Json.json(o);
        }
        if ("agent".equals(op)) return Json.json(Map.of("text", p.agentText(str(a.get("app")), str(a.get("size")))));
        if ("prefix".equals(op)) return Json.json(Map.of("text", p.prefixFor(str(a.get("app")))));
        if ("task".equals(op)) return Json.json(Map.of("task", model().isTask(str(a.get("q")))));
        if ("compact".equals(op)) {
            if (!(a.get("card") instanceof Map)) return no("no card");
            int chars = a.get("chars") instanceof Number ? ((Number) a.get("chars")).intValue() : 0;
            return Json.json(Map.of("text", ModelContext.compact((Map<String, Object>) a.get("card"), chars)));
        }
        if ("label".equals(op)) {
            if (!(a.get("card") instanceof Map)) return no("no card");
            return Json.json(Map.of("text", ModelContext.label((Map<String, Object>) a.get("card"))));
        }
        if ("route".equals(op)) {
            String app = a.get("app") instanceof String && !((String) a.get("app")).isEmpty() ? (String) a.get("app") : null;
            return Json.json(Map.of("helper", found().route(str(a.get("q")), app)));
        }
        ModelContext.Options o = options(a);
        ModelContext.Context c;
        if ("fused".equals(op)) c = model().fused(str(a.get("q")), num(a.get("modelB")), o, vectors(a.get("vector")));
        else if ("also".equals(op)) return Json.json(Map.of("ids", FindTune.also(found(), str(a.get("q")), o.app)));
        else if ("search".equals(op)) return Json.json(Map.of("hits", hits(found().search(str(a.get("q")), searchOptions(a)))));
        else c = model().forModel(str(a.get("q")), num(a.get("modelB")), o);
        return Json.json(context(c));
    }

    static Map<String, Object> context(ModelContext.Context c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("used", c.used); m.put("statuses", c.statuses); m.put("noCard", c.noCard); m.put("helper", c.helper == null ? "" : c.helper); m.put("text", c.text == null ? "" : c.text);
        return m;
    }

    static List<Map<String, Object>> hits(List<Search.Hit> hits) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Search.Hit h : hits) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", h.id()); m.put("score", h.score); m.put("cover", h.cover); m.put("rank", h.rank); m.put("ref", h.ref);
            out.add(m);
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    static List<Search.Hit> vectors(Object raw) {
        if (!(raw instanceof List)) return null;
        List<Search.Hit> out = new ArrayList<>();
        for (Object x : (List<Object>) raw) {
            if (!(x instanceof Map)) continue;
            Map<String, Object> m = (Map<String, Object>) x;
            Search.Hit h = FindTune.hit(found(), str(m.get("id")), num(m.get("cosine")), m.get("rerank") instanceof Number ? num(m.get("rerank")) : Double.NaN);
            if (h == null) continue;
            out.add(h);
        }
        return out;
    }

    static ModelContext.Options options(Map<String, Object> a) {
        ModelContext.Options o = new ModelContext.Options();
        o.near = bars.near; o.yes = bars.yes;
        if (a.get("k") instanceof Number) o.k = ((Number) a.get("k")).intValue();
        if (a.get("chars") instanceof Number) o.chars = ((Number) a.get("chars")).intValue();
        if (a.get("minScore") instanceof Number) o.minScore = num(a.get("minScore"));
        if (a.get("minCover") instanceof Number) o.minCover = num(a.get("minCover"));
        o.app = str(a.get("app")); o.helper = a.get("helper") instanceof String ? (String) a.get("helper") : null;
        if (Boolean.FALSE.equals(a.get("methods"))) o.methods = false;
        if (Boolean.FALSE.equals(a.get("split"))) o.split = false;
        if (Boolean.FALSE.equals(a.get("brief"))) o.brief = false;
        return o;
    }

    @SuppressWarnings("unchecked")
    static Search.Options searchOptions(Map<String, Object> a) {
        Search.Options o = new Search.Options();
        if (a.get("kinds") instanceof List) {
            List<String> k = new ArrayList<>();
            for (Object x : (List<Object>) a.get("kinds")) if (x instanceof String) k.add((String) x);
            o.kinds = k;
        }
        if (a.get("k") instanceof Number) o.k = ((Number) a.get("k")).intValue();
        if (a.get("minScore") instanceof Number) o.minScore = num(a.get("minScore"));
        if (a.get("minCover") instanceof Number) o.minCover = num(a.get("minCover"));
        if (a.get("rel") instanceof Number && num(a.get("rel")) != 0) o.rel = num(a.get("rel"));
        o.app = a.get("app") instanceof String ? (String) a.get("app") : null;
        o.helper = a.get("helper") instanceof String ? (String) a.get("helper") : null;
        if (Boolean.FALSE.equals(a.get("ids"))) o.ids = false;
        if (a.get("area") instanceof String && !((String) a.get("area")).isEmpty()) o.area = (String) a.get("area");
        if (a.get("status") instanceof List) {
            List<String> st = new ArrayList<>();
            for (Object x : (List<Object>) a.get("status")) if (x instanceof String) st.add((String) x);
            if (!st.isEmpty()) o.status = st;
        }
        return o;
    }

    static Gguf.Meta meta(Object o) {
        if (!(o instanceof Map)) return null;
        @SuppressWarnings("unchecked") Map<String, Object> m = (Map<String, Object>) o;
        Gguf.Meta g = new Gguf.Meta();
        g.sizeLabel = m.get("sizeLabel") instanceof String ? (String) m.get("sizeLabel") : "";
        g.fname = "";
        for (java.lang.reflect.Field f : Gguf.Meta.class.getFields()) if (f.getType() == double.class && m.get(f.getName()) instanceof Number)
            try { f.setDouble(g, ((Number) m.get(f.getName())).doubleValue()); } catch (IllegalAccessException e) { throw new IllegalStateException(e); }
        return g;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> obj(String json) {
        if (json == null || json.isEmpty()) return new LinkedHashMap<>();
        Object o = Json.parse(json);
        if (!(o instanceof Map)) throw new IllegalArgumentException("arguments are a JSON object");
        return (Map<String, Object>) o;
    }
    static double num(Object o) { return o instanceof Number ? ((Number) o).doubleValue() : 0; }
    static String str(Object o) { return o instanceof String ? (String) o : ""; }
    static String no(String why) { Map<String, Object> m = new LinkedHashMap<>(); m.put("ok", false); m.put("why", why == null ? "" : why); return Json.json(m); }
}
