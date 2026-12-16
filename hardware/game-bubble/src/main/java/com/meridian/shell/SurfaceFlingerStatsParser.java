package com.meridian.shell;

import java.util.ArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads only the averageFPS value from the exact package layer in a SurfaceFlinger timestats dump. */
public final class SurfaceFlingerStatsParser {
    private static final Pattern PACKAGE = Pattern.compile("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+");
    private static final Pattern FPS = Pattern.compile("(?i)^averageFPS\\s*=\\s*([0-9]+(?:\\.[0-9]+)?)$");
    private static final Pattern FRAMES = Pattern.compile("(?i)^totalFrames\\s*=\\s*([0-9]+)$");

    private SurfaceFlingerStatsParser() { }

    public static Double fps(String dump, String packageName) {
        if (dump == null || packageName == null || !PACKAGE.matcher(packageName).matches()) return null;
        ArrayList<Double> candidates = new ArrayList<Double>();
        String[] lines = dump.split("\\r?\\n");
        boolean matching = false;
        boolean preferred = false;
        long totalFrames = -1L;
        Double average = null;
        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.regionMatches(true, 0, "layerName", 0, "layerName".length())) {
                if (matching && average != null && totalFrames != 0L) {
                    candidates.add(average);
                }
                int equals = trimmed.indexOf('=');
                String layer = equals < 0 ? "" : trimmed.substring(equals + 1).trim();
                matching = containsExactPackage(layer, packageName);
                preferred = matching && (layer.contains("SurfaceView[") || layer.contains("BLASTBufferQueue("));
                totalFrames = -1L;
                average = null;
                continue;
            }
            if (!matching) continue;
            Matcher frames = FRAMES.matcher(trimmed);
            if (frames.matches()) {
                try { totalFrames = Long.parseLong(frames.group(1)); }
                catch (NumberFormatException ignored) { totalFrames = 0L; }
                continue;
            }
            Matcher fps = FPS.matcher(trimmed);
            if (fps.matches()) {
                try {
                    double value = Double.parseDouble(fps.group(1));
                    if (value > 0d && value <= 1000d && !Double.isInfinite(value) && !Double.isNaN(value)) average = Double.valueOf(value);
                } catch (NumberFormatException ignored) { average = null; }
            }
        }
        if (matching && average != null && totalFrames != 0L) candidates.add(average);
        if (candidates.isEmpty()) return null;
        // A dump may contain multiple layers for one package. Prefer an unambiguous app render surface.
        // If there are multiple candidate values, refusing is safer than reporting an arbitrary layer.
        if (candidates.size() != 1) return null;
        return candidates.get(0);
    }

    private static boolean containsExactPackage(String layer, String packageName) {
        int from = 0;
        while (from < layer.length()) {
            int at = layer.indexOf(packageName, from);
            if (at < 0) return false;
            int end = at + packageName.length();
            boolean left = at == 0 || isLeftBoundary(layer.charAt(at - 1));
            boolean right = end == layer.length() || isRightBoundary(layer.charAt(end));
            if (left && right) return true;
            from = end;
        }
        return false;
    }

    private static boolean isLeftBoundary(char c) {
        return c == '[' || c == '(' || c == ':' || c == '=' || Character.isWhitespace(c);
    }

    private static boolean isRightBoundary(char c) {
        return c == '/' || c == ']' || c == ')' || c == '@' || c == '#' || c == ':' || Character.isWhitespace(c);
    }
}
