package meridian.reach;

/** One deadline for the whole call. A read does not get the full time again. */
public final class HttpDeadline {
    private final long startNs;
    private final int totalMs;

    public HttpDeadline(long startNs, int totalMs) {
        this.startNs = startNs;
        this.totalMs = totalMs < 1 ? 1 : totalMs;
    }

    public int remaining(long nowNs) {
        long usedMs = (nowNs - startNs) / 1000000L;
        long left = totalMs - usedMs;
        if (left < 1) return 0;
        if (left > Integer.MAX_VALUE) return Integer.MAX_VALUE;
        return (int) left;
    }

    public boolean expired(long nowNs) { return remaining(nowNs) == 0; }
}
