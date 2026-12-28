package meridian.phone.apps;

import meridian.front.shell.Links;

/** What may be opened, with no Android. The phone still does the opening. */
public final class Gate {
    private Gate() { }

    /** An empty name is not an installed app. A real name is decided by Android. */
    public static boolean named(String pkg) {
        return pkg != null && pkg.length() > 0;
    }

    /** Only Meridian's own apps, at a short screen name. */
    public static boolean screen(String pkg, String what) {
        return pkg != null && pkg.startsWith("com.meridian.") && what != null && what.matches("[a-z][a-z0-9-]{0,31}");
    }

    public static String screenUrl(String what) {
        return "meridian://open/" + what;
    }

    /** "developer" is the developer options. Anything else is Settings. */
    public static String settingsAction(String which) {
        return "developer".equals(which)
            ? "android.settings.APPLICATION_DEVELOPMENT_SETTINGS"
            : "android.settings.SETTINGS";
    }

    /** A link opens only as http or https. The scheme check lives in front/shell. */
    public static boolean openAllowed(String url) {
        return Links.allowsHttpOrHttps(url);
    }
}
