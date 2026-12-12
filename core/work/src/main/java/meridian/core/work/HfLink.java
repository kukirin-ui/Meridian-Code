package meridian.core.work;

import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Any model from Hugging Face, by its link. Boot itself opens Hugging Face and the owner downloads into ~/models;
 * this class still pins a link when Core is given one (ports.get). The link must name one .gguf or .litertlm file
 * in a repository (…/resolve/… or …/blob/…). Hugging Face answers a HEAD request for the file with its size and SHA-256
 * (X-Linked-Size, X-Linked-ETag); those pin the download the same way the catalog's entries are pinned, so a file cut
 * off or changed on the way is not used. The request itself is CorePorts' (Android); this class only reads and checks.
 */
public final class HfLink {
    public final String repo, rev, path, name, url, kind;

    private HfLink(String repo, String rev, String path) {
        this.repo = repo; this.rev = rev; this.path = path;
        this.name = path.substring(path.lastIndexOf('/') + 1);
        this.url = "https://huggingface.co/" + repo + "/resolve/" + rev + "/" + path;
        this.kind = name.toLowerCase(Locale.ROOT).endsWith(".litertlm") ? "litertlm" : "gguf";
    }

    private static final Pattern LINK = Pattern.compile(
        "https://(?:www\\.)?huggingface\\.co/([A-Za-z0-9][A-Za-z0-9._-]{0,95})/([A-Za-z0-9][A-Za-z0-9._-]{0,95})/(?:resolve|blob)/([A-Za-z0-9._-]{1,64})/([A-Za-z0-9._/-]{1,300})");

    /** the file a link names, or IllegalArgumentException saying what is wrong with it */
    public static HfLink parse(String link) {
        String s = link == null ? "" : link.trim();
        int q = s.indexOf('?'); if (q >= 0) s = s.substring(0, q);
        Matcher m = LINK.matcher(s);
        if (!m.matches()) throw new IllegalArgumentException("not a link to one file on huggingface.co (…/resolve/… or …/blob/…)");
        String path = m.group(4);
        if (path.contains("..") || path.startsWith("/") || path.endsWith("/") || path.contains("//")) throw new IllegalArgumentException("the file path in the link is not usable");
        String low = path.toLowerCase(Locale.ROOT);
        if (!low.endsWith(".gguf") && !low.endsWith(".litertlm")) throw new IllegalArgumentException("the link is not a .gguf or .litertlm model file");
        if (low.matches(".*-\\d{5}-of-\\d{5}\\.gguf")) throw new IllegalArgumentException("this model is split into parts; pick a file that is one piece");
        if (low.contains("mmproj")) throw new IllegalArgumentException("this is a vision projector, not a model");
        HfLink h = new HfLink(m.group(1) + "/" + m.group(2), m.group(3), path);
        if (!h.name.matches("[A-Za-z0-9._-]{1,180}") || h.name.startsWith(".")) throw new IllegalArgumentException("the model file's name is not usable");
        return h;
    }

    /** size and SHA-256 from Hugging Face's answer to a HEAD request (header names in any case); null when it gave none */
    public static long[] sizeOf(Map<String, String> headers) {
        String v = header(headers, "x-linked-size");
        if (v == null) return null;
        try { long n = Long.parseLong(v.trim()); return n > 0 ? new long[] { n } : null; } catch (NumberFormatException e) { return null; }
    }

    public static String shaOf(Map<String, String> headers) {
        String v = header(headers, "x-linked-etag");
        if (v == null) return null;
        v = v.trim(); if (v.startsWith("W/")) v = v.substring(2);
        v = v.replace("\"", "").toLowerCase(Locale.ROOT);
        return v.matches("[0-9a-f]{64}") ? v : null;
    }

    private static String header(Map<String, String> h, String k) {
        if (h == null) return null;
        for (Map.Entry<String, String> e : h.entrySet()) if (e.getKey() != null && e.getKey().equalsIgnoreCase(k)) return e.getValue();
        return null;
    }
}
