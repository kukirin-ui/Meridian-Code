package meridian.reach;

final class ManualClock implements Clock {
    long t = 1_700_000_000_000L;
    long slept;
    @Override public long now() { return t; }
    @Override public void sleep(long ms) { slept += ms; t += ms; }
}
