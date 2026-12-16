package com.meridian.shell;

import java.util.ArrayList;
import java.util.Locale;

/** Parses Android gfxinfo framestats by the FrameCompleted header, not a version-specific column number. */
public final class FrameStatsParser {
    private static final long MIN_TIMESTAMP_NS = 1_000_000L;
    private static final int MAX_SAMPLES = 120;

    private FrameStatsParser() { }

    /** Returns measured frames/second, or null when the output has no trustworthy frame series. */
    public static Double fps(String output) {
        if (output == null || output.length() == 0) return null;
        String[] lines = output.split("\\r?\\n");
        boolean profile = false;
        int completedColumn = -1;
        ArrayList<Long> stamps = new ArrayList<Long>();
        long previous = Long.MIN_VALUE;
        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.startsWith("---PROFILEDATA---")) {
                profile = true;
                continue;
            }
            if (!profile || trimmed.length() == 0 || trimmed.startsWith("---")) continue;
            String[] columns = line.split(",", -1);
            int headerColumn = -1;
            for (int i = 0; i < columns.length; i++) {
                if ("framecompleted".equals(columns[i].trim().toLowerCase(Locale.US))) {
                    headerColumn = i;
                    break;
                }
            }
            if (headerColumn >= 0) {
                completedColumn = headerColumn;
                previous = Long.MIN_VALUE;
                stamps.clear();
                continue;
            }
            if (completedColumn < 0 || columns.length <= completedColumn) continue;
            try {
                long stamp = Long.parseLong(columns[completedColumn].trim());
                if (stamp > MIN_TIMESTAMP_NS && (previous == Long.MIN_VALUE || stamp > previous)) {
                    stamps.add(Long.valueOf(stamp));
                    previous = stamp;
                }
            } catch (NumberFormatException ignored) {
                // Header-adjacent labels and incomplete rows are not frame samples.
            }
        }
        if (stamps.size() < 4) return null;
        int count = Math.min(stamps.size(), MAX_SAMPLES);
        long first = stamps.get(stamps.size() - count).longValue();
        long last = stamps.get(stamps.size() - 1).longValue();
        double seconds = (last - first) / 1.0E9;
        if (seconds < 0.05 || Double.isNaN(seconds) || Double.isInfinite(seconds)) return null;
        double result = (count - 1) / seconds;
        return result > 0 && !Double.isInfinite(result) && !Double.isNaN(result) ? Double.valueOf(result) : null;
    }
}
