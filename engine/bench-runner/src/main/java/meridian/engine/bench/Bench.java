package meridian.engine.bench;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.engine.memory.Fit;
import meridian.engine.portpreset.Preset;
import meridian.library.mind.BuildCard;

/**
 * One measurement of one preset, from the decision to run it to the card that keeps the result.
 *   admit: a candidate runs only when its preset is right and the Fit says FIT (never TIGHT, NO_FIT or UNKNOWN: a bench
 *          must not be the thing that ends Termux), and only chat ports are measured so far.
 *   script/bench.sh runs it on the phone exactly as the port runs it (engine/start-port) and prints one last line
 *          (speeds and the server's memory; the phone's temperature is Core's reading, not the script's).
 *   card: that line, the preset and what is known about the phone become library/mind's BuildCard; a failed run too,
 *          with why (a configuration that fails is knowledge as well).
 * One at a time: two benches side by side share RAM and cores, and both numbers would be wrong.
 */
public final class Bench {
    private Bench() { }

    /** null when the candidate may run, else why not */
    public static String admit(Preset p, Fit.Result fit) {
        String bad = p.problem();
        if (bad != null) return "the preset is wrong: " + bad;
        if (!"chat".equals(p.role())) return "only chat ports are measured so far (" + p.role() + ")";
        if (fit == null) return "the Fit was not asked";
        if (fit.status != Fit.Status.FIT) return "the Fit says " + fit.status + ": " + fit.why;
        return null;
    }

    /** the Termux command for one measurement; the preset is written to presetPath first */
    public static String command(String presetPath) { return "sh \"${MERIDIAN_ENGINE:-$HOME/.meridian/engine}/bench-runner/script/bench.sh\" '" + presetPath.replace("'", "") + "'"; }

    /** what bench.sh's last line said */
    public static final class Measured {
        public final boolean ok; public final String why; public final double pp, tg; public final long anonMb, fileMb;
        Measured(boolean ok, String why, double pp, double tg, long anon, long file) { this.ok = ok; this.why = why; this.pp = pp; this.tg = tg; this.anonMb = anon; this.fileMb = file; }
    }
    static final Pattern RESULT = Pattern.compile("^RESULT (\\d+) pp=([0-9.]+) tg=([0-9.]+) anon=(\\d+) file=(\\d+)(?: temp=(?:[0-9.]+|-))?(?: pn=\\d+ peak=\\d+ draft=\\d+ acc=\\d+)?$");

    public static Measured parse(String out) {
        String[] lines = (out == null ? "" : out.trim()).split("\n"); String last = lines[lines.length - 1].trim();
        Matcher m = RESULT.matcher(last);
        if (!m.matches()) return new Measured(false, last.isEmpty() ? "no answer from the phone" : last, 0, 0, 0, 0);
        double pp = Double.parseDouble(m.group(2)), tg = Double.parseDouble(m.group(3));
        if (!(pp > 0 && tg > 0)) return new Measured(false, "no speed measured: " + last, 0, 0, 0, 0);
        return new Measured(true, "", pp, tg, Long.parseLong(m.group(4)), Long.parseLong(m.group(5)));
    }

    /** the card for Core's Mind: the preset as run, what was measured, the phone, the build and the Fit's estimate; the
     *  temperature is Core's reading when the run ended (hardware/system PhoneTlm, the CPU's; NaN when Core had none) */
    public static BuildCard card(Preset p, Measured r, long modelBytes, String build, String device, Fit.Result fit, double cpuTempC) {
        BuildCard c = new BuildCard();
        c.port = p.get("PORT"); c.role = p.role(); String model = p.get("MODEL"); c.model = model.substring(model.lastIndexOf('/') + 1); c.modelBytes = modelBytes;
        c.build = p.get("BUILD") + (build == null || build.isEmpty() ? "" : " " + build); c.device = device;
        c.ctx = p.get("CTX"); c.threads = p.get("THREADS"); c.cores = p.get("CORES"); c.ngl = p.get("NGL"); c.args = p.get("ARGS");
        c.ok = r.ok && r.anonMb > 0; c.why = r.ok && r.anonMb <= 0 ? "no RAM reading" : r.why;
        c.ppTps = r.pp; c.tgTps = r.tg; c.rssMb = r.anonMb; c.fitNeedMb = fit == null ? -1 : fit.needMb; c.tempC = cpuTempC;
        return c;
    }

    /** how far the Fit was from what the phone measured, in percent of the measurement (the Fit's calibration) */
    public static String fitError(BuildCard c) {
        if (!c.ok || c.fitNeedMb < 0) return "";
        return String.format(Locale.ROOT, "%+.0f%%", 100.0 * (c.fitNeedMb - c.rssMb) / c.rssMb);
    }
}
