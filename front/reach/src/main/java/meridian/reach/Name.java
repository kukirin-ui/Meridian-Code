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
    public static final String VERSION = "0.1.0";
    /** Empty until the family build writes the port fingerprint. Sending the family's current one would be a lie. */
    public static final String TOPO = "";
    public static final String PAGE = "file:///android_asset/www/index.html";
    public static final long CACHE_LIMIT = 1073741824L;
    public static final long DAY_MS = 86400000L;
}
