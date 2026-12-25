package meridian.front.shell;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.StandardOpenOption;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * OriginMove's staging area in a folder of the app's private files. New exports append all entries to one journal
 * (entries/records.bin); legacy per-entry files remain readable. Entries are disposable until IMPORT is committed:
 * a crash during EXPORT is discarded by settled() and exported again. At the EXPORT -> IMPORT boundary the journal
 * is synced once, then the step is atomically saved. This avoids one file fsync + rename + directory fsync per row.
 */
public final class MoveDir implements OriginMove.Staging {
    /* Negative marker distinguishes lossless UTF-16 code-unit records from the original length-prefixed UTF-8 format. */
    private static final int UTF16_FORMAT = -2;
    private final File dir, entries, stepFile, journal;
    private int count = -1;
    private long nextOffset;
    private final List<Long> offsets = new ArrayList<Long>();
    private DataOutputStream writer;

    public MoveDir(File dir) {
        this.dir = dir;
        this.entries = new File(dir, "entries");
        this.stepFile = new File(dir, "step");
        this.journal = new File(entries, "records.bin");
    }

    /** The saved step; EXPORT when none is saved or it cannot be read. */
    @Override public synchronized OriginMove.Step step() {
        if (!stepFile.isFile()) return OriginMove.Step.EXPORT;
        try {
            String s = new String(Files.readAllBytes(stepFile.toPath()), StandardCharsets.UTF_8).trim();
            for (OriginMove.Step x : OriginMove.Step.values()) if (x.name().equals(s)) return x;
            return OriginMove.Step.EXPORT;
        } catch (IOException e) {
            return OriginMove.Step.EXPORT;
        }
    }

    /** IMPORT is the commit boundary: sync every staged record before the step can say IMPORT. */
    @Override public synchronized void step(OriginMove.Step s) {
        if (s == OriginMove.Step.IMPORT || s == OriginMove.Step.DONE) syncJournal();
        write(stepFile, s.name().getBytes(StandardCharsets.UTF_8));
    }

    @Override public synchronized void clear() {
        closeWriter();
        File[] all = entries.listFiles();
        if (all != null) for (File f : all) if (!f.delete() && f.exists()) throw new UncheckedIOException(new IOException("cannot delete " + f));
        count = 0;
        nextOffset = 0;
        offsets.clear();
    }

    /**
     * Append to one buffered journal. The journal is not durable yet: EXPORT is deliberately not resumable, so a crash
     * before step(IMPORT) makes the next start clear it and export the current old-origin data again.
     */
    @Override public synchronized void add(OriginMove.Entry e) {
        try {
            if (!entries.isDirectory() && !entries.mkdirs() && !entries.isDirectory()) throw new IOException("cannot create " + entries);
            if (writer == null) {
                if (count < 0 && journal.isFile()) loadJournalIndex();
                nextOffset = journal.isFile() ? journal.length() : 0;
                writer = new DataOutputStream(new BufferedOutputStream(new FileOutputStream(journal, true), 64 * 1024));
            }
            if (count < 0) count = 0;
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (DataOutputStream record = new DataOutputStream(bytes)) {
                record.writeInt(UTF16_FORMAT);
                for (String f : new String[] { e.kind, e.store, e.key, e.value }) {
                    record.writeInt(f.length());
                    record.writeChars(f);
                }
            }
            byte[] data = bytes.toByteArray();
            offsets.add(nextOffset);
            writer.write(data);
            nextOffset += data.length;
            count = offsets.size();
        } catch (IOException x) {
            throw new UncheckedIOException("cannot append origin-move journal in " + dir, x);
        }
    }

    @Override public synchronized int count() {
        if (count < 0) {
            if (journal.isFile()) loadJournalIndex();
            else {
                int n = 0;
                while (new File(entries, name(n)).isFile()) n++;
                count = n;
            }
        }
        return count;
    }

    @Override public synchronized OriginMove.Entry get(int i) {
        if (i < 0 || i >= count()) throw new IndexOutOfBoundsException("no staged entry " + i);
        if (writer != null) {
            try { writer.flush(); }
            catch (IOException e) { throw new UncheckedIOException("cannot flush origin-move journal in " + dir, e); }
        }
        if (journal.isFile()) {
            try (RandomAccessFile in = new RandomAccessFile(journal, "r")) {
                in.seek(offsets.get(i));
                return readRecord(in);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
        return getLegacy(i);
    }

    private OriginMove.Entry getLegacy(int i) {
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

    private static OriginMove.Entry readRecord(RandomAccessFile in) throws IOException {
        if (in.readInt() != UTF16_FORMAT) throw new IOException("unknown origin-move journal record");
        String[] f = new String[4];
        for (int k = 0; k < 4; k++) {
            int length = in.readInt();
            if (length < 0 || (long) length * 2 > in.length() - in.getFilePointer()) throw new IOException("invalid field length " + length);
            char[] chars = new char[length];
            for (int j = 0; j < length; j++) chars[j] = in.readChar();
            f[k] = new String(chars);
        }
        return new OriginMove.Entry(f[0], f[1], f[2], f[3]);
    }

    /** Rebuilds the random-access index after a process restart, skipping values rather than materializing them. */
    private synchronized void loadJournalIndex() {
        offsets.clear();
        try (RandomAccessFile in = new RandomAccessFile(journal, "r")) {
            while (in.getFilePointer() < in.length()) {
                offsets.add(in.getFilePointer());
                skipRecord(in);
            }
            count = offsets.size();
            nextOffset = in.length();
        } catch (IOException e) {
            throw new UncheckedIOException("cannot read origin-move journal in " + dir, e);
        }
    }

    private static void skipRecord(RandomAccessFile in) throws IOException {
        if (in.readInt() != UTF16_FORMAT) throw new IOException("unknown origin-move journal record");
        for (int k = 0; k < 4; k++) {
            int length = in.readInt();
            long bytes = (long) length * 2;
            if (length < 0 || bytes > in.length() - in.getFilePointer()) throw new IOException("invalid field length " + length);
            in.seek(in.getFilePointer() + bytes);
        }
    }

    private void syncJournal() {
        closeWriter();
        if (!journal.isFile()) return;
        try (FileChannel c = FileChannel.open(journal.toPath(), StandardOpenOption.WRITE)) {
            c.force(true);
        } catch (IOException e) {
            throw new UncheckedIOException("cannot sync origin-move journal in " + dir, e);
        }
        syncDir(entries);
    }

    private void closeWriter() {
        if (writer == null) return;
        try { writer.close(); }
        catch (IOException e) { throw new UncheckedIOException("cannot close origin-move journal in " + dir, e); }
        finally { writer = null; }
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

    /** The rename itself lives in the folder: force the folder too. */
    static boolean syncDir(File folder) {
        try (FileChannel c = FileChannel.open(folder.toPath(), StandardOpenOption.READ)) {
            c.force(true);
            return true;
        } catch (IOException notSupportedHere) {
            java.util.logging.Logger.getLogger("front.shell").log(java.util.logging.Level.WARNING, "the folder was not synced", notSupportedHere);
            return false;
        }
    }
}
