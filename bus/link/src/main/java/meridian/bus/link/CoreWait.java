package meridian.bus.link;

/**
 * How long a page may stand still for Core. A page's call holds the whole page until it is answered, and a Core that Android has
 * just updated, ended or put to sleep needs a second or more to start: Chat's very first line asked it something and the screen
 * stayed black for as long. A Core that is awake gets the time a call needs. One that has not answered yet gets START_MS
 * altogether, however many calls; after that the calls come back empty at once, as if Core were not there, Core is woken in the
 * background, and the page is told when it is.
 */
public final class CoreWait {
    public static final long START_MS = 150;
    private boolean awake; private long left = START_MS;

    /** how long this call may wait: its own deadline when Core is awake, what is left of START_MS when it is not, 0 = do not wait */
    public synchronized long may(long deadlineMs) { return awake ? deadlineMs : Math.min(deadlineMs, left); }
    /** Core answered; true when that is news and the pages should read again */
    public synchronized boolean answered() { boolean news = !awake && left < START_MS; awake = true; left = START_MS; return news; }
    /** a call waited this long for nothing: Core is not known to be awake any more, and the pages wait no more until it is */
    public synchronized void missed(long waitedMs) { if (awake) { awake = false; left = 0; } else left = Math.max(0, left - Math.max(1, waitedMs)); }
    public synchronized boolean awake() { return awake; }
}
