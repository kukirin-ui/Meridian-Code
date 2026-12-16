package com.meridian.shell;

/** Pure decision logic for reconciling a persisted profile with the observed foreground app. */
public final class ProfileWatchState {
    private ProfileWatchState() { }

    /**
     * A saved owner-settings snapshot belongs to savedFor. Restore it when that package is no longer
     * the foreground package, or when its profile has been removed. This also handles service-process
     * recreation, where the in-memory current package starts empty.
     */
    public static boolean needsRestore(String savedFor, String foreground, boolean foregroundHasProfile) {
        return savedFor != null && !savedFor.isEmpty()
            && (!savedFor.equals(foreground) || !foregroundHasProfile);
    }
}
