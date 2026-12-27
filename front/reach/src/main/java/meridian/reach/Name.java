package meridian.reach;

/** The working name. Change TITLE and every owner-facing name follows. */
public final class Name {
    private Name() { }
    public static final String TITLE = "Reach";
    public static final String LABEL = "Meridian Reach";
    public static final String APP = "reach";
    public static final String PKG = "com.meridian.reach";
    public static final String CORE_PKG = "com.meridian.core";
    public static final String CORE_URI = "content://com.meridian.core.data";
    /** Core 4.2.4 answers here while its own provider restarts. Same permission, plain data and ports only. */
    public static final String STANDBY_URI = "content://com.meridian.core.standby";
    /** Opened in the owner's browser after a tap, and only then. Reach itself does not fetch it. */
    public static final String CORE_RELEASES = "https://github.com/kukirin-ui/Meridian-Code/releases/latest";
    public static final String VERSION = "0.1.0";
    /** Empty until the family build writes the port fingerprint. Sending the family's current one would be a lie. */
    public static final String TOPO = "";
    public static final String PAGE = "file:///android_asset/www/index.html";
    public static final String JOURNAL_NOTE = "The last 20 lines. Reach keeps 10,000 lines, or 90 days.";
    public static final long CACHE_LIMIT = 1073741824L;
    public static final long DAY_MS = 86400000L;
}
