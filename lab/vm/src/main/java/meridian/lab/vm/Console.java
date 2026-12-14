package meridian.lab.vm;

import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What the VM printed, as numbered lines the page asks for after the last one it has. Bytes come in pieces from the VM's
 * console and log streams; each source keeps its own unfinished line, decoded as UTF-8 (a broken sequence becomes U+FFFD,
 * a sequence split between pieces is kept whole). Terminal colour and cursor codes (ESC [ ... letter) are taken out, a
 * carriage return ends nothing, and a line longer than MAX_LINE is cut. Only the last MAX_LINES lines are kept; the page
 * hears how many it missed.
 */
public final class Console {
    public static final int MAX_LINES = 4000, MAX_LINE = 2048;

    /** One source of bytes: the console or the log. */
    public final class Source {
        private final String tag;
        private final CharsetDecoder dec = StandardCharsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPLACE).onUnmappableCharacter(CodingErrorAction.REPLACE);
        private final ByteBuffer in = ByteBuffer.allocate(8192);
        private final CharBuffer out = CharBuffer.allocate(8192);
        private final StringBuilder line = new StringBuilder();
        private int esc;   /* 0 text, 1 after ESC, 2 inside ESC [ */

        Source(String tag) { this.tag = tag; }

        /** n bytes from b */
        public void feed(byte[] b, int off, int n) {
            synchronized (Console.this) {
                while (n > 0) {
                    int k = Math.min(n, in.remaining());
                    in.put(b, off, k);
                    off += k; n -= k;
                    in.flip();
                    while (dec.decode(in, out, false).isOverflow()) drain();
                    drain();
                    in.compact();
                }
            }
        }

        /** the stream ended: an unfinished line is kept as it is */
        public void end() {
            synchronized (Console.this) {
                in.flip();
                while (dec.decode(in, out, true).isOverflow()) drain();
                while (dec.flush(out).isOverflow()) drain();
                drain();
                in.clear();
                dec.reset();
                if (line.length() > 0) push(tag, line);
            }
        }

        private void drain() {
            out.flip();
            while (out.hasRemaining()) {
                char c = out.get();
                if (esc == 1) { esc = c == '[' ? 2 : 0; continue; }
                if (esc == 2) { if (c >= '@' && c <= '~') esc = 0; continue; }
                if (c == 0x1b) { esc = 1; continue; }
                if (c == '\n') { push(tag, line); continue; }
                if (c == '\r' || (c < 32 && c != '\t')) continue;
                if (line.length() < MAX_LINE) line.append(c);
            }
            out.clear();
        }
    }

    private final ArrayDeque<String[]> lines = new ArrayDeque<>();
    private long next;   /* the number the next line gets */

    public Source source(String tag) { return new Source(tag); }

    /** A line Parallel itself adds (what it did, what Android said). */
    public synchronized void note(String text) { push("lab", new StringBuilder(text.length() > MAX_LINE ? text.substring(0, MAX_LINE) : text)); }

    public synchronized void clear() { lines.clear(); }

    private void push(String tag, StringBuilder text) {
        lines.addLast(new String[] { tag, text.toString() });
        text.setLength(0);
        next++;
        while (lines.size() > MAX_LINES) lines.removeFirst();
    }

    /** Lines numbered from since on: {"next": N, "missed": M, "lines": [{"n", "src", "text"}]}; at most limit lines. */
    public synchronized Map<String, Object> since(long since, int limit) {
        long first = next - lines.size();
        long from = Math.max(since, first);
        List<Object> out = new ArrayList<>();
        long n = first;
        for (String[] l : lines) {
            if (n >= from && out.size() < limit) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("n", n); m.put("src", l[0]); m.put("text", l[1]);
                out.add(m);
            }
            n++;
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("next", from + out.size());
        r.put("missed", Math.max(0, first - Math.max(0, since)));
        r.put("lines", out);
        return r;
    }
}
