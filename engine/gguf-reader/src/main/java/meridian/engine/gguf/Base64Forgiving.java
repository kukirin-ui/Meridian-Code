package meridian.engine.gguf;

/** atob()'s base64 (WHATWG "forgiving-base64 decode"): padding is optional, a stray "=" or a length of 4n+1 is refused. */
final class Base64Forgiving {
    private Base64Forgiving() { }
    private static final String A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    /** null when atob would throw */
    static byte[] decode(String s) {
        s = s.replaceAll("[\\t\\n\\f\\r ]", "");
        if (s.length() % 4 == 0) { if (s.endsWith("==")) s = s.substring(0, s.length() - 2); else if (s.endsWith("=")) s = s.substring(0, s.length() - 1); }
        if (s.length() % 4 == 1) return null;
        byte[] out = new byte[s.length() * 3 / 4]; int buf = 0, bits = 0, n = 0;
        for (int i = 0; i < s.length(); i++) {
            int v = A.indexOf(s.charAt(i)); if (v < 0) return null;
            buf = buf << 6 | v; bits += 6;
            if (bits >= 8) { bits -= 8; out[n++] = (byte) (buf >> bits); buf &= (1 << bits) - 1; }
        }
        return n == out.length ? out : java.util.Arrays.copyOf(out, n);
    }
}
