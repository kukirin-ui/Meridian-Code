public class Stats {
    /** the whole-number average of xs */
    public static int avg(int[] xs) {
        int s = 0;
        for (int x : xs) s += x;
        return s / xs.length;
    }
}
