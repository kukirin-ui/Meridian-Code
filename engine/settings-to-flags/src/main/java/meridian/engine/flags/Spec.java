package meridian.engine.flags;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.jscompat.Js;

/**
 * Speculative decoding in the start script (the old Chat specOpts and its draft model): SPEC (current llama.cpp names,
 * with the draft model's own settings), SPECMIN (without them), SPECOLD (builds before the rename); each one llama-server
 * refuses steps down to the next, then off. Auto: the MTP head when the file carries one, plus n-gram drafting. A second
 * draft model only with "Draft model only" (on a phone it runs behind the main model on the same GPU and rarely gains).
 */
public final class Spec {
    private Spec() { }

    /** The models the phone knows, for finding a draft: the catalogue's chat models, the last scan, the models folder. */
    public static final class Known {
        public List<Map<String, Object>> models = new ArrayList<>(), scan = new ArrayList<>();
        /** the owner's models folder (X.mesh.dir), null for none */
        public Object dir;
    }

    /** the same base whatever its quant, an uploader's prefix or an -MTP: what adapters and drafts are matched by */
    public static String baseKey(Object file) {
        String s = Js.truthy(file) ? Js.string(file) : "";
        s = s.replaceFirst("^.*/", "").replaceFirst("(?i)\\.gguf\\z", "").replaceFirst("(?i)[-_.](i?q\\d\\w*|f16|bf16|f32)\\z", "");
        return s.toLowerCase(java.util.Locale.ROOT).replaceFirst("^[a-z0-9-]+_(?=[a-z])", "").replaceFirst("[-_.]mtp\\z", "");
    }

    /** a model's family and size from its file name ("qwen3", 4 for qwen3-4b), null when the name has no size */
    public static Object[] familyOf(Object file) {
        String k = baseKey(file); Matcher s = Pattern.compile("[-_.](\\d+(?:\\.\\d+)?)b\\z").matcher(k);
        return s.find() ? new Object[] { k.substring(0, s.start()), Double.parseDouble(s.group(1)) } : null;
    }

    /** a model file's full path: ~ is Termux's home, a bare name is in the models folder */
    public static String path(Object f, Object dir) {
        String s = Js.trim(Js.truthy(f) ? Js.string(f) : "").replaceFirst("^~(?=/|\\z)", Flags.TERMUX_HOME);
        return s.startsWith("/") ? s : (Js.truthy(dir) ? Js.string(dir) : "").replaceFirst("/+\\z", "") + "/" + s;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> meta(Object m) { Object x = m instanceof Map ? ((Map<String, Object>) m).get("meta") : null; return Js.truthy(x) && x instanceof Map ? (Map<String, Object>) x : null; }
    static double size(Object bytes) { return Js.truthy(bytes) ? Js.number(bytes) : 9e9; }

    /** The draft for a model: the smallest model of the same family of 1.5B or less with a matching vocabulary (llama-server
     *  refuses one that differs by more than 128 tokens); in the catalogue, else in the last scan, else one the start script found. */
    public static Map<String, Object> draftFor(Map<String, Object> m, Known k) {
        Object[] me = familyOf(m == null ? null : m.get("file"));
        if (me == null || (Double) me[1] <= 1.5) return null;
        Map<String, Object> mm = meta(m); Object vocab = mm == null ? null : mm.get("vocab");
        java.util.function.BiPredicate<String, Map<String, Object>> fits = (path, meta) -> {
            Object[] o = familyOf(path);
            return o != null && o[0].equals(me[0]) && (Double) o[1] <= 1.5 && (Double) o[1] < (Double) me[1] && !Pattern.compile("(?i)\\.lora\\.gguf\\z").matcher(path).find()
                && !Pattern.compile("(?i)mmproj").matcher(path).find()
                && !(Js.truthy(vocab) && meta != null && Js.truthy(meta.get("vocab")) && Math.abs(Js.number(meta.get("vocab")) - Js.number(vocab)) > 128);
        };
        Map<String, Object> best = null;
        for (Map<String, Object> d : k.models)
            if (d != m && !embedding(d) && fits.test(Js.truthy(d.get("file")) ? Js.string(d.get("file")) : "", meta(d)) && (best == null || size(d.get("bytes")) < size(best.get("bytes")))) best = d;
        if (best != null) { Map<String, Object> r = new LinkedHashMap<>(); r.put("file", path(best.get("file"), k.dir)); r.put("bytes", Js.truthy(best.get("bytes")) ? best.get("bytes") : 0.0); if (best.containsKey("meta")) r.put("meta", best.get("meta")); return r; }
        for (Map<String, Object> s : k.scan)
            if (fits.test(Js.truthy(s.get("path")) ? Js.string(s.get("path")) : "", null) && (best == null || size(s.get("bytes")) < size(best.get("bytes")))) best = s;
        if (best != null) { Map<String, Object> r = new LinkedHashMap<>(); r.put("file", best.get("path")); r.put("bytes", Js.truthy(best.get("bytes")) ? best.get("bytes") : 0.0); return r; }
        @SuppressWarnings("unchecked") Map<String, Object> seen = m.get("draftSeen") instanceof Map ? (Map<String, Object>) m.get("draftSeen") : null;
        if (seen != null && Js.truthy(seen.get("file")) && fits.test(Js.string(seen.get("file")), null)) { Map<String, Object> r = new LinkedHashMap<>(); r.put("file", seen.get("file")); r.put("bytes", Js.truthy(seen.get("bytes")) ? seen.get("bytes") : 0.0); return r; }
        return null;
    }
    /** embedding models and rerankers never chat, so they are never a draft */
    public static boolean embedding(Map<String, Object> m) {
        return Pattern.compile("(?i)embedding|rerank").matcher(Js.string(Js.truthy(m.get("file")) ? m.get("file") : "") + " " + Js.string(Js.truthy(m.get("name")) ? m.get("name") : "")).find();
    }

    /** a start-script line that looks for a draft never added to the catalogue: the smallest same-family file of 1.5B or
     *  less in ~/models and the models folder (llama-server checks the vocabulary itself; a wrong guess steps down) */
    public static String draftFind(Map<String, Object> m, Object dir) {
        Object[] me = familyOf(m == null ? null : m.get("file")); if (me == null || (Double) me[1] <= 1.5) return "";
        String rx = "^" + ((String) me[0]).replaceAll("[.\\\\\\[\\]()*+?^$|{}]", "\\\\$0") + "[-_.](0(\\.[0-9]+)?|1(\\.[0-5])?)b([-_.][^/]*)?\\.gguf";
        List<String> dirs = new ArrayList<>(List.of(Flags.sq(Flags.TERMUX_MODELS)));
        if (Js.truthy(dir) && !Flags.TERMUX_MODELS.equals(dir)) dirs.add(Flags.sq(dir));
        return "if [ -z \"$DR\" ]; then for d in " + String.join(" ", dirs) + "; do [ -d \"$d\" ] || continue; c=$(ls -1Sr \"$d\" 2>/dev/null | grep -iE " + Flags.sq(rx)
            + " | grep -iE \"[.]gguf$\" | grep -viE \"lora|mmproj\" | head -n 1); [ -n \"$c\" ] && { DR=\"$d/$c\"; echo \"NOTE draft model found in $d: $c\"; break; }; done; fi\n";
    }

    /** a draft stops at the first token it is less than 75% sure of (llama.cpp's own default before upstream's 0) */
    public static final String DRAFT_PMIN = "0.75";

    /** the draft model's own settings: where the main model runs, on its threads, with its KV cache type */
    public static String draftFlags(Map<String, Object> tu) {
        List<String> f = new ArrayList<>(List.of("-ngld " + ("cpu".equals(tu.get("backend")) ? 0 : 99), "-td " + Js.string(tu.get("threads"))));
        if (Flags.advOk(tu, "tb")) f.add("-tbd " + Js.string(Flags.adv(tu, "tb")));
        Object ctk = tu.get("ctk"); if (Js.truthy(ctk) && !"f16".equals(ctk)) f.add("-ctkd " + Js.string(ctk) + " -ctvd " + Js.string(ctk));
        f.add("--spec-draft-p-min " + DRAFT_PMIN);
        return String.join(" ", f);
    }

    /** mode, the draft found (only asked for with mode draft; null for none) and the script lines */
    public static final class Opts { public final String mode, sh; public final Map<String, Object> draft; public final boolean asked; Opts(String mode, Map<String, Object> d, boolean asked, String sh) { this.mode = mode; this.draft = d; this.asked = asked; this.sh = sh; } }

    public static Opts opts(Map<String, Object> m, Map<String, Object> tu, Known k) {
        String mode = Flags.advOk(tu, "spec") ? Js.string(Flags.adv(tu, "spec")) : "auto";
        if ("off".equals(mode)) return new Opts(mode, null, false, "SPEC=\"\"; SPECMIN=\"\"; SPECOLD=\"\"; SPECT=off\n");
        boolean useDraft = "draft".equals(mode); Map<String, Object> d = useDraft ? draftFor(m, k) : null;
        String nmax = Flags.advOk(tu, "dmax") ? Js.string(Flags.adv(tu, "dmax")) : "3", find = useDraft ? draftFind(m, k.dir) : "";
        boolean auto = "auto".equals(mode);
        return new Opts(mode, d, true, "SPEC=\"\"; SPECMIN=\"\"; SPECOLD=\"\"; SPECT=\"\"; MD=\"\"; DX=\"\"; DR=" + Flags.sq(d != null ? d.get("file") : "") + "\n"
            + (auto || "mtp".equals(mode) ? "[ \"$MTPN\" -gt 0 ] 2>/dev/null && SPECT=draft-mtp\n" : "")
            + ("mtp".equals(mode) ? "[ -z \"$SPECT\" ] && echo \"NOTE this model file has no MTP head; speculative decoding is off for it\"\n" : "")
            + (useDraft && !find.isEmpty() ? "[ -z \"$SPECT\" ] && { " + find.replaceFirst("\n\\z", "") + "; }\n" : "")
            + (useDraft ? "[ -z \"$SPECT\" ] && [ -n \"$DR\" ] && [ -f \"$DR\" ] && { SPECT=draft-simple; MD=\"-md $DR\"; DX=" + Flags.sq(" " + draftFlags(tu)) + "; SPECOLD=\"-md $DR --draft-max " + nmax + "\"; }\n" : "")
            + (auto || "ngram".equals(mode) ? "SPECT=\"${SPECT:+$SPECT,}ngram-simple\"\n" : "")
            + "[ -n \"$SPECT\" ] && SPEC=\"--spec-type $SPECT $MD\"; case \"$SPECT\" in *draft-*) SPEC=\"$SPEC --spec-draft-n-max " + nmax + "\";; esac\n"
            + "SPECMIN=\"$SPEC\"; [ -n \"$DX\" ] && SPEC=\"$SPEC$DX\"\n");
    }
}
