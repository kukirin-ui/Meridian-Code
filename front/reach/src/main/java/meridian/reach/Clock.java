package meridian.reach;

/** Time and waiting, handed in so a test does not sleep for real. */
public interface Clock {
    long now();
    void sleep(long ms);
}
