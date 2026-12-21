package meridian.library.query;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.ToIntFunction;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;
import meridian.library.words.Words;

/**
 * A question as word groups, English and Croatian: each group is hit when any of its words is in a card (the first word
 * weighs 1, its synonyms 0.7; a phrase or a Croatian root 0.9). From meridian-knowledge.js (PHRASES, HR, EN, groups).
 */
public final class Query {
    private Query() { }

    /** one word of a group and its weight */
    public static final class Word {
        public final String w; public final double k;
        Word(String w, double k) { this.w = w; this.k = k; }
        @Override public String toString() { return w + "*" + k; }
    }

    /* phrases first (on the folded text): each adds one word group */
    private static final Object[][] PHRASES = {
        { "\\bne (radi|rade|funkcionira|ide)\\b|\\bnot working\\b|\\bdoes ?n.?t work\\b|\\bstopped working\\b", "fail error broken" },
        { "\\bne (pali|pokrece|pokrene|starta|otvara)\\b|\\bwo ?n.?t (start|open|launch)\\b|\\bdoes ?n.?t (start|open|launch)\\b", "start fail running" },
        { "\\bnije instaliran\\w*\\b|\\bnot installed\\b|\\bcommand not found\\b|\\bnema naredbe\\b", "not installed found" },
        { "\\bout of memory\\b|\\bnema (dovoljno )?memorije\\b|\\bnema ram\\w*\\b", "memory ram oom" },
        { "\\bno space left\\b|\\bnema (vise )?mjesta\\b|\\bpun disk\\b", "space disk storage" },
        { "\\btokens? (per|po) (second|sekundi)\\b|\\bt\\/s\\b|\\btok\\/s\\b", "speed token bench" },
        { "\\bapp not installed\\b|\\baplikacija nije instalirana\\b", "install signature apk" },
        { "\\bphantom\\b|\\bsignal 9\\b|\\bsigkill\\b", "signal killed phantom" },
        { "\\bwireless debugging\\b|\\bbezicno (otklanjanje|debug)\\w*\\b", "wireless debugging adb" },
    };
    private static final Pattern[] PHRASE_RE = new Pattern[PHRASES.length];
    static { for (int i = 0; i < PHRASES.length; i++) PHRASE_RE[i] = Js.re((String) PHRASES[i][0]); }

    /* Croatian word starts (folded) -> English card words, longest first: resources/query/hr-en.tsv */
    private static final Map<String, List<String>> HR = new HashMap<>();
    private static final int HR_LONGEST;
    static {
        int longest = 0;
        try (InputStream in = Query.class.getResourceAsStream("/query/hr-en.tsv")) {
            if (in == null) throw new IllegalStateException("query/hr-en.tsv is not in this build");
            for (String line : new String(in.readAllBytes(), StandardCharsets.UTF_8).split("\n")) {
                int t = line.indexOf('\t');
                if (t < 1 || line.charAt(0) == '#') continue;
                List<String> l = new ArrayList<>();
                for (String w : line.substring(t + 1).trim().split(" ")) l.add(Words.stem(w));
                HR.put(line.substring(0, t), l);
                longest = Math.max(longest, t);
            }
        } catch (IOException e) { throw new UncheckedIOException(e); }
        HR_LONGEST = longest;
    }

    /** the English card words of a Croatian word (folded), by its longest known start; a start of 3 letters takes only a case ending after it */
    static List<String> english(String raw) {
        for (int n = Math.min(raw.length(), HR_LONGEST); n >= 3; n--) {
            List<String> l = HR.get(raw.substring(0, n));
            if (l != null && (n > 3 || raw.length() <= 6)) return l;
        }
        return null;
    }

    /* Croatian words that are not English ones: one of them, or a Croatian letter, makes the question Croatian */
    private static final Set<String> HR_ONLY = new HashSet<>(Arrays.asList(("kako zasto sto gdje kada koliko koji koja koje kojeg cemu cime je su sam se za od iz ili ako kad nije nema imam mogu moze treba "
        + "trebam moj moja moje mi ne sve svi pri prije nakon bez jer dok kroz preko izmedu").split(" ")));
    private static final Pattern HR_LETTER = Pattern.compile("[\u010d\u0107\u0161\u0111\u017e]", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** true when a question reads as Croatian (then a word that is also English, like "list", is read in Croatian too) */
    public static boolean croatian(String q) {
        if (HR_LETTER.matcher(q == null ? "" : q).find()) return true;
        for (String w : Words.words(q)) if (HR_ONLY.contains(w)) return true;
        return false;
    }

    /* English synonyms (stemmed word -> more card words, stemmed) */
    private static final String[] EN = {
        "oom", "memory ram", "ram", "memory", "memory", "ram", "slow", "speed performance", "speed", "slow performance", "lag", "slow fps",
        "crash", "killed fail", "crashe", "crash killed", "killed", "signal kill crash", "kill", "killed signal", "freeze", "stuck hang", "hang", "stuck",
        "hot", "overheat heat thermal", "heat", "overheat thermal", "overheat", "thermal heat", "thermal", "overheat heat", "throttl", "thermal heat",
        "gpu", "vulkan opencl offload", "vulkan", "gpu driver", "offload", "gpu ngl", "ngl", "offload gpu", "opencl", "gpu", "icd", "vulkan driver",
        "llama.cpp", "llama", "llamacpp", "llama", "llama-cpp", "llama", "llama-server", "llama server", "llama-cli", "llama", "llama-bench", "llama bench benchmark",
        "gguf", "model", "model", "gguf", "llm", "model llama", "benchmark", "bench", "bench", "benchmark",
        "phone", "android", "mobile", "phone android", "android", "phone", "apk", "app install", "app", "apk",
        "install", "setup", "setup", "install", "asleep", "sleep doze wake", "sleep", "asleep doze", "doze", "sleep battery", "wakelock", "wake lock",
        "permission", "denied access", "denied", "permission", "storage", "sdcard shared", "sdcard", "storage", "ssh", "sshd", "sshd", "ssh",
        "github", "git", "fps", "frame game", "game", "gaming", "gaming", "game", "adb", "debugging wireless", "debugging", "adb",
        "theme", "copper original background", "copper", "theme", "sign", "signature key", "signature", "sign key", "signing", "sign signature",
        "error", "fail", "fail", "error", "broken", "fail error", "unauthorized", "unauthorized adb", "root", "magisk", "magisk", "root",
        "kv", "cache", "ctx", "context", "context", "ctx", "ollama", "llama model", "webui", "open webui", "tok", "token",
    };
    private static final Map<String, List<String>> HAS_EN = new HashMap<>();
    static {
        for (int i = 0; i < EN.length; i += 2) {
            List<String> l = new ArrayList<>();
            for (String w : EN[i + 1].split(" ")) l.add(Words.stem(w));
            HAS_EN.put(EN[i], l);
        }
    }

    private static final Pattern CASE_END = Pattern.compile("^(.{3,}?)(u|a|e|i|om|em|ima|ovi|ove|ova)$");

    /** the question's word groups; df: how many cards hold a word (0 when none) */
    public static List<List<Word>> groups(String q, ToIntFunction<String> df) {
        String f = Words.fold(q);
        List<List<Word>> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        boolean hr = croatian(q);
        for (int i = 0; i < PHRASES.length; i++) {
            if (!PHRASE_RE[i].matcher(f).find()) continue;
            List<String> l = new ArrayList<>();
            for (String w : ((String) PHRASES[i][1]).split(" ")) l.add(Words.stem(w));
            add(out, seen, l, 0.9, 0.9);
        }
        for (String raw : Words.words(f)) {
            if (Words.STOP.contains(raw)) continue;
            String w = Words.stem(raw);
            /* a Croatian case ending on a word the library knows ("termuxu", "pythona", "llamom") is that word */
            if (df.applyAsInt(w) == 0) {
                Matcher m0 = CASE_END.matcher(raw);
                if (m0.find() && df.applyAsInt(Words.stem(m0.group(1))) != 0) w = Words.stem(m0.group(1));
            }
            /* an English word the library knows stays that word, unless the question is Croatian */
            List<String> en = hr || df.applyAsInt(w) == 0 ? english(raw) : null;
            if (en != null) {
                List<String> l = new ArrayList<>(); l.add(w);
                for (String x : en) if (!x.equals(w)) l.add(x);
                add(out, seen, l, 1, 0.9);
                continue;
            }
            List<String> alt = HAS_EN.containsKey(w) ? HAS_EN.get(w) : HAS_EN.containsKey(raw) ? HAS_EN.get(raw) : new ArrayList<String>();
            List<String> l = new ArrayList<>(); l.add(w);
            for (String a : alt) if (!a.equals(w)) l.add(a);
            add(out, seen, l, 1, 0.7);
        }
        return out;
    }

    private static void add(List<List<Word>> out, Set<String> seen, List<String> list, double k0, double kAlt) {
        String key = String.join(" ", list);
        if (!seen.add(key)) return;
        List<Word> g = new ArrayList<>();
        for (int i = 0; i < list.size(); i++) g.add(new Word(list.get(i), i == 0 ? k0 : kAlt));
        out.add(g);
    }
}
