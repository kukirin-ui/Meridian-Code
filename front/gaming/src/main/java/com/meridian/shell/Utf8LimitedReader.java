package com.meridian.shell;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;

/** UTF-8 stream reader with a strict character cap and no split surrogate pair at the cap. */
public final class Utf8LimitedReader {
    private Utf8LimitedReader() { }

    public static String read(InputStream in, int maxChars) throws IOException {
        if (maxChars < 0 || maxChars == Integer.MAX_VALUE) throw new IllegalArgumentException("maxChars");
        if (in == null) return "";
        int target = maxChars + 1; // one look-ahead character lets us avoid cutting a supplementary code point
        StringBuilder out = new StringBuilder(Math.min(target, 8192));
        try (Reader reader = new InputStreamReader(in, StandardCharsets.UTF_8)) {
            char[] buf = new char[2048];
            while (out.length() < target) {
                int n = reader.read(buf, 0, Math.min(buf.length, target - out.length()));
                if (n < 0) break;
                if (n == 0) continue;
                out.append(buf, 0, n);
            }
        }
        int end = Math.min(maxChars, out.length());
        if (end > 0 && end < out.length()
                && Character.isHighSurrogate(out.charAt(end - 1))
                && Character.isLowSurrogate(out.charAt(end))) end--;
        return out.substring(0, end);
    }
}
