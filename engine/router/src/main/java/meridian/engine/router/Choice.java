package meridian.engine.router;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Which of the running models gets a job: the one place that decides (Router.resolve asks it, for every app). It orders the
 * ports of a job's chain that answer now and starts or stops nothing: a model that is not running is not a candidate,
 * because loading one costs minutes and heat.
 *   1. the port already picked for the job (the owner's choice, or models.choose's own answer coming back) goes first
 *   2. a model that cannot do it is out: no pictures for a job with a picture, a context shorter than the prompt while
 *      another running model's is long enough
 *   3. until the model the table puts first has LEARN judged results for this kind of job, the table's order stands
 *   4. then the better proven one goes first: the record's own Thompson sample of each (Core's kernel, mind.rank's), and
 *      between two whose results are as good, the faster one
 * A model with fewer than LEARN results is never sampled: it counts for its mean, at most one half (nothing known), so it
 * moves up only when the proven one does badly. Most answers are never judged, and with sparse feedback plain bandits ended
 * just below always taking the best fixed model (OrcaRouter, arXiv 2605.30736: LinUCB 69.81, Thompson 70.00, fixed 70.31).
 */
public final class Choice {
    /** results until the order is learned: the same as knowledge.choose (library/mind meridian-mind.js LEARN) */
    public static final int LEARN = 6;
    /** two measured means closer than this are as good as each other: then speed decides */
    public static final double SAME = 0.05;

    /** what runs on a port: its model's file name, its context (0: unknown), whether it sees pictures (null: it does not say) */
    public static final class Seat {
        public final int port, ctx; public final String model; public final Boolean vision;
        public Seat(int port, String model, int ctx, Boolean vision) { this.port = port; this.model = model == null ? "" : model; this.ctx = ctx; this.vision = vision; }
    }
    /** one model's judged results for one kind of job. results: how many still count (old ones count less); sample: one
     *  Thompson draw; jobs and passed: the plain counts for the owner's sentence */
    public static final class Score {
        public final double results, sample, mean; public final int jobs, passed;
        public Score(double results, double sample, double mean, int jobs, int passed) { this.results = results; this.sample = sample; this.mean = mean; this.jobs = jobs; this.passed = passed; }
        boolean proven() { return results >= LEARN; }
        double weight() { return proven() ? sample : Math.min(0.5, mean); }
    }
    /** asks a running server what it is (llama-server's /props) */
    public interface Seats { Seat look(int port); }
    /** the measured record: every model judged at this kind of job, by key(model); tps: tokens a second measured on that port, 0 unknown */
    public interface Record { Map<String, Score> of(String measure); double tps(int port, String model); }

    private static final Score NOTHING = new Score(0, 0.5, 0.5, 0, 0);

    final int pick; final boolean image; final double tokens; final Seats seats; final Record record;

    /** pick: the port decided before (0: none); image: the job carries a picture; tokens: the prompt's length (0: unknown) */
    public Choice(int pick, boolean image, double tokens, Seats seats, Record record) {
        this.pick = pick; this.image = image; this.tokens = tokens; this.seats = seats; this.record = record;
    }

    /** a model's name as the record compares it: the file's name without its folder and ending, lower case, at most 64 */
    public static String key(String model) {
        String k = name(model).toLowerCase(Locale.ROOT).replace(' ', '-');
        return k.length() > 64 ? k.substring(0, 64) : k;
    }
    /** a model's name as the owner reads it */
    public static String name(String model) {
        String n = model == null ? "" : model.trim();
        n = n.substring(n.lastIndexOf('/') + 1);
        return n.replaceFirst("(?i)\\.(gguf|litertlm)$", "");
    }

    /** the answer: the ports in the order to try, the one that won and why, what was left out, and none: something runs, but nothing
     *  that runs can do the job (nothing is started for it either) */
    static final class Order {
        final int[] ports; final int won; final String why; final List<String> out; final boolean none;
        Order(int[] ports, int won, String why, List<String> out, boolean none) { this.ports = ports; this.won = won; this.why = why; this.out = out; this.none = none; }
    }

    /** how hard the message is, 1 to 4 (engine.weigh, native/learning difficulty); 0: nobody weighed it */
    private int need;
    public Choice weighed(int need) { this.need = need; return this; }
    private static final java.util.regex.Pattern SIZE = java.util.regex.Pattern.compile("(?i)(?<![a-z0-9.])(\\d{1,3}(?:[._]\\d{1,2})?)b(?![a-z0-9])");
    /** billions of parameters as the file's name says ("Qwen3.5-4B-Q4_K_M"), 0 when it does not */
    static double size(String model) { java.util.regex.Matcher m = SIZE.matcher(name(model)); return m.find() ? Double.parseDouble(m.group(1).replace('_', '.')) : 0; }
    /** the ports of order whose model is bigger than the one on port, the next bigger one first; a model whose name does not say its size is none of them */
    static int[] stronger(int[] order, int port, Seats seats, double tokens) {
        Seat me = seats.look(port); double mine = me == null ? 0 : size(me.model);
        if (mine <= 0) return new int[0];
        List<Seat> up = new ArrayList<>();
        for (int p : order) { Seat s = p == port ? null : seats.look(p); if (s != null && size(s.model) > mine && (s.ctx <= 0 || tokens <= s.ctx)) up.add(s); }
        up.sort((a, b) -> Double.compare(size(a.model), size(b.model)));
        return up.stream().mapToInt(s -> s.port).toArray();
    }
    /** the hardest message a model of this size is asked first for (the same steps as Chat's defaultJobs) */
    static int strong(double size) { return size <= 1 ? 1 : size <= 2.5 ? 2 : size <= 6 ? 3 : 4; }

    private Map<String, Score> all;
    /** is there anything to choose by: a pick, a need, or a judged result for this kind of job. If not, the servers are
     *  asked nothing more than before */
    boolean matters(Table.Job job) {
        all = record == null ? Map.of() : record.of(job.measure);
        return pick != 0 || image || tokens > 0 || need > 0 || !all.isEmpty();
    }

    /** after matters(). up: the job's ports that answer now and are free, in the table's order */
    Order order(Table.Job job, List<Integer> up) {
        List<String> out = new ArrayList<>();
        if (up.isEmpty()) return new Order(job.ports, 0, "", out, false);
        Map<Integer, Seat> is = new HashMap<>();
        for (int p : up) { Seat s = seats == null ? null : seats.look(p); is.put(p, s == null ? new Seat(p, "", 0, null) : s); }
        boolean fits = false;
        for (Seat s : is.values()) if (s.ctx <= 0 || tokens <= s.ctx) fits = true;
        List<Integer> can = new ArrayList<>();
        for (int p : up) {
            Seat s = is.get(p);
            if (image && Boolean.FALSE.equals(s.vision)) out.add(p + " cannot see pictures");
            /* the prompt's length is an estimate: when it fits nowhere, the server says so itself, as before */
            else if (fits && s.ctx > 0 && tokens > s.ctx) out.add(p + " context too small");
            else can.add(p);
        }
        if (can.isEmpty()) return new Order(new int[0], 0, "", out, true);

        Map<Integer, Score> score = new HashMap<>();
        for (int p : can) { Score s = all.get(key(is.get(p).model)); score.put(p, s == null ? NOTHING : s); }
        List<Integer> first = new ArrayList<>(can); String faster = "", weighed = "";
        if (can.contains(pick)) { first.remove((Integer) pick); first.add(0, pick); }
        else if (score.get(can.get(0)).proven()) {
            first.sort((a, b) -> Double.compare(score.get(b).weight(), score.get(a).weight()));   /* stable: a tie keeps the table's order */
            int best = first.get(0), fast = best; double top = record.tps(best, is.get(best).model);
            if (score.get(best).proven() && top > 0) for (int p : first) {
                double t = record.tps(p, is.get(p).model);
                if (score.get(p).proven() && t > top && Math.abs(score.get(p).mean - score.get(best).mean) < SAME) { fast = p; top = t; }
            }
            if (fast != best) {
                first.remove((Integer) fast); first.add(0, fast);
                faster = String.format(Locale.ROOT, ", as good as %s and faster (%.1f tokens a second)", name(is.get(best).model), top);
            }
        }
        /* no results yet: the smallest running model that is strong enough for this message, the biggest one when none is. Only when
           every name says its size: a guess would be worse than the table's order */
        else if (need > 0 && can.size() > 1 && can.stream().allMatch(p -> size(is.get(p).model) > 0)) {
            first.sort((a, b) -> {
                double x = size(is.get(a).model), y = size(is.get(b).model); boolean s = strong(x) >= need, t = strong(y) >= need;
                return s != t ? (s ? -1 : 1) : s ? Double.compare(x, y) : Double.compare(y, x);
            });
            if (!first.get(0).equals(can.get(0))) weighed = name(is.get(first.get(0)).model) + (need <= 2 ? ": enough for a quick question" : ": a hard message, the stronger model");
        }
        /* what does not answer now keeps its place in the table's order, after what does */
        List<Integer> ports = new ArrayList<>();
        boolean same = first.equals(can);
        if (!same) ports.addAll(first);
        for (int p : job.ports) if (!ports.contains(p) && (!up.contains(p) || can.contains(p))) ports.add(p);
        int[] o = new int[ports.size()]; for (int i = 0; i < o.length; i++) o[i] = ports.get(i);
        int won = first.get(0);
        return new Order(o, won, score.get(won).proven() ? said(is.get(won).model, job.measure, score.get(won)) + faster : weighed, out, false);
    }

    /** one plain sentence: "Qwen3.5-4B-Q4_K_M: 14 of 18 code jobs passed" */
    static String said(String model, String measure, Score s) {
        return name(model) + ": " + (s.jobs > 0 ? s.passed + " of " + s.jobs + " " + measure + " jobs passed"
            : Math.round(s.mean * 100) + "% in this phone's " + measure + " tests");
    }
}
