package meridian.core.work;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Random;

import meridian.engine.memory.Context;
import meridian.engine.router.Choice;
import meridian.kernel.json.Json;
import meridian.library.mind.Mind;

/**
 * What the router's Choice is told about the running models, as plain Java: what a server says it is (its /props), what a
 * request needs (a picture, a long prompt) and Core's one record of how each model did (library/mind Mind.models).
 */
public final class ModelFacts {
    private ModelFacts() { }

    /** a prompt shorter than this fits every port's context: the servers are not asked for it */
    static final double SHORT = 2048;

    /** tokens a second as measured on this phone for a model on a port, 0 when it never was (engine/proven-settings) */
    public interface Speed { double of(int port, String model); }

    /** a server's /props: llama-server gives model_path, default_generation_settings.n_ctx and modalities.vision
     *  (github.com/ggml-org/llama.cpp tools/server/README.md), our LiteRT server model and n_ctx. Not JSON: nothing is known */
    public static Choice.Seat seat(int port, String props) {
        Map<?, ?> o; try { o = map(Json.parse(props == null || props.isEmpty() ? "{}" : props)); } catch (IllegalArgumentException e) { o = Map.of(); /* the read limit cut it, or it is no llama-server */ }
        Object model = o.get("model_path") != null ? o.get("model_path") : o.get("model"), ctx = map(o.get("default_generation_settings")).get("n_ctx"), see = map(o.get("modalities")).get("vision");
        if (ctx == null) ctx = o.get("n_ctx");
        /* our LiteRT server takes text only (engine/start-port litert-server.py) */
        Boolean vision = see instanceof Boolean ? (Boolean) see : "litert-lm".equals(o.get("engine")) ? Boolean.FALSE : null;
        return new Choice.Seat(port, model instanceof String ? (String) model : "", ctx instanceof Number ? ((Number) ctx).intValue() : 0, vision);
    }
    private static Map<?, ?> map(Object o) { return o instanceof Map ? (Map<?, ?>) o : Map.of(); }

    /** does the request carry a picture */
    public static boolean image(String body) { return body != null && body.contains("\"image_url\""); }
    /** the prompt's length in tokens as the family estimates it (engine/fit); 0: short, or a picture's bytes, which are not text */
    public static double tokens(String body) { return body == null || image(body) ? 0 : tokens(body.length()); }
    public static double tokens(int chars) { double t = Context.tokens(chars); return t > SHORT ? t : 0; }

    /** the kinds of work that are talk or reading, where the message itself says how strong a model it needs. The Fixer's, the
     *  Coder's and the media jobs are not weighed: they name their model by its role */
    static final java.util.Set<String> TALK = java.util.Set.of("chat", "aurora", "read", "research");
    /** how hard the newest message of a request is, 1 to 4 (native/learning difficulty); 0: not weighed */
    public static int need(String measure, String body) { return TALK.contains(measure) ? needOf(measure, newest(body)) : 0; }
    /** the newest message of the owner in a request, "" when there is none in words */
    private static String newest(String body) {
        Object list; try { list = map(Json.parse(body == null ? "{}" : body)).get("messages"); } catch (IllegalArgumentException e) { return ""; }
        if (!(list instanceof java.util.List)) return "";
        java.util.List<?> l = (java.util.List<?>) list;
        for (int i = l.size() - 1; i >= 0; i--) {
            Map<?, ?> m = map(l.get(i));
            if ("user".equals(m.get("role"))) return m.get("content") instanceof String ? (String) m.get("content") : "";
        }
        return "";
    }
    /** why a talk or reading job's whole answer is none (native/learning answer), "" when it is one or nobody can say */
    public static String weak(String measure, int need, String body, String answer) {
        if (!TALK.contains(measure)) return "";
        Object choices; try { choices = map(Json.parse(answer)).get("choices"); } catch (IllegalArgumentException e) { return ""; }
        if (!(choices instanceof java.util.List) || ((java.util.List<?>) choices).isEmpty()) return "";
        Map<?, ?> m = map(map(((java.util.List<?>) choices).get(0)).get("message")); if (m.isEmpty()) return "";
        Object calls = m.get("tool_calls"), said = m.get("content");
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("question", newest(body)); q.put("reply", said instanceof String ? said : ""); q.put("need", (double) need);
        q.put("called", calls instanceof java.util.List && !((java.util.List<?>) calls).isEmpty());
        Object why = map(Json.parse(meridian.kernel.rust.RustCore.call("judge", Json.json(q)))).get("why");
        return why instanceof String ? (String) why : "";
    }
    public static int needOf(String measure, String text) {
        if (!TALK.contains(measure) || text == null || text.isBlank()) return 0;
        Object n = map(Json.parse(meridian.kernel.rust.RustCore.call("weigh", Json.json(Map.of("text", text.length() > 20000 ? text.substring(0, 20000) : text))))).get("need");
        return n instanceof Number ? ((Number) n).intValue() : 0;
    }

    /** Core's record, for one decision */
    public static Choice.Record record(Mind mind, Random rnd, Speed speed) {
        return new Choice.Record() {
            public Map<String, Choice.Score> of(String measure) {
                Map<String, Choice.Score> out = new LinkedHashMap<>();
                try {
                    for (Map.Entry<String, Map<String, Object>> e : mind.models(measure, Choice::key, rnd).entrySet()) {
                        Map<String, Object> r = e.getValue();
                        out.put(e.getKey(), new Choice.Score(num(r, "results"), num(r, "sample"), num(r, "mean"), (int) num(r, "jobs"), (int) num(r, "passed")));
                    }
                } catch (RuntimeException e) {   /* a record that cannot be read never stops a job: the table's order stands */
                    java.util.logging.Logger.getLogger("core.work").log(java.util.logging.Level.WARNING, "the model record was not read", e);
                    return Map.of();
                }
                return out;
            }
            public double tps(int port, String model) { return speed == null ? 0 : speed.of(port, model); }
        };
    }
    private static double num(Map<String, Object> r, String k) { return ((Number) r.get(k)).doubleValue(); }

    /** MiniCPM5 answers nonsense to some questions when it may not think ("What is 12 times 12?" gave one word for ever, with three engines and
     *  an intact file, 30 December; thinking, it said 144). So it always thinks, and gets the room for it. A request held to a grammar
     *  or to JSON stays as it is: thoughts would break its form */
    public static String suited(String body, String model) {
        if (body == null || model == null || !model.toLowerCase(java.util.Locale.ROOT).contains("minicpm5") || !body.contains("\"messages\"") || body.contains("\"grammar\"") || body.contains("\"response_format\"")) return body;
        String b = body.replaceAll("\"reasoning_effort\"\\s*:\\s*\"[a-z]*\"\\s*,?", "").replaceAll("\"enable_thinking\"\\s*:\\s*false", "\"enable_thinking\":true").replaceAll(",\\s*}", "}");
        if (!b.contains("\"enable_thinking\"")) b = b.replaceFirst("\\{", "{\"chat_template_kwargs\":{\"enable_thinking\":true},");
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"max_tokens\"\\s*:\\s*(\\d{1,6})").matcher(b);
        return m.find() ? b.substring(0, m.start(1)) + (Integer.parseInt(m.group(1)) + 600) + b.substring(m.end(1)) : b;
    }
}
