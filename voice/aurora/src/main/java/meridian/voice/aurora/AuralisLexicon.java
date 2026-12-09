package meridian.voice.aurora;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The words the voice in Core can say. sherpa's English word list has "device" but not "devices" and drops any word it lacks.
 * So Aurora keeps her own list beside it (aurora-lexicon.txt, read last, so it wins): the words you taught her (with the
 * possessive), and the forms of known words she met (plural, -ed, -ing), each made from its base word's sounds. Pure Java.
 * The old AuralisLexicon.kt.
 */
public final class AuralisLexicon {
    private final String[] words;
    public AuralisLexicon(String[] sortedWords) { this.words = sortedWords; }

    /** base and suffix of a form */
    public static final class Form { public final String base, suffix; Form(String b, String s) { base = b; suffix = s; } }

    static void lines(File f, Consumer<String> each) {
        if (!f.exists()) return;
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
            for (String l; (l = r.readLine()) != null; ) each.accept(l);
        } catch (java.io.IOException e) { throw new IllegalStateException(e); }
    }

    /** the words of sherpa lexicon files (word, then its sounds), sorted for lookup */
    public static AuralisLexicon load(File... files) {
        List<String> out = new ArrayList<>(200000);
        for (File f : files) lines(f, l -> { int i = l.indexOf(' '); if (i > 0) out.add(l.substring(0, i)); });
        Collections.sort(out);
        List<String> d = new ArrayList<>(out.size());
        for (String w : out) if (d.isEmpty() || !d.get(d.size() - 1).equals(w)) d.add(w);
        return new AuralisLexicon(d.toArray(new String[0]));
    }

    /** the sounds of some words in lexicon files, read when needed; as sherpa reads them, a later file wins */
    public static Map<String, String> sounds(List<File> files, Set<String> want) {
        Map<String, String> out = new HashMap<>();
        if (want.isEmpty()) return out;
        for (File f : files) lines(f, l -> { int i = l.indexOf(' '); if (i > 0) { String w = l.substring(0, i); if (want.contains(w)) out.put(w, l.substring(i + 1).trim()); } });
        return out;
    }

    static final Set<String> SIBILANT = new HashSet<>(Arrays.asList("s", "z", "ʃ", "ʒ", "ʧ", "ʤ"));
    static final Set<String> VOICELESS = new HashSet<>(Arrays.asList("p", "t", "k", "f", "θ", "s", "ʃ", "ʧ"));

    /** the sounds of base + suffix: cats (s), dogs (z), boxes (ɪz); stopped (t), played (d), wanted (ɪd); going (ɪŋ) */
    public static String inflect(String base, String suffix) {
        String last = "";
        for (String t : base.trim().split(" ")) if (!t.equals("ˈ") && !t.equals("ˌ")) last = t;
        String end;
        switch (suffix) {
            case "s": end = SIBILANT.contains(last) ? "ɪ z" : VOICELESS.contains(last) ? "s" : "z"; break;
            case "ed": end = last.equals("t") || last.equals("d") ? "ɪ d" : VOICELESS.contains(last) ? "t" : "d"; break;
            case "ing": end = "ɪ ŋ"; break;
            default: end = "";
        }
        return base.trim() + " " + end;
    }

    /** IPA as she was taught it (from the Voice studio: /ˈɑːlɛn/) to the voice's sounds, one token each */
    public static String ipaTokens(String ipa, Set<String> vocab) {
        String s = ipa.trim();
        int a = 0, b = s.length();
        while (a < b && "/[]".indexOf(s.charAt(a)) >= 0) a++;
        while (b > a && "/[]".indexOf(s.charAt(b - 1)) >= 0) b--;
        List<String> out = new ArrayList<>();
        s.substring(a, b).codePoints().forEach(cp -> { if (!Character.isWhitespace(cp)) { String t = new String(Character.toChars(cp)); if (vocab.contains(t)) out.add(t); } });
        return String.join(" ", out);
    }

    public boolean has(String w) { return Arrays.binarySearch(words, w) >= 0; }
    /** known as it is, or a form of a known word */
    public boolean sayable(String w) { return has(w) || base(w) != null; }
    public int size() { return words.length; }

    static final Pattern WORD = Pattern.compile("\\p{L}[\\p{L}']*");

    /** the forms in a (sayable) text she has not got yet, each with its base and suffix: what to add before speaking */
    public Map<String, Form> missingForms(String text) {
        Map<String, Form> out = new LinkedHashMap<>();
        Matcher m = WORD.matcher(text);
        while (m.find()) {
            String w = AuralisText.trimEndQuote(m.group().toLowerCase(Locale.ROOT));
            if (!has(w)) { Form f = base(w); if (f != null) out.put(w, f); }
        }
        return out;
    }

    /** the base a form comes from, and how: devices -> (device, s), stopped -> (stop, ed), making -> (make, ing) */
    public Form base(String w) {
        List<Form> c = new ArrayList<>();
        int n = w.length();
        if (w.endsWith("'s")) c.add(new Form(w.substring(0, n - 2), "s"));
        if (w.endsWith("s'")) c.add(new Form(w.substring(0, n - 1), "s"));
        if (w.endsWith("ies")) c.add(new Form(w.substring(0, n - 3) + "y", "s"));
        if (w.endsWith("es")) c.add(new Form(w.substring(0, n - 2), "s"));
        if (w.endsWith("s") && !w.endsWith("ss")) c.add(new Form(w.substring(0, n - 1), "s"));
        if (w.endsWith("ied")) c.add(new Form(w.substring(0, n - 3) + "y", "ed"));
        if (w.endsWith("ed")) {
            c.add(new Form(w.substring(0, n - 1), "ed")); c.add(new Form(w.substring(0, n - 2), "ed"));
            if (n > 4 && w.charAt(n - 3) == w.charAt(n - 4)) c.add(new Form(w.substring(0, n - 3), "ed"));
        }
        if (w.endsWith("ing")) {
            c.add(new Form(w.substring(0, n - 3), "ing")); c.add(new Form(w.substring(0, n - 3) + "e", "ing"));
            if (n > 5 && w.charAt(n - 4) == w.charAt(n - 5)) c.add(new Form(w.substring(0, n - 4), "ing"));
        }
        for (Form f : c) if (f.base.length() >= 2 && has(f.base)) return f;
        return null;
    }
}
