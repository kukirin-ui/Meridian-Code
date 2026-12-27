package meridian.reach;

/** An answer over the cap is an error. A shorter copy is never reported as the whole answer. */
public final class HttpLimit {
    public static final int MAX = 1000000;
    private HttpLimit() { }

    public static String tooBig(int total) {
        if (total > MAX) return "The answer is larger than " + MAX + " bytes, so Reach did not keep it.";
        return null;
    }
}
