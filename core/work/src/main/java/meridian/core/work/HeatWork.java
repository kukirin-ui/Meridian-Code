package meridian.core.work;

/**
 * Which heavy work a job belongs to, so Heat Guard can hold it by the owner's own limit for that work (the ids of
 * hardware/memory-guard Heat.Work). The long task an app told Core about (front/steps: "Coder: a snake game") says it best;
 * without one it is what the job itself is.
 */
public final class HeatWork {
    private HeatWork() { }

    /** task: the app's long task, "" for none; job: "models" for a model request, "tests" or "jobs" for a heavy Termux job, "" for a small one. "": never held */
    public static String of(String task, String job) {
        String t = task == null ? "" : task, j = job == null ? "" : job;
        boolean model = "models".equals(j);
        if (t.startsWith("Media")) return "media";   /* its heat is in Termux and in the models alike */
        /* a small command is also what the page itself reads with: only the model and the heavy jobs of these wait */
        if (j.isEmpty()) return "";
        if (t.startsWith("Coder") || t.startsWith("Code on request")) return "coder";
        if (t.startsWith("Fixer") || t.startsWith("Auto feed")) return "fixer";
        if (t.startsWith("Benchmark") || t.startsWith("Speed test") || t.startsWith("Lab")) return "tests";
        return model ? "models" : j;
    }
}
