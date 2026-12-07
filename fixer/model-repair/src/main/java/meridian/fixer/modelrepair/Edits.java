package meridian.fixer.modelrepair;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.Predicate;
import meridian.fixer.codeslice.CodeSlice;
import meridian.kernel.jscompat.Js;

/**
 * Edits back into the program: bottom-up, so earlier line numbers still hold, and only inside the lines the model was shown,
 * only in files that may change, never overlapping. Two small repairs before that: a region whose indentation the model
 * dropped gets it back, and a line just outside the region the model repeated comes off.
 */
public final class Edits {
    private Edits() { }

    /** what was applied and what refused, as "file a-b" */
    public static final class Result {
        public final List<String> applied = new ArrayList<>(), refused = new ArrayList<>();
    }

    private static String lead(String l) { int i = 0; while (i < l.length() && (l.charAt(i) == ' ' || l.charAt(i) == '\t')) i++; return l.substring(0, i); }
    private static boolean blank(String l) { return Js.trim(l).isEmpty(); }

    /** a region's edit tidied against the file: lost indentation back, a repeated neighbour line off */
    public static Reply.Edit tidy(Reply.Edit e, List<String> L) {
        if (e.a < 1 || e.b > L.size()) return e;
        List<String> orig = L.subList(e.a - 1, Math.max(e.a - 1, e.b)), lines = new ArrayList<>(e.lines);
        String o = null, n = null;
        for (String l : orig) if (!blank(l)) { o = l; break; }
        for (String l : lines) if (!blank(l)) { n = l; break; }
        if (o != null && n != null) {
            String oi = lead(o), ni = lead(n);
            if (ni.length() < oi.length() && oi.startsWith(ni)) { String add = oi.substring(ni.length()); for (int i = 0; i < lines.size(); i++) if (!blank(lines.get(i))) lines.set(i, add + lines.get(i)); }
        }
        String above = e.a - 2 >= 0 && e.a - 2 < L.size() ? L.get(e.a - 2) : null, below = e.b >= 0 && e.b < L.size() ? L.get(e.b) : null;
        String first = orig.isEmpty() ? "" : orig.get(0), last = orig.isEmpty() ? "" : orig.get(orig.size() - 1);
        if (lines.size() > 1 && above != null && !blank(above) && Js.trim(lines.get(0)).equals(Js.trim(above)) && !Js.trim(first).equals(Js.trim(above))) lines.remove(0);
        if (lines.size() > 1 && below != null && !blank(below) && Js.trim(lines.get(lines.size() - 1)).equals(Js.trim(below)) && !Js.trim(last).equals(Js.trim(below))) lines.remove(lines.size() - 1);
        return new Reply.Edit(e.file, e.a, e.b, lines);
    }

    /** a whole file keeps the file's own ending: the fence takes the last line break, which is not a change */
    public static Reply.Edit wholeEnd(Reply.Edit e, List<String> L) {
        List<String> lines = new ArrayList<>(e.lines);
        if (L.get(L.size() - 1).isEmpty() && (lines.isEmpty() || !lines.get(lines.size() - 1).isEmpty())) lines.add("");
        return new Reply.Edit(e.file, e.a, e.b, lines);
    }

    /** the edits into the files' lines (changed in place) */
    public static Result apply(List<List<String>> lines, List<String> paths, List<Reply.Edit> edits, CodeSlice.Slice sl, Predicate<String> ok) {
        Result r = new Result();
        for (int fi = 0; fi < paths.size(); fi++) {
            String path = paths.get(fi); List<String> L = lines.get(fi);
            List<Reply.Edit> mine = new ArrayList<>(); for (Reply.Edit e : edits) if (e.file.equals(path)) mine.add(e);
            Collections.sort(mine, (x, y) -> y.a - x.a);   /* stable, as JavaScript's sort */
            int lastA = Integer.MAX_VALUE;
            for (Reply.Edit e : mine) {
                if (!ok.test(e.file) || e.a < 1 || e.b < e.a - 1 || e.b > L.size() || e.b >= lastA || !shown(e, sl)) { r.refused.add(e.file + " " + e.a + "-" + e.b); continue; }
                List<String> tail = new ArrayList<>(L.subList(e.b, L.size()));
                while (L.size() > e.a - 1) L.remove(L.size() - 1);
                L.addAll(e.lines); L.addAll(tail);
                lastA = e.a; r.applied.add(e.file + " " + e.a + "-" + e.b);
            }
        }
        return r;
    }
    private static boolean shown(Reply.Edit e, CodeSlice.Slice sl) { for (CodeSlice.Seg s : sl.segs) if (s.file.equals(e.file) && e.a >= s.a - 2 && e.b <= s.b + 2) return true; return false; }
}
