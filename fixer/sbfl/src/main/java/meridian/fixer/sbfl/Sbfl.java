package meridian.fixer.sbfl;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import meridian.kernel.jscompat.Js;

/**
 * Spectrum-based fault localization: a line run by many failing runs and few passing ones is suspicious. From Parallel's
 * meridian-struct.js (ochiai) and meridian-repair.js (applyOchiai).
 *   Ochiai(line) = failed(line) / sqrt(totalFailed * (failed(line) + passed(line))), 0 when nothing failed there; 4 places
 *   a location the error points to keeps its weight w and gains w * Ochiai: w * (1 + Ochiai), best first
 * Abreu, Zoeteweij, van Gemund, "On the Accuracy of Spectrum-based Fault Localization" (TAIC PART 2007).
 */
public final class Sbfl {
    private Sbfl() { }

    public static double ochiai(int lineFailed, int linePassed, int totalFailed) {
        if (totalFailed <= 0 || lineFailed <= 0) return 0;
        lineFailed = Math.min(lineFailed, totalFailed); linePassed = Math.max(0, linePassed);        /* counts that cannot be are read as the nearest that can */
        return Js.toFixed(lineFailed / Math.sqrt((double) totalFailed * (lineFailed + linePassed)), 4);
    }

    /** a place the error points to and how much it is suspected */
    public static final class Location {
        public final String file; public final int line; public final double w;
        public Location(String file, int line, double w) { this.file = file; this.line = line; this.w = w; }
        @Override public String toString() { return file + ":" + line + " " + w; }
    }

    /** the locations reweighed by the coverage of failing and passing runs ("file:line" -> runs); none failed: unchanged */
    public static List<Location> rerank(List<Location> ranked, Map<String, Integer> failed, Map<String, Integer> passed, int totalFailed) {
        if (totalFailed == 0) return ranked;
        List<Location> out = new ArrayList<>();
        for (Location h : ranked) {
            String k = h.file + ":" + h.line;
            int f = failed == null ? 0 : failed.getOrDefault(k, 0), p = passed == null ? 0 : passed.getOrDefault(k, 0);
            out.add(new Location(h.file, h.line, h.w * (1 + ochiai(f, p, totalFailed))));
        }
        out.sort((a, b) -> Double.compare(b.w, a.w));
        return out;
    }
}
