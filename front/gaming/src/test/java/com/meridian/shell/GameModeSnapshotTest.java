package com.meridian.shell;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public final class GameModeSnapshotTest {
    @Test public void parsesCurrentModeFromListModesOutput() {
        assertEquals("battery", GameModeSnapshot.currentMode(
            "com.example.game current mode: battery, available game modes: [standard,performance,battery]"));
    }

    @Test public void parsesCustomAndStandardModes() {
        assertEquals("custom", GameModeSnapshot.currentMode("pkg current mode: CUSTOM, available game modes: [custom]"));
        assertEquals("standard", GameModeSnapshot.currentMode("pkg current mode: standard, available game modes: [standard]"));
    }

    @Test public void rejectsUnknownOutput() {
        assertEquals("", GameModeSnapshot.currentMode("Error: unknown command"));
        assertEquals("", GameModeSnapshot.currentMode(null));
    }

    @Test public void restoresOnlySupportedModesAndDefaultsLegacySnapshots() {
        assertEquals("battery", GameModeSnapshot.restoreMode("battery"));
        assertEquals("performance", GameModeSnapshot.restoreMode("performance"));
        assertEquals("custom", GameModeSnapshot.restoreMode("custom"));
        assertEquals("standard", GameModeSnapshot.restoreMode("unsupported"));
        assertEquals("standard", GameModeSnapshot.restoreMode(null));
    }
}
