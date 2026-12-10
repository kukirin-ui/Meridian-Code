package meridian.front.shell;

/**
 * How far a page sits from the screen edge. One rule for every app: the status bar, the navigation bar and the cutout
 * keep their space, and the keyboard takes the place of the navigation bar while it is open.
 */
public final class PageInset {
    private PageInset() { }

    /** left, top, right, bottom. */
    public static int[] of(int left, int top, int right, int bottom, int ime) {
        return new int[] { left, top, right, ime > 0 ? ime : bottom };
    }
}
