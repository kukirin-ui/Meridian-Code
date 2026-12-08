package meridian.engine.gguf;

/** UTF-8 as the browser's TextDecoder reads it (WHATWG Encoding): a leading BOM is dropped, every broken sequence is one U+FFFD. */
final class Utf8 {
    private Utf8() { }

    static String decode(byte[] b, int from, int to) {
        StringBuilder s = new StringBuilder(to - from);
        int i = from;
        if (to - from >= 3 && (b[i] & 0xff) == 0xef && (b[i + 1] & 0xff) == 0xbb && (b[i + 2] & 0xff) == 0xbf) i += 3;
        int cp = 0, need = 0, seen = 0, lower = 0x80, upper = 0xbf;
        while (i < to) {
            int x = b[i] & 0xff;
            if (need == 0) {
                i++;
                if (x <= 0x7f) { s.append((char) x); continue; }
                if (x >= 0xc2 && x <= 0xdf) { need = 1; cp = x & 0x1f; }
                else if (x >= 0xe0 && x <= 0xef) { if (x == 0xe0) lower = 0xa0; if (x == 0xed) upper = 0x9f; need = 2; cp = x & 0xf; }
                else if (x >= 0xf0 && x <= 0xf4) { if (x == 0xf0) lower = 0x90; if (x == 0xf4) upper = 0x8f; need = 3; cp = x & 0x7; }
                else s.append('�');
                continue;
            }
            if (x < lower || x > upper) {   // this byte is not part of the sequence: one U+FFFD, then read the byte again
                cp = need = seen = 0; lower = 0x80; upper = 0xbf; s.append('�'); continue;
            }
            i++; lower = 0x80; upper = 0xbf; cp = cp << 6 | (x & 0x3f);
            if (++seen == need) { s.appendCodePoint(cp); cp = need = seen = 0; }
        }
        if (need != 0) s.append('�');
        return s.toString();
    }
}
