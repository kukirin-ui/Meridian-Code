package meridian.kernel.care;

/**
 * The grey zone of upkeep: no fixed rules, a score. Each task says how urgent it is now (0..1), what it is worth (0..1)
 * and what it costs (0..1). The moment's load (0 idle, cool and charging .. 1 hot, busy, on battery) scales the cost.
 * The arm of the task (how often it finished well before) scales the benefit. Run what scores above zero, best first.
 */
public final class Care {
    private Care() { }

    public static double score(double urgency, double benefit, double cost, double load, double armMean) {
        return urgency * benefit * (0.5 + armMean) - cost * (0.25 + 1.5 * load);
    }

    /**
     * The moment's load from what Core can see: thermal status (Android's 0 none .. 6 shutdown), battery level (0..100),
     * charging, screen on, a game in front. A game in front or a hot phone is never a moment for upkeep.
     */
    public static double load(int thermal, int battery, boolean charging, boolean screenOn, boolean game) {
        if (game || thermal >= 3) return 1;
        double l = 0.12 * thermal + (screenOn ? 0.35 : 0) + (charging ? 0 : 0.25) + (battery < 30 ? 0.3 : 0);
        return Math.max(0, Math.min(1, l));
    }
}
