package com.meridian.shell;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class ProfileWatchStateTest {
    @Test public void keepsSnapshotWhenSameGameAndProfileRemainActiveAfterRestart() {
        assertFalse(ProfileWatchState.needsRestore("com.game.a", "com.game.a", true));
    }

    @Test public void restoresSnapshotWhenGameLeftBeforeServiceRestart() {
        assertTrue(ProfileWatchState.needsRestore("com.game.a", "", false));
    }

    @Test public void restoresBeforeSwitchingToAnotherProfile() {
        assertTrue(ProfileWatchState.needsRestore("com.game.a", "com.game.b", true));
    }

    @Test public void restoresWhenActiveGamesProfileWasDeleted() {
        assertTrue(ProfileWatchState.needsRestore("com.game.a", "com.game.a", false));
    }

    @Test public void doesNotRestoreWhenNoSnapshotExists() {
        assertFalse(ProfileWatchState.needsRestore("", "com.game.a", true));
        assertFalse(ProfileWatchState.needsRestore(null, "", false));
    }
}
