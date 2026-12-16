package com.meridian.shell;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public final class UsageForegroundStateTest {
    @Test public void resumedActivityStaysForegroundUntilPaused() {
        UsageForegroundState state = new UsageForegroundState();
        state.resumed("com.game.a", "GameActivity");
        assertEquals("com.game.a", state.foreground());
        assertEquals("com.game.a", state.foreground());
        state.paused("com.game.a", "GameActivity");
        assertEquals("", state.foreground());
    }

    @Test public void latestResumedPackageWinsAndPausingAnOlderPackageDoesNotClearIt() {
        UsageForegroundState state = new UsageForegroundState();
        state.resumed("com.game.a", "A");
        state.resumed("com.game.b", "B");
        state.paused("com.game.a", "A");
        assertEquals("com.game.b", state.foreground());
    }

    @Test public void pausingOneActivityKeepsAnotherActivityInSamePackage() {
        UsageForegroundState state = new UsageForegroundState();
        state.resumed("com.game.a", "First");
        state.resumed("com.game.a", "Second");
        state.paused("com.game.a", "First");
        assertEquals("com.game.a", state.foreground());
    }

    @Test public void pauseWithoutClassNameClearsThatPackageOnly() {
        UsageForegroundState state = new UsageForegroundState();
        state.resumed("com.game.a", "A");
        state.resumed("com.game.b", "B");
        state.paused("com.game.a", null);
        assertEquals("com.game.b", state.foreground());
    }

    @Test public void deviceShutdownClearsAllPreviouslyResumedActivities() {
        UsageForegroundState state = new UsageForegroundState();
        state.resumed("com.game.a", "A");
        state.resumed("com.game.b", "B");
        state.clear();
        assertEquals("", state.foreground());
    }

    @Test public void activityCanResumeNormallyAfterShutdownReset() {
        UsageForegroundState state = new UsageForegroundState();
        state.resumed("com.game.a", "A");
        state.clear();
        state.resumed("com.game.b", "B");
        assertEquals("com.game.b", state.foreground());
    }
}
