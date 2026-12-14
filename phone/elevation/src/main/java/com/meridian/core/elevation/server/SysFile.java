package com.meridian.core.elevation.server;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.util.regex.Pattern;

/**
 * The helper's typed kernel-setting file access ("read" and "write" requests): no shell, the same rules Core applies.
 * A path is taken only when it is absolute, has no "." or ".." part, and its canonical form (every symbolic link
 * resolved, java.io.File#getCanonicalPath) is a file under /sys/ or /proc/sys/; the canonical path is what is opened,
 * the last part without following a link. A value is 1 to 64 of A-Z a-z 0-9 _ . , : @ + space and -. A write opens the
 * existing file (never creates one), truncates it and writes the value and a newline, as echo 'value' > path did.
 */
public final class SysFile {
    /** where a kernel setting may live */
    public static final String[] ROOTS = { "/sys/", "/proc/sys/" };
    /** a read returns at most this much */
    public static final int READ_MAX = 64 * 1024;
    static final Pattern VALUE = Pattern.compile("[A-Za-z0-9_.,:@+ -]{1,64}");

    /** exit codes of a refused or failed request */
    public static final int REFUSED = 2, FAILED = 1;

    private final String[] roots;

    public SysFile() { this(ROOTS); }

    /** for tests: other roots (each ends in "/") */
    SysFile(String... roots) { this.roots = roots.clone(); }

    /** The outcome of one request: exit 0 and the text read (empty for a write), or the exit code and why. */
    public static final class Result {
        public final int exit; public final String text, error;
        Result(int exit, String text, String error) { this.exit = exit; this.text = text; this.error = error; }
    }

    /** the canonical path to use, or null with why in reason[0] */
    String check(String path, String[] reason) {
        if (path == null || !path.startsWith("/")) { reason[0] = "the path is not absolute"; return null; }
        for (String part : path.split("/")) {
            if (part.equals(".") || part.equals("..")) { reason[0] = "the path has a . or .. part"; return null; }
        }
        String canon;
        try { canon = new File(path).getCanonicalPath(); }
        catch (IOException e) { reason[0] = "the path cannot be resolved: " + e.getMessage(); return null; }
        for (String r : roots) {
            if (canon.startsWith(r) && canon.length() > r.length()) return canon;
        }
        reason[0] = "the path is not under " + String.join(" or ", roots) + " (it resolves to " + canon + ")";
        return null;
    }

    public static boolean goodValue(String value) { return value != null && VALUE.matcher(value).matches(); }

    public Result read(String path) {
        String[] why = new String[1];
        String canon = check(path, why);
        if (canon == null) return new Result(REFUSED, "", why[0]);
        Path p = Paths.get(canon);
        if (!Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)) return new Result(REFUSED, "", "not a file: " + canon);
        try (InputStream in = Files.newInputStream(p, LinkOption.NOFOLLOW_LINKS)) {
            byte[] b = new byte[READ_MAX];   /* InputStream.readNBytes is Android 13+; the apps start at Android 8 */
            int n = 0, r;
            while (n < b.length && (r = in.read(b, n, b.length - n)) > 0) n += r;
            return new Result(0, new String(b, 0, n, StandardCharsets.UTF_8), "");
        } catch (IOException | SecurityException e) {
            return new Result(FAILED, "", "read " + canon + ": " + e.getMessage());
        }
    }

    public Result write(String path, String value) {
        if (!goodValue(value)) return new Result(REFUSED, "", "the value is not 1 to 64 of A-Z a-z 0-9 _ . , : @ + space -");
        String[] why = new String[1];
        String canon = check(path, why);
        if (canon == null) return new Result(REFUSED, "", why[0]);
        Path p = Paths.get(canon);
        if (!Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)) return new Result(REFUSED, "", "not a file: " + canon);
        try (OutputStream out = Files.newOutputStream(p, LinkOption.NOFOLLOW_LINKS, StandardOpenOption.WRITE,
                StandardOpenOption.TRUNCATE_EXISTING)) {
            out.write((value + "\n").getBytes(StandardCharsets.US_ASCII));
            return new Result(0, "", "");
        } catch (IOException | SecurityException e) {
            return new Result(FAILED, "", "write " + canon + ": " + e.getMessage());
        }
    }
}
