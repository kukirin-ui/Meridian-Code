package com.meridian.shell;

/** Shared policy for deciding whether a heat-limited benchmark may continue. */
public final class ThermalLimit {
    private ThermalLimit() { }

    /**
     * Returns true when the threshold is reached or when no trustworthy reading exists.
     * Invalid entries are ignored, but an entirely invalid/empty sample fails closed.
     */
    public static boolean reached(double[] celsius, float limitC) {
        if (celsius == null || celsius.length == 0
                || Float.isNaN(limitC) || Float.isInfinite(limitC)) return true;
        double hottest = Double.NEGATIVE_INFINITY;
        boolean known = false;
        for (double value : celsius) {
            if (Double.isNaN(value) || Double.isInfinite(value)) continue;
            known = true;
            if (value > hottest) hottest = value;
        }
        return !known || hottest >= limitC;
    }
}
