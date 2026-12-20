// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation;

/**
 * Value {@code elevationState()} returns to family apps.
 * Gaming treats {@code 1} as the helper being up. Internal {@link Elevation#STATE_RUNNING}
 * is {@code 2}, so the binder must not pass that number through.
 */
public final class BinderState {
    private BinderState() {}

    public static int forClient(int internal) {
        // Elevation.STATE_RUNNING is 2. Family apps treat 1 as "helper up".
        if (internal == 2) return 1;
        // Elevation.STATE_CONNECTED is 1. Family apps treat 0 as "adb only".
        if (internal == 1) return 0;
        return -1;
    }
}
