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

    /**
     * i: the path as a shell word when it is inside the Termux home ($HOME, $HOME/..., or the absolute home), else null.
     * One place has one name: "$HOME/", "$HOME//." and the absolute home are all "$HOME", so whoever must never touch the
     * home itself can see that it is the home (28 December: "$HOME/" went through, and removing it emptied the whole home).
     */
    public static String path(String p) {
        if (p == null) return null;
        for (int i = 0; i < p.length(); i++) if (p.charAt(i) < ' ' || p.charAt(i) == 127) return null;   /* before trim, which would drop it */
        p = p.trim();
        if (p.isEmpty()) return null;
        String rest;
        if (p.equals(HOME) || p.startsWith(HOME + "/")) rest = p.substring(HOME.length());
        else if (p.equals("$HOME") || p.startsWith("$HOME/")) rest = p.substring(5);
        else return null;
        StringBuilder b = new StringBuilder();
        for (String part : rest.split("/")) {
            if (part.equals("..")) return null;
            if (part.isEmpty() || part.equals(".")) continue;
            if (b.length() > 0) b.append('/');
            b.append(part);
        }
        return b.length() == 0 ? HOME_WORD : HOME_WORD + "/" + PageJob.quote(b.toString());
    }
    /** the home itself, as path() writes it */
    public static final String HOME_WORD = "\"$HOME\"";

    /**
     * Before a command changes something: a link may lead out of the home (path() reads only the letters). Where the place
     * really is has to be in the home, or in the phone's shared storage, which Termux links as ~/storage. of: the shell
     * words that are looked at, each followed through its links.
     */
    private static String inside(String... of) {
        StringBuilder b = new StringBuilder("h=$(realpath -- \"$HOME\") || exit 1; ok() { case \"$(realpath -m -- \"$1\")/\" in \"$h\"/*|/storage/*|/sdcard/*) return 0;; esac; echo " + PageJob.quote(OUTSIDE.substring(0, OUTSIDE.indexOf('\n'))) + "; exit 1; }; ");
        for (String w : of) b.append("ok ").append(w).append("; ");
        return b.toString();
    }
    private static String parent(String quoted) { return "\"$(dirname -- " + quoted + ")\""; }

    /** entries: one name a line, folders end with "/" */
    public static String entries(String quoted) { return "ls -1p --color=never ".concat(quoted); }

    public static String makeDir(String quoted) { return inside(quoted) + "mkdir -p -- " + quoted; }

    /** removePath: never the home itself, whoever asks; a link is removed, not what it leads to */
    public static String remove(String quoted) { return HOME_WORD.equals(quoted) ? NOTHING : inside(parent(quoted)) + "rm -rf -- " + quoted; }
    private static final String NOTHING = "echo 'That is the Termux home itself, so nothing was done'; exit 1";

    /** renamePath: mv -n, both words already quoted */
    public static String rename(String from, String to) { return HOME_WORD.equals(from) ? NOTHING : inside(parent(from), to) + "mv -n -- " + from + " " + to; }

    /** readFile: text only (exit 2 for a binary file), the first 200 KB of a larger one (exit 3) */
    public static String readFile(String quoted) { return "f=" + quoted + "; if [ ! -f \"$f\" ]; then echo \'Not a file\'; exit 1; fi; if [ \"$(head -c 4000 \"$f\" | tr -d \'\\000\' | wc -c)\" -ne \"$(head -c 4000 \"$f\" | wc -c)\" ]; then echo \"[binary file, $(wc -c < \"$f\") bytes. Meridian only edits text.]\"; exit 2; fi; s=$(wc -c < \"$f\"); if [ \"$s\" -gt 200000 ]; then head -c 200000 \"$f\"; printf \'\\n[Parallel showed the first 200 KB of %s bytes. Saving is disabled for files this large.]\\n\' \"$s\"; exit 3; fi; cat \"$f\""; }

    /** writeFile: the text as base64, so any character arrives as it was */
    public static String writeFile(String quoted, String text) {
        String b = Base64.getEncoder().encodeToString((text == null ? "" : text).getBytes(StandardCharsets.UTF_8));
        return inside(quoted) + "printf %s " + PageJob.quote(b) + " | base64 -d > " + quoted;
    }
}
