package meridian.lang.translate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 3.0.00: Core's Translator, the parts that need no Android (tested on any JVM).
 *
 *   Glossary   fixed phrases, owner-written, exact both ways (EN <-> HR). A hit is the answer: no engine, no variation.
 *   protect    what must never be translated leaves the text before the engine sees it and comes back after: code blocks,
 *              inline code, command lines, URLs, paths, flags, card ids, OPEN_APP / LEARN_CARD blocks, NO CARD.
 *              Each becomes a placeholder ⟦n⟧; restore() puts the originals back and reports any placeholder the engine
 *              lost, so a damaged translation is never shown as a good one (Constitution C8).
 *   looksCroatian  a cheap guess at the language of a message (letters č ć š đ ž and common Croatian words).
 *   chunks     long text in parts at paragraph and sentence ends, so the engine gets pieces it handles well.
 */
public final class LangText {
    private LangText() { }

    /* ---------------------------------------------------------------- glossary */

    public static final class Glossary {
        private final Map<String, String> enHr = new LinkedHashMap<>(), hrEn = new LinkedHashMap<>();

        /** tsv: one "english<TAB>croatian" pair a line; lines starting with # and blank lines are skipped. */
        public static Glossary parse(String tsv) {
            Glossary g = new Glossary();
            if (tsv == null) return g;
            for (String line : tsv.split("\r?\n")) {
                if (line.trim().isEmpty() || line.trim().startsWith("#")) continue;
                int tab = line.indexOf('\t');
                if (tab <= 0 || tab == line.length() - 1) continue;
                String en = line.substring(0, tab).trim(), hr = line.substring(tab + 1).trim();
                if (en.isEmpty() || hr.isEmpty()) continue;
                g.enHr.put(key(en), hr);
                g.hrEn.put(key(hr), en);
            }
            return g;
        }

        static String key(String s) { return s.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT); }

        /** The whole text is a glossary phrase: its fixed translation; otherwise null. to: "hr" or "en". */
        public String exact(String text, String to) {
            if (text == null) return null;
            String t = text.trim();
            String trail = t.endsWith(".") || t.endsWith("!") || t.endsWith("?") ? t.substring(t.length() - 1) : "";
            String body = trail.isEmpty() ? t : t.substring(0, t.length() - 1);
            Map<String, String> m = "hr".equals(to) ? enHr : hrEn;
            String hit = m.get(key(t));
            if (hit == null && !trail.isEmpty()) { hit = m.get(key(body)); if (hit != null) hit = hit + trail; }
            return hit;
        }

        public int size() { return enHr.size(); }
    }

    /* ---------------------------------------------------------------- protect / restore */

    public static final class Protected {
        public final String text;
        public final List<String> parts;
        Protected(String text, List<String> parts) { this.text = text; this.parts = parts; }
    }

    public static final class Restored {
        public final String text;
        /** placeholders the engine dropped or broke; more than 0 means the translation must not be trusted */
        public final int lost;
        Restored(String text, int lost) { this.text = text; this.lost = lost; }
    }

    /** The order matters: whole blocks first, so a URL inside a code block stays part of that block. */
    static final Pattern[] KEEP = {
        Pattern.compile("```[\\s\\S]*?(```|$)"),                                            /* fenced code (an unclosed fence runs to the end) */
        Pattern.compile("LEARN_CARD[\\s\\S]*?END_CARD"),                                     /* a card to save stays as the model wrote it */
        Pattern.compile("(?m)^OPEN_APP:\\s*[a-z]+\\s*$"),                                    /* the handoff line the app reads */
        Pattern.compile("\\bNO CARD\\b"),
        Pattern.compile("`[^`\\n]+`"),                                                       /* inline code */
        Pattern.compile("(?m)^\\s*(\\$ |# )?(pkg|apt|apt-get|git|cd|ls|cat|cp|mv|rm|mkdir|chmod|sh|bash|python3?|pip3?|node|npm|adb|curl|wget|termux-[a-z-]+|llama-[a-z-]+|am|pm|cmd|settings|dumpsys|su|sudo|export|echo|grep|sed|awk|tar|unzip|make|cmake|ninja|taskset|proot-distro)\\b[^\\n]*$"),
        Pattern.compile("\\bhttps?://[^\\s<>\"')\\]]+"),                                     /* URLs */
        Pattern.compile("(?<![\\w/])(~|/data|/sdcard|/storage|/system|/proc|/sys|/dev|/vendor|/usr|/etc|\\$HOME|\\$PREFIX)(/[\\w.@+-]+)+/?"),
        Pattern.compile("(?<![\\w-])--?[a-zA-Z][\\w-]*(=[^\\s]+)?(\\s+\\d+(\\.\\d+)?)?"),   /* flags, with a number after them: -ngl 40 */
        Pattern.compile("\\b[a-z]\\d{1,3}(-[a-z0-9]+){1,}\\b"),                              /* card slugs: r12-big-vocab-output-layer */
        Pattern.compile("\\b[A-Z]{1,2}-?\\d{1,3}\\b"),                                       /* card ids: K01, M15, L-35 */
        Pattern.compile("\\b[\\w.-]+\\.(gguf|apk|py|js|sh|json|md|txt|kt|java|xml|zip|so|bin)\\b"), /* file names */
    };

    static final String OPEN = "\u27E6", CLOSE = "\u27E7";
    static final Pattern MARK = Pattern.compile(OPEN + "\\s*(\\d+)\\s*" + CLOSE);

    public static Protected protect(String text) {
        String t = text == null ? "" : text;
        List<String> parts = new ArrayList<>();
        for (Pattern p : KEEP) {
            Matcher m = p.matcher(t);
            StringBuffer sb = new StringBuffer();
            while (m.find()) {
                String hit = m.group();
                if (hit.contains(OPEN)) { m.appendReplacement(sb, Matcher.quoteReplacement(hit)); continue; }   /* already inside a kept part */
                parts.add(hit);
                m.appendReplacement(sb, Matcher.quoteReplacement(OPEN + (parts.size() - 1) + CLOSE));
            }
            m.appendTail(sb);
            t = sb.toString();
        }
        return new Protected(t, parts);
    }

    /** Puts the kept parts back. A placeholder seen twice is restored once; one never seen is counted in lost. */
    public static Restored restore(String translated, List<String> parts) {
        String t = translated == null ? "" : translated;
        boolean[] seen = new boolean[parts.size()];
        Matcher m = MARK.matcher(t);
        StringBuffer sb = new StringBuffer();
        int bad = 0;
        while (m.find()) {
            int i;
            try { i = Integer.parseInt(m.group(1)); } catch (NumberFormatException e) { i = -1; }
            if (i < 0 || i >= parts.size() || seen[i]) { bad++; m.appendReplacement(sb, ""); continue; }
            seen[i] = true;
            m.appendReplacement(sb, Matcher.quoteReplacement(parts.get(i)));
        }
        m.appendTail(sb);
        int lost = bad;
        for (boolean s : seen) if (!s) lost++;
        /* kept parts restored inside other kept parts (a URL protected inside a later pattern) */
        String out = sb.toString();
        for (int pass = 0; pass < 3 && MARK.matcher(out).find(); pass++) {
            Matcher n = MARK.matcher(out); StringBuffer b2 = new StringBuffer();
            while (n.find()) { int i = Integer.parseInt(n.group(1)); n.appendReplacement(b2, Matcher.quoteReplacement(i < parts.size() ? parts.get(i) : "")); }
            n.appendTail(b2); out = b2.toString();
        }
        return new Restored(out, lost);
    }

    /* ---------------------------------------------------------------- language guess */

    static final Pattern HR_LETTERS = Pattern.compile("[čćšđžČĆŠĐŽ]");
    /* 3.0.00: words that are English too stay out ("to"); "i" counts only lower case (Croatian "and"), so English "I" no longer
       makes "I tried it but I get an error" Croatian, and the Translator no longer answers an English message in Croatian */
    static final Pattern HR_WORDS = Pattern.compile("(?iu)\\b(je|nije|ili|kako|što|sta|šta|može|moze|treba|kad|kada|samo|još|jos|ako|da|ne|na|za|sa|se|mi|ti|ovo|ono|imam|nemam|hoću|hocu|možeš|mozes|zašto|zasto|gdje|koji|koja|koje|daj|ajde|molim|hvala|kaj|sam|si|smo|ste|su|mogu|želim|zelim)\\b|(?<![\\p{L}])(?-i:[iu])(?![\\p{L}'’])");
    static final Pattern EN_WORDS = Pattern.compile("(?i)\\b(the|is|are|and|or|what|how|why|can|you|with|this|that|it|of|to|in|for|my|do|does|not|please|thanks|i|i'm|im|a|an|have|has|need|want|get|got|on|at|be|was|will|would|if|but|so|me|your|use|when|where|which|there|just|from|run|work|working|doesn't|don't|can't)\\b");

    /** True when the text reads as Croatian more than as English. Code and commands are ignored. */
    public static boolean looksCroatian(String text) {
        String t = protect(text).text.replaceAll(OPEN + "\\d+" + CLOSE, " ");
        if (HR_LETTERS.matcher(t).find()) return true;
        int hr = count(HR_WORDS, t), en = count(EN_WORDS, t);
        return hr > en && hr >= 2;
    }

    /** Croatian words that lose a letter when they are typed without marks: the engine reads them as other words */
    static final Pattern UNMARKED = Pattern.compile("(?iu)\\b(zasto|sto|sta|moze\\w*|hocu|hoces|hoce|necu|neces|nece|ces|cu|ce|cemo|jos|vec|vise|gresk\\w*|zelim|zelis|kljuc\\w*|koristis|napisi|ucitaj\\w*|(uk|isk)ljuci\\w*|obrisi|prikazi|nadi|pronadi|tocno|znaci|cemu|rusi|trazi\\w*|rijec\\w*|covjek\\w*|nista|nesto|sljedec\\w*|jucer|mreza|mrezu|slozi|drzi)\\b");

    /**
     * Croatian typed without č ć š đ ž ("zasto se rusi"). Tried on Mozilla's own Croatian model on 2026-12-24: with the marks
     * the sentence came out right, without them it came out as nonsense, so such a text goes to the model as it was written.
     */
    public static boolean unmarked(String text) {
        String t = protect(text).text.replaceAll(OPEN + "\\d+" + CLOSE, " ");
        return !HR_LETTERS.matcher(t).find() && (UNMARKED.matcher(t).find() || t.replaceAll("[^\\p{L}]", "").length() >= 60);
    }

    static int count(Pattern p, String t) { Matcher m = p.matcher(t); int n = 0; while (m.find()) n++; return n; }

    /* ---------------------------------------------------------------- parts for the engine */

    /** Splits at blank lines, then at sentence ends, so no part is longer than max (a single longer word stays whole). */
    public static List<String> chunks(String text, int max) {
        List<String> out = new ArrayList<>();
        if (text == null || text.isEmpty()) return out;
        String[] paras = text.split("(?<=\\n\\n)");
        StringBuilder cur = new StringBuilder();
        for (String p : paras) {
            if (cur.length() + p.length() <= max) { cur.append(p); continue; }
            if (cur.length() > 0) { out.add(cur.toString()); cur.setLength(0); }
            if (p.length() <= max) { cur.append(p); continue; }
            for (String s : p.split("(?<=[.!?])\\s+")) {
                if (cur.length() + s.length() + 1 > max && cur.length() > 0) { out.add(cur.toString()); cur.setLength(0); }
                if (cur.length() > 0) cur.append(' ');
                cur.append(s);
            }
        }
        if (cur.length() > 0) out.add(cur.toString());
        return out;
    }
}
