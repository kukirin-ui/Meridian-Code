package meridian.fetch.pdf;

/** Which pages are read, in order, and when a PDF is a scan or too big or too old to read. */
public final class Pages {
    public static final int MAX_PAGES = 120;
    public static final int MAX_CHARS = 400000;
    public static final long MAX_BYTES = 100L * 1024 * 1024;
    public static final String TOO_OLD = "Reading PDF text needs Android 15 or newer. Copy the text and paste it instead.";
    public static final String TOO_BIG = "This PDF exceeds the 100 MB import limit.";
    public static final String SCAN = "This PDF has no readable text (it may be scanned images).";

    private Pages() { }

    public static String tooOld(int sdk) { return sdk < 35 ? TOO_OLD : null; }

    /** Exactly 100 MB is still read. One byte over is refused. */
    public static String tooBig(long bytes) { return bytes > MAX_BYTES ? TOO_BIG : null; }

    /** Page 0, then 1, then 2, and not past 120. */
    public static int[] order(int pageCount) {
        int n = Math.max(0, Math.min(pageCount, MAX_PAGES));
        int[] o = new int[n];
        for (int i = 0; i < n; i++) o[i] = i;
        return o;
    }

    /** A short text that was not cut is a scan. A cut, or 20 characters, is not. */
    public static String scan(String text, boolean truncated) {
        if (!truncated && (text == null || text.trim().length() < 20)) return SCAN;
        return null;
    }
}
