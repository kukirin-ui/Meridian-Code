public class Money {
    /** pct percent of total, rounded down */
    public static int percentOf(int total, int pct) {
        return total * pct / 10;
    }
}
