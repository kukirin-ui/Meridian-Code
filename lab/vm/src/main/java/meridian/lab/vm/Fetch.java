package meridian.lab.vm;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;

/**
 * Downloads one pinned guest file into a folder: streamed into NAME.part while its SHA-256 is computed, never more bytes
 * than the pin says, renamed to NAME only when size and digest match, deleted when they do not. A file already there is
 * read again and kept only if it still matches.
 * MessageDigest SHA-256 on Android is Conscrypt's, which is BoringSSL in native code
 * (https://developer.android.com/privacy-and-security/cryptography#bc-algorithms : the platform provider is AndroidOpenSSL /
 * Conscrypt), so this is not a place where Rust would be faster.
 */
public final class Fetch {
    private Fetch() { }

    /** Opens a URL for reading. Only https is accepted (Fetch checks it before calling). */
    public interface Opener { InputStream open(String url) throws IOException; }

    /** Bytes so far of the file being fetched. */
    public interface Progress { void at(Guest.File f, long done); }

    /** A download that is not the pinned file; the message says what differed. */
    public static final class Mismatch extends IOException {
        private static final long serialVersionUID = 1L;
        Mismatch(String why) { super(why); }
    }

    /** The file in dir, downloaded unless a matching copy is already there. */
    public static File fetch(Opener opener, Guest.File f, File dir, Progress progress) throws IOException {
        if (!f.url.startsWith("https://")) throw new IOException(f.name + ": only https downloads are allowed");
        File out = new File(dir, f.name);
        if (out.isFile() && out.length() == f.bytes && f.sha256.equals(sha256(out))) return out;
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("cannot make " + dir);
        File part = new File(dir, f.name + ".part");
        MessageDigest md = digest();
        long n = 0;
        try (InputStream in = opener.open(f.url); OutputStream o = new FileOutputStream(part)) {
            byte[] buf = new byte[1 << 16];
            int r;
            while ((r = in.read(buf)) > 0) {
                n += r;
                if (n > f.bytes) throw new Mismatch(f.name + ": longer than the pinned " + f.bytes + " bytes");
                md.update(buf, 0, r);
                o.write(buf, 0, r);
                if (progress != null) progress.at(f, n);
            }
        } catch (IOException e) {
            drop(part);
            throw e;
        }
        String got = hex(md.digest());
        if (n != f.bytes) { drop(part); throw new Mismatch(String.format(Locale.ROOT, "%s: %d bytes, the pin says %d", f.name, n, f.bytes)); }
        if (!got.equals(f.sha256)) { drop(part); throw new Mismatch(f.name + ": SHA-256 " + got + ", the pin says " + f.sha256); }
        if (!part.renameTo(out)) { drop(part); throw new IOException("cannot rename " + part + " to " + out); }
        return out;
    }

    /** true when the file is there with its pinned size and digest */
    public static boolean present(Guest.File f, File dir) throws IOException {
        File out = new File(dir, f.name);
        return out.isFile() && out.length() == f.bytes && f.sha256.equals(sha256(out));
    }

    public static String sha256(File file) throws IOException {
        MessageDigest md = digest();
        try (InputStream in = new FileInputStream(file)) {
            byte[] buf = new byte[1 << 16];
            int r;
            while ((r = in.read(buf)) > 0) md.update(buf, 0, r);
        }
        return hex(md.digest());
    }

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder(b.length * 2);
        for (byte x : b) s.append(String.format(Locale.ROOT, "%02x", x & 0xff));
        return s.toString();
    }

    private static MessageDigest digest() {
        try { return MessageDigest.getInstance("SHA-256"); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException("every Java platform has SHA-256", e); }
    }

    /* a .part that cannot be deleted is harmless: the next download truncates it (FileOutputStream) */
    private static void drop(File f) {
        if (f.exists()) f.delete();
    }
}
