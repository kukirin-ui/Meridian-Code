package meridian.phone.files;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import meridian.phone.termuxjobs.PageJob;

/**
 * The page's files in the Termux home, written in Java from the old Chat shell's smali (MainActivity.i; Deck.entries,
 * makeDir, readFile, writeFile). Each call is one shell command run by Termux (TermuxBridge.runNow); here are the path
 * check and the commands, word for word, tested in bash.
 */
public final class HomeFiles {
    private HomeFiles() { }

    public static final String HOME = "/data/data/com.termux/files/home";
    public static final String OUTSIDE = "That path is outside the Termux home, so nothing was done\nexit 1";

    /** i: the path as a shell word when it is inside the Termux home ($HOME, $HOME/..., or the absolute home), else null */
    public static String path(String p) {
        if (p == null) return null;
        p = p.trim();
        if (p.isEmpty() || p.indexOf('\n') >= 0 || p.indexOf(0) >= 0) return null;
        for (String part : p.split("/")) if (part.equals("..")) return null;
        if (p.startsWith("/")) { if (!p.equals(HOME) && !p.startsWith(HOME + "/")) return null; }
        else if (!p.equals("$HOME") && !p.startsWith("$HOME/")) return null;
        if (p.equals("$HOME")) return "\"$HOME\"";
        if (p.startsWith("$HOME/")) return "\"$HOME\"/" + PageJob.quote(p.substring(6));
        return PageJob.quote(p);
    }

    /** entries: one name a line, folders end with "/" */
    public static String entries(String quoted) { return "ls -1p --color=never ".concat(quoted); }

    public static String makeDir(String quoted) { return "mkdir -p -- ".concat(quoted); }

    /** removePath: never the home itself */
    public static String remove(String quoted) { return "rm -rf -- ".concat(quoted); }

    /** renamePath: mv -n, both words already quoted */
    public static String rename(String from, String to) { return "mv -n -- " + from + " " + to; }

    /** readFile: text only (exit 2 for a binary file), the first 200 KB of a larger one (exit 3) */
    public static String readFile(String quoted) { return "f=" + quoted + "; if [ ! -f \"$f\" ]; then echo \'Not a file\'; exit 1; fi; if [ \"$(head -c 4000 \"$f\" | tr -d \'\\000\' | wc -c)\" -ne \"$(head -c 4000 \"$f\" | wc -c)\" ]; then echo \"[binary file, $(wc -c < \"$f\") bytes. Meridian only edits text.]\"; exit 2; fi; s=$(wc -c < \"$f\"); if [ \"$s\" -gt 200000 ]; then head -c 200000 \"$f\"; printf \'\\n[Parallel showed the first 200 KB of %s bytes. Saving is disabled for files this large.]\\n\' \"$s\"; exit 3; fi; cat \"$f\""; }

    /** writeFile: the text as base64, so any character arrives as it was */
    public static String writeFile(String quoted, String text) {
        String b = Base64.getEncoder().encodeToString((text == null ? "" : text).getBytes(StandardCharsets.UTF_8));
        return "printf %s " + PageJob.quote(b) + " | base64 -d > " + quoted;
    }
}
