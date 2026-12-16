package com.meridian.shell;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Parses the current mode reported by cmd game list-modes before Gaming applies performance mode. */
public final class GameModeSnapshot {
    private static final Pattern CURRENT = Pattern.compile(
        "(?i)\\bcurrent\\s+mode:\\s*(standard|performance|battery|custom|unsupported)\\b");

    private GameModeSnapshot() { }

    public static String currentMode(String output) {
        if (output == null) return "";
        Matcher matcher = CURRENT.matcher(output);
        return matcher.find() ? matcher.group(1).toLowerCase(Locale.ROOT) : "";
    }

    /** Only modes accepted by cmd game mode are restorable; old snapshots default to standard. */
    public static String restoreMode(String saved) {
        if (saved == null) return "standard";
        String mode = saved.toLowerCase(Locale.ROOT);
        return "standard".equals(mode) || "performance".equals(mode) || "battery".equals(mode) || "custom".equals(mode)
            ? mode : "standard";
    }
}
