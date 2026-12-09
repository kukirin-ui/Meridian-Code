package meridian.voice.aurora;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Text made sayable for Kokoro in Core. sherpa-onnx's Kokoro reads English only through its word list (lexicon) and silently
 * drops every word it does not have: "25", "3:40", "92%", "NullCloud", "Alen's" would vanish. So before a sentence is spoken:
 * numbers, times, percentages and signs become words; words she was taught are kept; joined words are split into words she
 * knows (NullCloud: null cloud); what is left is spelled. Pure Java. The old AuralisText.kt.
 */
public final class AuralisText {
    private AuralisText() { }

    private static final String[] ONES = { "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
        "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen" };
    private static final String[] TENS = { "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety" };
    private static final Map<String, String> ORD = new LinkedHashMap<>();
    private static final Map<String, String> UNITS = new LinkedHashMap<>();
    static {
        String[] o = { "one", "first", "two", "second", "three", "third", "five", "fifth", "eight", "eighth", "nine", "ninth", "twelve", "twelfth" };
        for (int i = 0; i < o.length; i += 2) ORD.put(o[i], o[i + 1]);
        String[] u = { "TB", "terabytes", "GB", "gigabytes", "MB", "megabytes", "KB", "kilobytes", "ms", "milliseconds", "GHz", "gigahertz", "MHz", "megahertz", "fps", "frames per second", "mAh", "milliamp hours" };
        for (int i = 0; i < u.length; i += 2) UNITS.put(u[i], u[i + 1]);
    }
    private static final long[] SIZES = { 1_000_000_000_000L, 1_000_000_000L, 1_000_000L, 1000L };
    private static final String[] SIZE_NAMES = { "trillion", "billion", "million", "thousand" };

    public static String number(long n) {
        if (n < 0) return "minus " + number(-n);
        if (n < 20) return ONES[(int) n];
        if (n < 100) return TENS[(int) (n / 10)] + (n % 10 != 0 ? " " + ONES[(int) (n % 10)] : "");
        if (n < 1000) return ONES[(int) (n / 100)] + " hundred" + (n % 100 != 0 ? " " + number(n % 100) : "");
        for (int i = 0; i < SIZES.length; i++)
            if (n >= SIZES[i]) return number(n / SIZES[i]) + " " + SIZE_NAMES[i] + (n % SIZES[i] != 0 ? " " + number(n % SIZES[i]) : "");
        return Long.toString(n);
    }

    public static String ordinal(long n) {
        String w = number(n); int i = w.lastIndexOf(' '); String last = w.substring(i + 1);
        String o = ORD.containsKey(last) ? ORD.get(last) : last.endsWith("y") ? last.substring(0, last.length() - 1) + "ieth" : last + "th";
        return w.substring(0, i + 1) + o;
    }

    /** 2026 as a year: twenty twenty six; 1905: nineteen oh five; 2000: two thousand */
    public static String year(int n) {
        if (n % 1000 == 0 || (n >= 2000 && n <= 2009)) return number(n);
        int hi = n / 100, lo = n % 100;
        return number(hi) + " " + (lo == 0 ? "hundred" : lo < 10 ? "oh " + number(lo) : number(lo));
    }

    static String digits(String s) {
        List<String> out = new ArrayList<>();
        for (char c : s.toCharArray()) if (Character.isDigit(c)) out.add(ONES[c - '0']);
        return String.join(" ", out);
    }

    /** Kotlin's Regex.replace with a function (Matcher.replaceAll(Function) needs Android 14) */
    static String rep(String t, Pattern p, Function<Matcher, String> f) {
        Matcher m = p.matcher(t); StringBuffer b = new StringBuffer();
        while (m.find()) m.appendReplacement(b, Matcher.quoteReplacement(f.apply(m)));
        m.appendTail(b); return b.toString();
    }
    static Pattern re(String s) { return Pattern.compile(s); }

    /** numbers and signs to words; the words themselves are left for sayable */
    public static String normalise(String text) {
        String t = " " + text.replace('\u2019', '\'').replace('\u2018', '\'') + " ";
        t = t.replaceAll("(?i)\\bC\\+\\+", " c plus plus ").replaceAll("(?i)\\bllama\\.cpp\\b", " llama c p p ");
        t = t.replaceAll("(\\d)\\s*%", "$1 percent ").replace("&", " and ").replace("@", " at ").replace("#", " number ");
        t = t.replaceAll("(?<=\\s)\\+(\\d)", "plus $1").replaceAll("(\\d)\\s*°\\s*C\\b", "$1 degrees").replace("°", " degrees ");
        /* times: 3:40, 14:05, 9:00 */
        t = rep(t, re("\\b(\\d{1,2}):(\\d{2})\\b"), m -> {
            int h = Integer.parseInt(m.group(1)), mm = Integer.parseInt(m.group(2));
            return h > 24 || mm > 59 ? m.group() : " " + number(h) + " " + (mm == 0 ? "o'clock" : mm < 10 ? "oh " + number(mm) : number(mm)) + " ";
        });
        /* ordinals: 1st 22nd 3rd 4th */
        t = rep(t, Pattern.compile("\\b(\\d{1,9})(st|nd|rd|th)\\b", Pattern.CASE_INSENSITIVE), m -> " " + ordinal(Long.parseLong(m.group(1))) + " ");
        /* versions and long digit runs: 3.0.00 / 192.168.1.1 read digit groups */
        t = rep(t, re("(?<![\\d.])\\d+(\\.\\d+){2,}\\b"), m -> {
            List<String> parts = new ArrayList<>();
            for (String g : m.group().split("\\.")) parts.add(g.length() > 1 && g.startsWith("0") ? digits(g) : number(Long.parseLong(g)));
            return " " + String.join(" point ", parts) + " ";
        });
        /* decimals: 2.5 -> two point five */
        t = rep(t, re("\\b(\\d+)\\.(\\d+)\\b"), m -> " " + number(Long.parseLong(m.group(1))) + " point " + digits(m.group(2)) + " ");
        /* 1,250 -> one thousand two hundred fifty (written with commas: never a year) */
        t = rep(t, re("\\b(\\d{1,3})(,\\d{3})+\\b"), m -> " " + number(Long.parseLong(m.group().replace(",", ""))) + " ");
        /* 4B, 8080x, 2k: the number, then its letters */
        t = rep(t, re("\\b(\\d+)([kK])\\b"), m -> " " + number(Long.parseLong(m.group(1))) + " thousand ");
        t = rep(t, re("\\b(\\d+)([A-Za-z]+)\\b"), m -> " " + m.group(1) + " " + m.group(2) + " ");
        t = rep(t, re("\\b([A-Za-z]+)(\\d+)\\b"), m -> " " + m.group(1) + " " + m.group(2) + " ");
        /* plain numbers: a four-digit one from 1100 to 2099 reads as a year; very long ones digit by digit */
        t = rep(t, re("\\b\\d+\\b"), m -> {
            String s = m.group();
            if (s.length() > 12 || (s.length() > 1 && s.startsWith("0"))) return " " + digits(s) + " ";
            long n = Long.parseLong(s);
            return " " + (s.length() == 4 && n >= 1100 && n <= 2099 && n % 100 != 0 ? year((int) n) : number(n)) + " ";
        });
        /* units after a number (now words): 2.5 GB, 300 ms */
        t = rep(t, re("\\b(TB|GB|MB|KB|ms|GHz|MHz|fps|mAh)\\b"), m -> UNITS.getOrDefault(m.group(), m.group()));
        t = t.replaceAll("(?<=\\w)/(?=\\w)", " slash ").replaceAll("(?<=\\w)_(?=\\w)", " ");
        return t.replaceAll("[ \\t]+", " ").trim();
    }

    /** one word she cannot say as it is: into words she knows, or spelled. Fewest pieces win; a piece is at least 2 letters. */
    public static List<String> split(String w, Predicate<String> known) {
        String s = w.toLowerCase(Locale.ROOT); int n = s.length();
        List<List<String>> best = new ArrayList<>(Collections.nCopies(n + 1, (List<String>) null)); best.set(0, Collections.emptyList());
        for (int i = 0; i < n; i++) {
            List<String> b = best.get(i); if (b == null) continue;
            for (int j = Math.min(n, i + 20); j >= i + 2; j--) {
                String p = s.substring(i, j);
                if (known.test(p) && (best.get(j) == null || best.get(j).size() > b.size() + 1)) { List<String> x = new ArrayList<>(b); x.add(p); best.set(j, x); }
            }
        }
        if (best.get(n) != null) return best.get(n);
        List<String> out = new ArrayList<>();
        for (char c : s.toCharArray()) if (Character.isLetter(c)) out.add(String.valueOf(c));
        return out;
    }

    static boolean allUpper(String w) { for (char c : w.toCharArray()) if (!Character.isUpperCase(c)) return false; return true; }
    static String trimEndQuote(String s) { int e = s.length(); while (e > 0 && s.charAt(e - 1) == '\'') e--; return s.substring(0, e); }

    /** the whole sentence, every word one she can say: known words as they are, the rest split or spelled */
    public static String sayable(String text, Predicate<String> known) {
        String t = normalise(text);
        Pattern camel = re("[a-z][A-Z]");
        return rep(t, re("\\p{L}[\\p{L}']*"), m -> {
            String w = m.group(), low = trimEndQuote(w.toLowerCase(Locale.ROOT));
            if (known.test(low)) return w;
            /* NullCloud, ParallelDiag: the parts first */
            if (camel.matcher(w).find()) {
                List<String> out = new ArrayList<>();
                for (String part : w.replaceAll("(?<=[a-z])(?=[A-Z])", " ").split(" "))
                    out.add(known.test(part.toLowerCase(Locale.ROOT)) ? part : String.join(" ", split(part, known)));
                return String.join(" ", out);
            }
            /* an acronym she does not know (OOM, ANR): its letters */
            if (w.length() >= 2 && w.length() <= 5 && allUpper(w)) {
                List<String> out = new ArrayList<>();
                for (char c : w.toLowerCase(Locale.ROOT).toCharArray()) out.add(String.valueOf(c));
                return String.join(" ", out);
            }
            if (low.endsWith("'s") && known.test(low.substring(0, low.length() - 2))) return low.substring(0, low.length() - 2) + " s";
            return String.join(" ", split(low, known));
        });
    }
}
