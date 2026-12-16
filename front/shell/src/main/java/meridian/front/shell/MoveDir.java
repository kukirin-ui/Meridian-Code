package meridian.front.shell;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.StandardOpenOption;
import java.nio.file.StandardCopyOption;
import java.util.Locale;

/**
 * OriginMove's staging area in a folder of the app's private files: "step" (the step's name) and entries/00000000,
 * 00000001, ... (one entry each, four length-prefixed UTF-8 fields). Every file is written to a temporary name, synced
 * and renamed, so a crash never leaves a half-written step or a half-written entry that counts.
 * Source: https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/nio/file/Files.html#move(java.nio.file.Path,java.nio.file.Path,java.nio.file.CopyOption...)
 * (ATOMIC_MOVE), https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/io/FileDescriptor.html#sync() and
 * https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/nio/channels/FileChannel.html#force(boolean); the
 * folder's own fsync after a rename: https://man7.org/linux/man-pages/man2/fsync.2.html
 */
public final class MoveDir implements OriginMove.Staging {
    /* Negative marker distinguishes lossless UTF-16 code-unit records from the original length-prefixed UTF-8 format. */
    private static final int UTF16_FORMAT = -2;
    private final File dir, entries, stepFile;
    private int count = -1;

    public MoveDir(File dir) {
        this.dir = dir;
        this.entries = new File(dir, "entries");
        this.stepFile = new File(dir, "step");
    }

    /** The saved step; EXPORT when none is saved or it cannot be read (the move then starts over, nothing is lost). */
    @Override public OriginMove.Step step() {
        if (!stepFile.isFile()) return OriginMove.Step.EXPORT;
        try {
            String s = new String(Files.readAllBytes(stepFile.toPath()), StandardCharsets.UTF_8).trim();
            for (OriginMove.Step x : OriginMove.Step.values()) if (x.name().equals(s)) return x;
            return OriginMove.Step.EXPORT;
        } catch (IOException e) {
            return OriginMove.Step.EXPORT;
        }
    }

    @Override public void step(OriginMove.Step s) {
        write(stepFile, s.name().getBytes(StandardCharsets.UTF_8));
    }

    @Override public void clear() {
        File[] all = entries.listFiles();
        if (all != null) for (File f : all) if (!f.delete() && f.exists()) throw new UncheckedIOException(new IOException("cannot delete " + f));
        count = 0;
    }

    @Override public void add(OriginMove.Entry e) {
        int i = count();
        java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
        try (DataOutputStream out = new DataOutputStream(bytes)) {
            out.writeInt(UTF16_FORMAT);
            for (String f : new String[] { e.kind, e.store, e.key, e.value }) {
                out.writeInt(f.length());
                out.writeChars(f);
            }
        } catch (IOException x) {
            throw new UncheckedIOException(x);
        }
        write(new File(entries, name(i)), bytes.toByteArray());
        count = i + 1;
    }

    @Override public int count() {
        if (count < 0) {
            int n = 0;
            while (new File(entries, name(n)).isFile()) n++;
            count = n;
        }
        return count;
    }

    @Override public OriginMove.Entry get(int i) {
        try (DataInputStream in = new DataInputStream(new FileInputStream(new File(entries, name(i))))) {
            String[] f = new String[4];
            int first = in.readInt();
            boolean utf16 = first == UTF16_FORMAT;
            for (int k = 0; k < 4; k++) {
                int length = k == 0 && !utf16 ? first : in.readInt();
                if (length < 0) throw new IOException("negative field length " + length);
                if (utf16) {
                    char[] chars = new char[length];
                    for (int j = 0; j < length; j++) chars[j] = in.readChar();
                    f[k] = new String(chars);
                } else {
                    byte[] b = new byte[length];
                    in.readFully(b);
                    f[k] = new String(b, StandardCharsets.UTF_8);
                }
            }
            return new OriginMove.Entry(f[0], f[1], f[2], f[3]);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String name(int i) { return String.format(Locale.ROOT, "%08d", i); }

    private void write(File target, byte[] data) {
        File parent = target.getParentFile();
        if (!parent.isDirectory() && !parent.mkdirs() && !parent.isDirectory()) throw new UncheckedIOException(new IOException("cannot create " + parent));
        File tmp = new File(parent, target.getName() + ".tmp");
        try {
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(data);
                out.getFD().sync();
            }
            Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new UncheckedIOException("cannot write " + target + " in " + dir, e);
        }
        syncDir(parent);
    }

    /**
     * The rename itself lives in the folder: force the folder too, so a power cut after the move keeps it. Linux (and so
     * Android) opens a folder read-only and fsync()s it; a file system that refuses that still has the file's own sync.
     */
    static boolean syncDir(File folder) {
        try (FileChannel c = FileChannel.open(folder.toPath(), StandardOpenOption.READ)) {
            c.force(true);
            return true;
        } catch (IOException notSupportedHere) {
            java.util.logging.Logger.getLogger("front.shell").log(java.util.logging.Level.WARNING, "the folder was not synced", notSupportedHere); /* Logger.warning records it; the file's own sync still holds. https://docs.oracle.com/en/java/javase/17/docs/api/java.logging/java/util/logging/Logger.html#log(java.util.logging.Level,java.lang.String,java.lang.Throwable) */
            return false;
        }
    }
}
