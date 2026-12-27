package meridian.reach;

/** The page is freed 4 s after it leaves the front, and kept when the owner comes back before that. */
public final class Rest {
    public static final long FREE_MS = 4000L;
    private long leftAt;
    private boolean away;
    private boolean gone;

    public void left(long now) { away = true; gone = false; leftAt = now; }
    public void back(long now) { away = false; gone = false; }
    public boolean due(long now) { return away && !gone && leftAt > 0 && now - leftAt >= FREE_MS; }
    public void free() { gone = true; }
    public boolean gone() { return gone; }
}
