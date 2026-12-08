package meridian.engine.speed;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;

/**
 * How fast a model will write on this phone before it is loaded (the old Chat speed-predict.js, after Magnitude's
 * performance estimate, Apache 2.0): writing a token is bound by the bytes it reads, so the phone's streaming speed is
 * measured (every speed it really showed, times that model's bytes per token; the median per backend) and any model's
 * speed is that figure over its own bytes per token. A mixture-of-experts model reads its shared weights and only the k
 * of E experts the router picks. Plain decode at a short context: prompt reading and speculative decoding are not in it.
 */
public final class Speed {
    private Speed() { }

    /** The parts of a model the prediction reads; params: its size in billions (Gguf.paramsOf), ngl: its GPU layers now. */
    public static double bytesPerToken(Map<String, Object> m, double params) {
        double b = m == null ? 0 : Js.number(m.get("bytes")); if (Double.isNaN(b)) b = 0;
        if (b == 0) return 0;
        Map<String, Object> mt = meta(m);
        double e = num(mt, "experts"), used = num(mt, "expertsUsed");
        if (e > 1 && used > 0 && used < e) {
            double p = params * 1e9, d = num(mt, "nEmb"), ef = truthyNum(mt, "expFfn") ? num(mt, "expFfn") : num(mt, "ffn"), l = num(mt, "layers");
            double share = t(p) && t(d) && t(ef) && t(l) ? Math.min(0.97, Math.max(0.3, 3 * d * ef * e * l / p)) : 0.9;
            return b * (1 - share) + b * share * (used / e);
        }
        Matcher a = Pattern.compile("(\\d+(?:\\.\\d+)?)B[-_ .]?A(\\d+(?:\\.\\d+)?)B", Pattern.CASE_INSENSITIVE).matcher((tr(m.get("name")) ? Js.string(m.get("name")) : "") + " " + (tr(m.get("file")) ? Js.string(m.get("file")) : ""));
        if (a.find() && Double.parseDouble(a.group(2)) < Double.parseDouble(a.group(1))) return b * Double.parseDouble(a.group(2)) / Double.parseDouble(a.group(1));
        return b;
    }
    @SuppressWarnings("unchecked")
    static Map<String, Object> meta(Map<String, Object> m) { Object x = m.get("meta"); return tr(x) && x instanceof Map ? (Map<String, Object>) x : Map.of(); }
    static double num(Map<String, Object> m, String k) { return Js.number(m.get(k)); }
    static boolean truthyNum(Map<String, Object> m, String k) { return Js.truthy(m.get(k)); }
    static boolean t(double x) { return x != 0 && !Double.isNaN(x); }
    static boolean tr(Object o) { return Js.truthy(o); }

    /** a measurement's backend from the words each source uses: cpu, gpu, hybrid or "" */
    public static String cls(Object s) {
        String x = (tr(s) ? Js.string(s) : "").toLowerCase(java.util.Locale.ROOT);
        if (Js.re("cpu\\s*\\+\\s*gpu|hybrid").matcher(x).find()) return "hybrid";
        if (Pattern.compile("vulkan|opencl|gpu|metal|cuda").matcher(x).find()) return "gpu";
        if (x.contains("cpu")) return "cpu";
        return "";
    }

    /** the backend a model runs on now: ngl its GPU layers (settings-to-flags), against its layers (32 when unknown) */
    public static String current(Map<String, Object> m, double ngl) {
        double l = tr(meta(m).get("layers")) ? Js.number(meta(m).get("layers")) : 32;
        return ngl == 0 ? "cpu" : ngl >= l ? "gpu" : "hybrid";
    }

    /** One speed this phone really showed. */
    public static final class Point {
        public final Map<String, Object> m; public final double tg, at; public final String backend, src;
        Point(Map<String, Object> m, double tg, String backend, double at, String src) { this.m = m; this.tg = tg; this.backend = backend; this.at = at; this.src = src; }
    }

    /** What the phone knows: its chat models, the speeds Auto-tweak last measured per model id, the fit tests kept, the models folder. */
    public static final class Phone {
        public List<Map<String, Object>> models = new ArrayList<>(), fits = new ArrayList<>();
        public Map<String, Object> autotune = Map.of();
        public Object dir;
        /** the size in billions of a model (Gguf.paramsOf), as the caller reads it */
        public java.util.function.ToDoubleFunction<Map<String, Object>> params = m -> 0;
        double bpt(Map<String, Object> m) { return bytesPerToken(m, params.applyAsDouble(m)); }
    }

    @SuppressWarnings("unchecked")
    public static List<Point> points(Phone ph) {
        List<Point> p = new ArrayList<>();
        for (Map<String, Object> m : ph.models) {
            if (embedding(m) || ph.bpt(m) == 0) continue;
            Object runs = m.get("benchRuns");
            if (runs instanceof List) for (Object o : (List<Object>) runs) {
                if (!(o instanceof Map)) continue; Map<String, Object> r = (Map<String, Object>) o;
                if (Js.number(r.get("tg")) > 0 && !"reader".equals(r.get("role")))
                    p.add(new Point(m, Js.number(r.get("tg")), cls("cpu".equals(r.get("mode")) ? "cpu" : "hybrid".equals(r.get("mode")) ? "hybrid" : tr(r.get("backend")) ? r.get("backend") : "gpu"), or0(r.get("at")), "speed test"));
            }
            Object a0 = ph.autotune.get(Js.string(m.get("id")));
            if (a0 instanceof Map) { Map<String, Object> a = (Map<String, Object>) a0; if (Js.number(a.get("tg")) > 0) p.add(new Point(m, Js.number(a.get("tg")), cls(a.get("label")), or0(a.get("at")), "Auto-tweak")); }
            for (Map<String, Object> r : ph.fits)
                if (Js.truthy(r.get("ok")) && Js.number(r.get("tg")) > 0 && path(m.get("file"), ph.dir).equals(r.get("file")))
                    p.add(new Point(m, Js.number(r.get("tg")), cls(r.get("backend")), date(r.get("date")), "fit test"));
        }
        p.removeIf(x -> x.backend.isEmpty());
        return p;
    }
    static double or0(Object o) { return Js.truthy(o) ? Js.number(o) : 0; }
    /** Date.parse of the fit test's day (toISOString().slice(0, 10)): midnight UTC; anything else 0 */
    static double date(Object d) {
        String s = tr(d) ? Js.string(d) : "";
        if (!s.matches("\\d{4}-\\d{2}-\\d{2}")) return 0;
        try { return LocalDate.parse(s).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(); } catch (RuntimeException e) { return 0; }
    }

    static double median(List<Double> a) {
        List<Double> s = new ArrayList<>(a); s.sort(Comparator.naturalOrder()); int n = s.size();
        return n == 0 ? 0 : n % 2 == 1 ? s.get((n - 1) / 2) : (s.get(n / 2 - 1) + s.get(n / 2)) / 2;
    }

    /** The phone's streaming speed on one backend (bytes/s): the newest point of each model, then the median; null for none. */
    public static final class Figure { public final double bps; public final List<Point> from; Figure(double bps, List<Point> from) { this.bps = bps; this.from = from; } }

    public static Figure figure(String backend, List<Point> p, Phone ph) {
        Map<Object, Point> best = new LinkedHashMap<>();
        for (Point x : p) { if (!x.backend.equals(backend)) continue; Object k = x.m.get("id"); Point b = best.get(k); if (b == null || x.at > b.at) best.put(k, x); }
        if (best.isEmpty()) return null;
        List<Double> v = new ArrayList<>(); List<Point> from = new ArrayList<>(best.values());
        for (Point x : from) v.add(x.tg * ph.bpt(x.m));
        return new Figure(median(v), from);
    }

    static final Map<String, String> NAME = Map.of("cpu", "CPU", "gpu", "GPU", "hybrid", "CPU+GPU");

    /** A model's speed: its own newest measurement on that backend, else predicted from the others; null when nothing to go on. */
    public static final class Prediction { public final double tg; public final boolean measured; public final String basis, backend; Prediction(double tg, boolean measured, String basis, String backend) { this.tg = tg; this.measured = measured; this.basis = basis; this.backend = backend; } }

    /** backend null: the one it runs on now (current) */
    public static Prediction predict(Map<String, Object> m, String backend, double ngl, Phone ph) {
        if (m == null || ph.bpt(m) == 0) return null;
        String be = backend != null && !backend.isEmpty() ? backend : current(m, ngl);
        List<Point> p = points(ph); Point own = null;
        for (Point x : p) if (Js.string(x.m.get("id")).equals(Js.string(m.get("id"))) && x.backend.equals(be) && (own == null || x.at > own.at)) own = x;
        if (own != null) return new Prediction(own.tg, true, "measured (" + own.src + ")", NAME.get(be));
        Figure f = figure(be, p, ph); if (f == null || f.bps == 0 || Double.isNaN(f.bps)) return null;
        List<String> others = new ArrayList<>(); for (Point x : f.from) others.add(Js.string(x.m.get("name")));
        return new Prediction(f.bps / ph.bpt(m), false, "predicted from " + String.join(" and ", others.subList(0, Math.min(2, others.size()))) + (others.size() > 2 ? " and " + (others.size() - 2) + " more" : "") + " measured on " + NAME.get(be), NAME.get(be));
    }

    /* its own helpers */

    /** embedding models and rerankers never chat, so their speeds are not a chat model's */
    static boolean embedding(Map<String, Object> m) {
        return Pattern.compile("(?i)embedding|rerank").matcher((tr(m.get("file")) ? Js.string(m.get("file")) : "") + " " + (tr(m.get("name")) ? Js.string(m.get("name")) : "")).find();
    }
    /** a model file's full path as a fit test keeps it: ~ is Termux's home, a bare name is in the models folder */
    static String path(Object f, Object dir) {
        String s = Js.trim(tr(f) ? Js.string(f) : "").replaceFirst("^~(?=/|\\z)", "/data/data/com.termux/files/home");
        return s.startsWith("/") ? s : (tr(dir) ? Js.string(dir) : "").replaceFirst("/+\\z", "") + "/" + s;
    }
}
