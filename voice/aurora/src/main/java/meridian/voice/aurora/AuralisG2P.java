package meridian.voice.aurora;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.IntUnaryOperator;

/**
 * How a word could be said, in Kokoro's sounds, by the spelling rules of the languages a name or word on this phone most
 * likely comes from (Croatian, English, German, Italian, Spanish, French, Dutch). Meridian's own small rule sets (no espeak:
 * its licence would bind Core). Each way is a candidate; Aurora says them all, and the one closest to your recording wins.
 * Then the stress: every syllable once, chosen by ear in the Voice studio. Pure Java. The old AuralisG2P.kt.
 */
public final class AuralisG2P {
    private AuralisG2P() { }

    public static final class Way {
        public final List<String> tokens; public final String how;
        Way(List<String> tokens, String how) { this.tokens = tokens; this.how = how; }
        public String text() { return String.join(" ", tokens); }
    }

    static final Set<String> VOWELS = new HashSet<>(Arrays.asList("a", "e", "i", "o", "u", "ɑ", "ɐ", "æ", "ɔ", "ə", "ɛ", "ɜ", "ɪ", "ʊ", "ʌ", "y", "ø", "œ", "A", "I", "O", "W", "Y", "ɚ", "ɒ"));

    static String[][] r(String... kv) { String[][] o = new String[kv.length / 2][]; for (int i = 0; i < o.length; i++) o[i] = new String[] { kv[2 * i], kv[2 * i + 1] }; return o; }
    static final String[][] HR = r("dž", "ʤ", "lj", "ʎ", "nj", "ɲ", "č", "ʧ", "ć", "ʨ", "đ", "ʥ", "š", "ʃ", "ž", "ʒ", "c", "ʦ", "h", "x", "g", "ɡ", "r", "r", "e", "e", "o", "o", "j", "j", "q", "k", "w", "v", "x", "k s", "y", "i");
    static final String[][] IT = r("gli", "ʎ i", "gn", "ɲ", "sch", "s k", "sc+e", "ʃ", "ch", "k", "gh", "ɡ", "c+e", "ʧ", "g+e", "ʤ", "ci+v", "ʧ", "gi+v", "ʤ", "c", "k", "g", "ɡ", "qu", "k w", "z", "ʦ", "h", "", "j", "j", "e", "e", "o", "o", "r", "r", "x", "k s", "y", "i", "w", "v");
    static final String[][] ES = r("ll", "ʝ", "ñ", "ɲ", "ch", "ʧ", "qu", "k", "gue", "ɡ e", "gui", "ɡ i", "rr", "r", "j", "x", "g+e", "x", "c+e", "s", "c", "k", "g", "ɡ", "z", "s", "h", "", "v", "b", "r", "ɾ", "e", "e", "o", "o", "y", "ʝ", "x", "k s", "w", "w");
    static final String[][] DE = r("tsch", "ʧ", "sch", "ʃ", "ch", "x", "ck", "k", "ph", "f", "th", "t", "ei", "I", "ai", "I", "ie", "i ː", "eu", "Y", "äu", "Y", "au", "W", "ä", "ɛ", "ö", "ø", "ü", "y", "ß", "s", "w", "v", "v", "f", "z", "ʦ", "j", "j", "qu", "k v", "e", "ɛ", "o", "o", "r", "ʁ", "g", "ɡ", "h", "h", "y", "y", "x", "k s");
    static final String[][] FR = r("eaux", "O", "eau", "O", "aux", "O", "au", "O", "oi", "w a", "ou", "u", "ch", "ʃ", "gn", "ɲ", "qu", "k", "ph", "f", "ain", "ɛ ̃", "ein", "ɛ ̃", "in", "ɛ ̃", "an", "ɑ ̃", "en", "ɑ ̃", "on", "ɔ ̃", "un", "œ ̃",
        "é", "e", "è", "ɛ", "ê", "ɛ", "ç", "s", "c+e", "s", "g+e", "ʒ", "c", "k", "g", "ɡ", "j", "ʒ", "h", "", "u", "y", "r", "ʁ", "e", "ə", "o", "ɔ", "y", "i", "w", "v", "x", "k s");
    static final String[][] NL = r("sch", "s x", "ij", "ɛ i", "ei", "ɛ i", "ui", "œ y", "oe", "u", "ou", "W", "au", "W", "aa", "a ː", "ee", "e ː", "oo", "o ː", "uu", "y", "ie", "i", "ch", "x", "g", "x", "j", "j", "w", "ʋ", "v", "v", "u", "ʊ", "e", "ə", "o", "ɔ", "r", "r", "z", "z", "c", "k", "y", "i", "x", "k s");
    static final String[][] EN = r("tion", "ʃ ə n", "sh", "ʃ", "ch", "ʧ", "th", "θ", "ph", "f", "ck", "k", "ng", "ŋ", "qu", "k w", "ee", "i", "ea", "i", "oo", "u", "ou", "W", "ow", "O", "ai", "A", "ay", "A", "oa", "O", "igh", "I", "au", "ɔ", "or", "ɔ ɹ",
        "c+e", "s", "g+e", "ʤ", "c", "k", "g", "ɡ", "a", "æ", "e", "ɛ", "i", "ɪ", "o", "ɑ", "u", "ʌ", "y", "i", "j", "ʤ", "r", "ɹ", "x", "k s", "w", "w");

    static String key(String k) { return k.endsWith("+e") || k.endsWith("+v") ? k.substring(0, k.length() - 2) : k; }

    /** rules: the longest spelling first; "+e" means "only before e/i/y" (soft c and g), "+v" "only before a vowel" */
    static List<String> apply(String word, String[][] rules) {
        StringBuilder sb = new StringBuilder();
        for (char ch : word.toLowerCase(Locale.ROOT).toCharArray()) if (Character.isLetter(ch)) sb.append(ch);
        String w = sb.toString();
        List<String[]> sorted = new ArrayList<>(Arrays.asList(rules));
        sorted.sort((a, b) -> key(b[0]).length() - key(a[0]).length());   /* stable: same order as Kotlin's sortedByDescending */
        List<String> out = new ArrayList<>();
        int i = 0;
        while (i < w.length()) {
            if (i > 0 && w.charAt(i) == w.charAt(i - 1) && "aeiou".indexOf(w.charAt(i)) < 0) { i++; continue; }   /* a doubled consonant is one sound */
            boolean hit = false;
            for (String[] kv : sorted) {
                String k = kv[0], kk = key(k);
                if (!w.startsWith(kk, i)) continue;
                char next = i + kk.length() < w.length() ? w.charAt(i + kk.length()) : ' ';
                if (k.endsWith("+e") && "eiyéè".indexOf(next) < 0) continue;
                if (k.endsWith("+v") && "aeiouàèéìòù".indexOf(next) < 0) continue;
                if (!kv[1].isEmpty()) out.addAll(Arrays.asList(kv[1].split(" ")));
                i += kk.length(); hit = true; break;
            }
            if (!hit) { char c = w.charAt(i); if ("abcdefhijklmnopqrstuvwxyz".indexOf(c) >= 0) out.add(String.valueOf(c)); else if (c == 'g') out.add("ɡ"); i++; }
        }
        return out;
    }

    static final Set<String> FR_END = new HashSet<>(Arrays.asList("s", "t", "d", "z"));
    static void frEnd(List<String> t, String word) {
        String w = word.toLowerCase(Locale.ROOT);
        if (t.size() > 2 && (w.endsWith("s") || w.endsWith("t") || w.endsWith("d") || w.endsWith("x") || w.endsWith("z")) && FR_END.contains(t.get(t.size() - 1))) t.remove(t.size() - 1);
        if (t.size() > 2 && w.endsWith("e") && t.get(t.size() - 1).equals("ə")) t.remove(t.size() - 1);
    }
    static void enEnd(List<String> t, String word) { if (t.size() > 2 && word.toLowerCase(Locale.ROOT).endsWith("e") && t.get(t.size() - 1).equals("ɛ")) t.remove(t.size() - 1); }

    /** the vowel positions (a syllable each); a long mark or nasal mark belongs to its vowel */
    public static List<Integer> syllables(List<String> t) {
        List<Integer> out = new ArrayList<>();
        for (int i = 0; i < t.size(); i++) if (VOWELS.contains(t.get(i)) && (i == 0 || !VOWELS.contains(t.get(i - 1)) || t.get(i - 1).equals("ː"))) out.add(i);
        return out;
    }

    static List<String> bare(List<String> t) { List<String> b = new ArrayList<>(); for (String x : t) if (!x.equals("ˈ") && !x.equals("ˌ")) b.add(x); return b; }

    /** with the stress on syllable s (0-based) */
    public static List<String> stressed(List<String> t, int s) {
        List<String> bare = bare(t); List<Integer> v = syllables(bare);
        if (v.isEmpty()) return bare;
        int at = v.get(Math.max(0, Math.min(s, v.size() - 1)));
        List<String> out = new ArrayList<>(bare.subList(0, at)); out.add("ˈ"); out.addAll(bare.subList(at, bare.size()));
        return out;
    }

    /** every language's way of saying it, each with that language's usual stress */
    public static List<Way> ways(String word) {
        Map<String, Way> out = new LinkedHashMap<>();
        String low = word.toLowerCase(Locale.ROOT);
        char last = low.isEmpty() ? ' ' : low.charAt(low.length() - 1);
        add(out, apply(word, HR), "hr", n -> 0);
        add(out, apply(word, IT), "it", n -> Math.max(0, n - 2));
        add(out, apply(word, ES), "es", n -> "aeiouns".indexOf(last) >= 0 ? Math.max(0, n - 2) : n - 1);
        add(out, apply(word, DE), "de", n -> 0);
        List<String> fr = apply(word, FR); frEnd(fr, word); add(out, fr, "fr", n -> n - 1);
        add(out, apply(word, NL), "nl", n -> 0);
        List<String> en = apply(word, EN); enEnd(en, word); add(out, en, "en", n -> 0);
        return new ArrayList<>(out.values());
    }
    static void add(Map<String, Way> out, List<String> t, String how, IntUnaryOperator stress) {
        if (t.isEmpty()) return;
        int n = syllables(t).size();
        Way w = new Way(stressed(t, n == 0 ? 0 : stress.applyAsInt(n)), how);
        out.putIfAbsent(w.text(), w);
    }

    /** the same sounds with the stress on each syllable (at most four), for choosing by ear */
    public static List<List<String>> stresses(List<String> t) {
        List<String> bare = bare(t);
        Map<String, List<String>> out = new LinkedHashMap<>();
        int n = Math.min(4, syllables(bare).size());
        for (int i = 0; i < n; i++) { List<String> s = stressed(bare, i); out.putIfAbsent(String.join(" ", s), s); }
        return new ArrayList<>(out.values());
    }
}
