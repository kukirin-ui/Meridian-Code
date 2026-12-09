package meridian.voice.aurora;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Which sentences are said to Aurora (pure Java; AuralisWake uses it). The old AuralisAddress.kt. */
public final class AuralisAddress {
    private AuralisAddress() { }

    static final Set<String> FILLER = new HashSet<>(Arrays.asList("hey", "he", "hi", "ok", "okay"));

    public static int lev(String a, String b) {
        int[] d = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) d[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            int[] n = new int[b.length() + 1]; n[0] = i;
            for (int j = 1; j <= b.length(); j++) n[j] = Math.min(Math.min(d[j] + 1, n[j - 1] + 1), d[j - 1] + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1));
            d = n;
        }
        return d[b.length()];
    }

    static List<String> words(String t) {
        List<String> out = new ArrayList<>();
        for (String w : t.toLowerCase(Locale.ROOT).replace("'", "").split("[^a-z]+")) if (!w.isEmpty()) out.add(w);
        return out;
    }

    /** how close the sentence comes to "aurora": the nearest word, or two words heard as one ("a rora") */
    public static int near(String text) {
        List<String> w = words(text), c = new ArrayList<>(w);
        for (int i = 0; i + 1 < w.size(); i++) c.add(w.get(i) + w.get(i + 1));
        int best = 9;
        for (String x : c) if (x.length() >= 4) best = Math.min(best, lev(x, "aurora"));
        return best;
    }

    /** the sentence begins with her name (after hey / ok, if said): "Aurora, open gaming" */
    public static boolean begins(String text) {
        List<String> w = words(text);
        if (w.size() >= 2 && w.get(0).equals("o") && w.get(1).equals("k")) { List<String> x = new ArrayList<>(); x.add("ok"); x.addAll(w.subList(2, w.size())); w = x; }
        if (!w.isEmpty() && FILLER.contains(w.get(0))) w = w.subList(1, w.size());   /* "hey" is often written "he" */
        return !w.isEmpty() && w.get(0).length() >= 4 && lev(w.get(0), "aurora") <= 1;
    }

    /** only her name ("Aurora", "hey Aurora"): she answers, and the next sentence is for her */
    public static boolean alone(String text) {
        if (!begins(text)) return false;
        int n = 0; for (String w : words(text)) if (!FILLER.contains(w) && !w.equals("o") && !w.equals("k")) n++;
        return n == 1;
    }

    /**
     * Is a sentence (capture-lane times, ms) said to her? Push to talk; or it begins with her name; or the spotter heard her
     * name in it (or just before) and the recognizer heard a word close to it; or it starts within 8 s after her name said
     * alone. The recognizer's check is why a false wake is not acted on: its sentence holds no word close to "aurora".
     */
    public static boolean addressed(long wakeAt, long startMs, long endMs, long aloneEnd, String text, boolean ptt) {
        return ptt || begins(text) || (wakeAt >= 0 && wakeAt >= startMs - 1500 && wakeAt <= endMs && near(text) <= 2)
            || (aloneEnd >= 0 && startMs - aloneEnd >= 0 && startMs - aloneEnd <= 8000);
    }
}
