package meridian.kernel.bandit;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/** One Arm per action and context bucket ("template-7|python:ImportError"). */
public final class Ranker {
    private final Map<String, Arm> arms = new HashMap<>();
    private final double lambda;

    public Ranker(double lambda) { this.lambda = lambda; }

    public Arm arm(String action, String ctx) { return arms.computeIfAbsent(key(action, ctx), k -> new Arm(lambda)); }
    public void update(String action, String ctx, double reward) { arm(action, ctx).update(reward); }

    /** Thompson sampling: the candidate whose sampled success is highest. Explores what is uncertain, exploits what works. */
    public String choose(Collection<String> candidates, String ctx, Random rnd) {
        String best = null; double top = -1;
        for (String a : candidates) {
            double s = arm(a, ctx).sample(rnd);
            if (s > top) { top = s; best = a; }
        }
        return best;
    }

    /** Candidates by believed success, best first (for showing a list; choose() is for acting). */
    public List<String> rank(Collection<String> candidates, String ctx) {
        List<String> out = new ArrayList<>(candidates);
        out.sort((a, b) -> Double.compare(arm(b, ctx).mean(), arm(a, ctx).mean()));
        return out;
    }

    public Map<String, Arm> arms() { return arms; }

    static String key(String action, String ctx) { return action + "|" + (ctx == null ? "" : ctx); }
}
