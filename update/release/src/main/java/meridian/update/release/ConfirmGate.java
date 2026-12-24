package meridian.update.release;

/**
 * Shared state machine for Android's PackageInstaller confirmation screen.
 * Used by both Update and TermuxInstall so background confirmation intents are held until the app
 * returns to the foreground, and reopened if the user turned on "Allow from this source".
 */
public final class ConfirmGate<T> {
    public static final long OFFER_OPEN_MS = 15_000L;
    public static final long REOPEN_MIN_WAIT_MS = 2_000L;

    public interface Launcher<T> { boolean launch(T intent); }

    private T pending;
    private boolean shown;
    private boolean allowedWhenShown;
    private boolean front;
    private long shownAtMs;

    public synchronized boolean onPending(T intent, long nowMs, boolean allowedNow, Launcher<T> launcher) {
        if (intent == null) return false;
        pending = intent;
        shown = false;
        shownAtMs = nowMs;
        allowedWhenShown = allowedNow;
        if (!front) return false;
        return show(nowMs, allowedNow, launcher);
    }

    public synchronized boolean show(long nowMs, boolean allowedNow, Launcher<T> launcher) {
        if (pending == null) return false;
        if (!launcher.launch(pending)) return false;
        shown = true;
        shownAtMs = nowMs;
        allowedWhenShown = allowedNow;
        return true;
    }

    public synchronized boolean setFront(boolean on) {
        front = on;
        return on && pending != null;
    }

    public synchronized boolean isFront() {
        return front;
    }

    public synchronized boolean onResumeCheck(boolean allowedNow, long nowMs, Launcher<T> launcher) {
        if (!front || !reopenOnReturn(pending != null, shown, allowedNow, allowedWhenShown, nowMs - shownAtMs)) return false;
        return show(nowMs, allowedNow, launcher);
    }

    public synchronized void clear() {
        pending = null;
        shown = false;
    }

    public synchronized boolean isWaiting() {
        return pending != null;
    }

    public synchronized boolean shouldOfferOpen(long nowMs) {
        return pending != null && nowMs - shownAtMs >= OFFER_OPEN_MS;
    }

    public static boolean reopenOnReturn(boolean waiting, boolean shown, boolean allowedNow, boolean allowedWhenShown, long sinceShownMs) {
        if (!waiting) return false;
        if (!shown) return true;
        return allowedNow && !allowedWhenShown && sinceShownMs > REOPEN_MIN_WAIT_MS;
    }
}
