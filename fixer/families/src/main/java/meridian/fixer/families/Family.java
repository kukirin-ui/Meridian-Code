package meridian.fixer.families;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A family of failures and how it is recognised. The layer says what it is: SURFACE is the kind of failure the user saw
 * (a build that failed, a crash, a refused push); ROOT is what lies under it (something missing, permission, space,
 * memory, version). A family adds its checks, causes and fixes in the stations that own those (checks, causes, ladder);
 * here it only says how it is recognised.
 */
public final class Family {
    public enum Layer { SURFACE, ROOT }

    /** one sign: a pattern in the output, its weight, and a kind ("context" = known only from the command line) */
    public static final class Sign {
        public final Pattern pattern; public final int weight; public final String kind; public final boolean onCommand;
        public Sign(String regex, int weight, String kind) { this(regex, weight, kind, false); }
        public Sign(String regex, int weight, String kind, boolean onCommand) {
            this.pattern = Pattern.compile(regex, Pattern.MULTILINE); this.weight = weight; this.kind = kind == null ? "" : kind; this.onCommand = onCommand;
        }
        public Matcher in(String text) { return pattern.matcher(text == null ? "" : text); }
    }

    public final String id;
    public final Layer layer;
    public final List<Sign> signs;

    public Family(String id, Layer layer, List<Sign> signs) {
        if (id == null || !id.matches("[a-z][a-z0-9.-]{1,40}")) throw new IllegalArgumentException("family id: lower case, 2-41 characters: " + id);
        if (layer == null) throw new IllegalArgumentException("a family says whether it is SURFACE or ROOT: " + id);
        this.id = id; this.layer = layer;
        this.signs = signs == null ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(signs));
    }
}
