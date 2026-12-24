package meridian.peer.online;

import java.util.Map;

/** What an agent wants to do, in the words the owner reads before he allows it: everything it sent, nothing hidden. */
public final class Asked {
    private Asked() { }

    /** each argument whole; a sign that does not show on a screen, or turns the line around, stands as its number */
    public static String words(Map<String, Object> args) {
        StringBuilder s = new StringBuilder();
        for (Map.Entry<String, Object> e : args.entrySet()) {
            String v = String.valueOf(e.getValue()); if (s.length() > 0) s.append('\n');
            plain(s, e.getKey()); s.append(v.indexOf('\n') >= 0 ? ":\n" : ": "); plain(s, v);
        }
        return s.toString();
    }
    private static void plain(StringBuilder s, String v) {
        v.codePoints().forEach(c -> {
            int t = Character.getType(c);
            if (c == '\n' || c == '\t' || t != Character.CONTROL && t != Character.FORMAT && t != Character.UNASSIGNED && t != Character.PRIVATE_USE && t != Character.SURROGATE) s.appendCodePoint(c);
            else s.append("[U+").append(String.format("%04X", c)).append(']');
        });
    }
}
