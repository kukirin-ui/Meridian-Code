// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation;

import com.meridian.core.elevation.ElevationResult;

/**
 * Binder API published by Meridian Core to family apps (same signing cert,
 * guarded by the signature permission com.meridian.permission.ELEVATION).
 * Every call is forwarded to Core's helper (the shell user, or root when Core runs as root) and logged locally.
 * Nothing runs unless the calling app triggered it from a user action.
 */
interface IElevationService {
    /** 1 = helper up (shell uid), 0 = ADB connected but helper down, -1 = not connected. */
    int elevationState();

    /**
     * A shell command, run by the helper. Only for Meridian Core itself (its own uid): any other caller is refused and sends
     * runOp or runConfirmed instead.
     */
    ElevationResult runCommand(String command);

    /** Core UID only: am force-stop <pkg>. Family apps must use runOp or runConfirmed. */
    ElevationResult forceStop(String pkg);

    /** Core UID only: dumpsys <service> [args...]. */
    ElevationResult dumpsys(String service, in String[] args);

    /** Core UID only: cmd game mode <mode> <pkg> (e.g. performance/battery/standard). */
    ElevationResult setGameMode(String pkg, String mode);

    /** Core UID only: settings put <namespace> <key> <value> (namespace: system/secure/global). */
    ElevationResult settingsPut(String namespace, String key, String value);

    /**
     * Core UID only. Per-app priority the shell uid can actually set.
     * level is "high" or "normal".
     * high: standby active, Doze whitelist, game mode performance, background app ops.
     * normal puts those back.
     * The result text is the phone's own command output.
     */
    ElevationResult setPriority(String pkg, String level);

    /**
     * One of Core's typed operations (meridian.phone.elevation.Ops): op names it, args are its arguments, each checked
     * before Core builds the command from its own text. After the older calls so they keep their numbers.
     */
    ElevationResult runOp(String op, in String[] args);

    /**
     * A command the user read and approved in the calling app's own native dialog (com.meridian.shell.CoreAsync.confirmRun:
     * the dialog shows the exact text, and only its Run button, holding a one-time token the page never sees, sends it).
     * Logged with the caller marked as confirmed. Last in this file so the older calls keep their numbers.
     */
    ElevationResult runConfirmed(String command);
}
