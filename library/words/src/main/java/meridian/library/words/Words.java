package meridian.library.words;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;

/**
 * The library's words, English and Croatian: fold (lower case, no diacritics, đ is d), a light stem, the words of a text and
 * its tokens (stop words out, stemmed). From meridian-knowledge.js (fold, stem, words, toks), the same results to the byte.
 *
 * JavaScript's \b, \s and trim() come from kernel/jscompat, so the same text gives the same tokens on both; and
 *   the old stop list was a plain JavaScript object, so "constructor" (a property every object has) also counted as a stop
 *   word: it is in STOP here, or a query with that word would be read differently.
 */
public final class Words {
    private Words() { }

    public static final Set<String> STOP;
    static {
        Set<String> s = new HashSet<>();
        for (String w : ("a an and are as at be but by can do does for from get got have how i if in into is it its me my no not of on or our so than that the their them then there these this to too up use using was we what when where which who why will with you your just like want need make sure also still only very more most some any all one two new now out off over please help "
            + "i u na je se da za od do sa s a ali ili to ovo ono taj ta te ti mi me moj moja moje moji tvoj kako sto sta li jel jeli kad kada gdje zasto sam si smo ste su bi bih bismo biti ima imam imas mogu moze mozes treba trebam hocu zelim molim pomoc pomozi ne radi nece nije nisu vec jos samo bas evo eto kao koji koja koje sve svi neki nesto").split(" "))
            if (!w.isEmpty()) s.add(w);
        s.add("constructor");
        STOP = Collections.unmodifiableSet(s);
    }

    private static final Pattern MARKS = Pattern.compile("[\\u0300-\\u036f]");
    public static String fold(String s) {
        String t = (s == null ? "" : s).toLowerCase(Locale.ROOT);
        t = MARKS.matcher(Normalizer.normalize(t, Normalizer.Form.NFD)).replaceAll("");
        return t.replace('đ', 'd');
    }

    private static final Pattern S1 = Pattern.compile("(ings|ing|edly|ed|ies|es)$"), S2 = Pattern.compile("s$"), S3 = Pattern.compile("e$");
    public static String stem(String w) {
        if (w.length() > 5) w = S1.matcher(w).replaceFirst("");
        if (w.length() > 4) w = S2.matcher(w).replaceFirst("");
        if (w.length() > 5) w = S3.matcher(w).replaceFirst("");
        return w;
    }

    /* "Wi-Fi" and "wifi" are one word: a hyphenated pair whose halves are both at most 3 letters is joined; "e-mail" stays as
       written (its second half is 4 letters), exactly as the old knowledge engine did */
    private static final Pattern PAIR = Pattern.compile("(^|[^a-z0-9])([a-z]{1,3})-([a-z]{1,3})(?![a-z0-9])");
    private static final Pattern NOT_WORD = Pattern.compile("[^a-z0-9.+#_-]+"), SPACES = Js.re("\\s+"), ENDS = Pattern.compile("^[.\\-_]+|[.\\-_]+$");
    public static List<String> words(String s) {
        String t = NOT_WORD.matcher(PAIR.matcher(fold(s)).replaceAll("$1$2$3")).replaceAll(" ");
        List<String> out = new ArrayList<>();
        for (String w : SPACES.split(t, -1)) {
            w = ENDS.matcher(w).replaceAll("");
            if (w.length() >= 2) out.add(w);
        }
        return out;
    }

    public static List<String> toks(String s) {
        List<String> out = new ArrayList<>();
        for (String w : words(s)) if (!STOP.contains(w)) out.add(stem(w));
        return out;
    }
}
