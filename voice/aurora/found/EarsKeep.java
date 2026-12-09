// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/auralis/EarsKeep.java, whole file (lines 1-40)
package com.meridian.core.auralis;

/**
 * 3.0.15: Aurora's ears stay on across updates, reboots and Android stopping Core. Pure (no Android): EarsKeepTest checks it.
 *
 * Why: before this, listening (and with it the wake word "Aurora") was on only from the moment you tapped Start listening
 * until Core's process ended. Every update of Core ends that process, so after each update she no longer heard her name,
 * and nothing turned her ears back on. Now Core remembers that you want her to listen ("wanted", until you tap Stop) and
 * turns the ears back on as soon as Android allows it.
 *
 * What Android allows (Android 14+, also Android 17 / One UI 9): a microphone foreground service may start only while the
 * app has a visible screen, or from one of the documented exemptions; never from BOOT_COMPLETED or MY_PACKAGE_REPLACED.
 * The exemptions used here: a tap on Core's own notification, and a PendingIntent sent by another (visible) family app.
 *   START    Core is in front (or a family app in front sends Core's PendingIntent): start now
 *   NOTIFY   Core is in the background (after an update or a reboot): show a quiet notification, a tap turns them on
 *   NONE     you did not ask her to listen, they are already on, or the microphone is not allowed (only you can allow it)
 */
public final class EarsKeep {
    private EarsKeep() { }

    public enum Act { NONE, START, NOTIFY }

    public static Act decide(boolean wanted, boolean running, boolean permission, boolean visible) {
        if (!wanted || running || !permission) return Act.NONE;
        return visible ? Act.START : Act.NOTIFY;
    }

    /** Why the ears are off, in one sentence the pages show (null: they are on, or you turned them off). */
    public static String why(boolean wanted, boolean running, boolean permission, boolean wakeReady, boolean earsReady) {
        if (running) {
            if (!earsReady) return "Aurora's ears (speech to text) are not on this phone: download them in Core's setup.";
            if (!wakeReady) return "Her wake word is not on this phone: she hears you only with the microphone button.";
            return null;
        }
        if (!permission) return "The microphone is not allowed for Meridian Core: allow it, then tap the microphone.";
        if (wanted) return "Android stopped her ears (an update or a restart): tap the microphone or Core's notification to turn them on.";
        return null;
    }
}
