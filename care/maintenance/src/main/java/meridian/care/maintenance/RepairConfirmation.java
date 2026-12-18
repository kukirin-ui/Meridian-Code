package meridian.care.maintenance;

/** A dismissed ("Leave it") finding is still present; hiding it must never be treated as a successful repair. */
public final class RepairConfirmation {
    private RepairConfirmation() { }

    public static boolean shouldConfirm(boolean unresolved, boolean active, boolean deferred) {
        return unresolved && !active && !deferred;
    }
}
