package meridian.agent.turn;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Which pages fetch_url may open: links the owner shared, or returned by a search in this conversation, written in Java
 * from the old shell's smali (agent/FetchAllowlist). A host the owner wrote in a message is allowed too.
 */
public final class FetchAllowlist {
    public static final String REFUSAL = "fetch_url can only open public HTTPS links the user shared or URLs returned by search in this conversation. Search first, then fetch one of the returned URLs exactly as given.";
    private static final Pattern HTTP = Pattern.compile("https?://[^\\s<>\"'()\\[\\]]+", Pattern.CASE_INSENSITIVE);
    private static final Pattern PARTS = Pattern.compile("^https?://([^/?#\\s]+)([^?#\\s]*)(\\?[^#\\s]*)?", Pattern.CASE_INSENSITIVE);

    private final Set<String> keys = new HashSet<>();
    private final String userText;

    public FetchAllowlist(Collection<String> urls, Collection<String> userMessages) {
        if (urls != null) for (String u : urls) { String k = key(u); if (k != null) keys.add(k); }
        StringBuilder b = new StringBuilder();
        if (userMessages != null) for (String m : userMessages) b.append(m).append('\n');
        userText = b.toString().toLowerCase(Locale.US).replace("www.", "");
    }

    /** the authority without user info, www., :80 or :443, lower case; null when blank */
    private static String authority(String a) {
        if (a == null) return null;
        a = a.substring(a.lastIndexOf('@') + 1).toLowerCase(Locale.US).replaceFirst("^www\\.", "").replaceFirst(":80$", "").replaceFirst(":443$", "");
        for (int i = 0; i < a.length(); ) { int cp = a.codePointAt(i); if (!Character.isWhitespace(cp)) return a; i += Character.charCount(cp); }
        return null;
    }

    private static String host(String url) {
        Matcher m = PARTS.matcher(url.trim());
        if (!m.find()) return null;
        String a = authority(m.group(1));
        if (a == null) return null;
        if (a.contains(":")) a = a.substring(0, a.indexOf(':'));
        return a.contains(".") ? a : null;
    }

    /** authority + path (no trailing slash) + query; an absent query is written "null", as the old shell did */
    public static String key(String url) {
        if (url == null) return null;
        Matcher m = PARTS.matcher(url.trim());
        if (!m.find()) return null;
        String a = authority(m.group(1));
        if (a == null) return null;
        StringBuilder b = new StringBuilder();
        b.append(a).append(m.group(2).replaceAll("/$", "")).append(m.group(3));
        return b.toString();
    }

    public static List<String> urlsIn(String s) {
        List<String> l = new ArrayList<>();
        if (s == null) return l;
        Matcher m = HTTP.matcher(s);
        while (m.find()) l.add(m.group().replaceAll("[.,;:!?]+$", ""));
        return l;
    }

    public void addUrl(String u) { String k = key(u); if (k != null) keys.add(k); }
    public boolean hasKnownUrls() { return !keys.isEmpty(); }

    public boolean permits(String url) {
        String k = key(url);
        if (k == null) return false;
        if (keys.contains(k)) return true;
        String h = host(url);
        if (h == null) return false;
        return Pattern.compile("(?<![a-z0-9.-])" + Pattern.quote(h) + "(?![a-z0-9-])").matcher(userText).find();
    }
}
