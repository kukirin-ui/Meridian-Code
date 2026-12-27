package meridian.front.shell;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * What an app that rested keeps of its screen: the last picture and the place it was at (Rest). Both only for a while: after
 * two hours the app opens as new. The place is given out once, so an app that starts again on its own does not go back twice.
 */
public final class Look {
    public static final String[] FAMILY = { "com.meridian.core", "com.meridian.chat", "com.meridian.shell.gaming", "com.meridian.parallel", "com.meridian.nullcloud" };
    static final long KEPT_MS = 2 * 3600_000L;
    public final File picture, place;

    public Look(File picture, File place) { this.picture = picture; this.place = place; }

    private static boolean recent(File f, long now) { long at = f.lastModified(); return at > 0 && now >= at - 60_000L && now - at < KEPT_MS; }

    /** there is a picture, and the page will go back to where it was taken */
    public boolean fresh(long now) { return recent(picture, now) && recent(place, now); }

    /** the place as the page wrote it, once; "" when there is none or it is too old */
    public String take(long now) {
        if (!recent(place, now)) return "";
        try {
            String s = new String(Files.readAllBytes(place.toPath()), StandardCharsets.UTF_8);
            Files.deleteIfExists(place.toPath());
            return "null".equals(s) ? "" : s;
        } catch (IOException e) { return ""; }
    }
    /** opened for something else: not back to the old place */
    public void forget() { if (place.exists() && !place.delete()) place.setLastModified(0); }
}
