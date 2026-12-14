package meridian.lab.vm;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.util.zip.GZIPInputStream;

/**
 * The plain arm64 Image a VM loads, from the kernel file a distribution ships. Two forms are accepted, nothing else:
 * <ul>
 * <li>an arm64 Image: the magic "ARM\x64" at offset 0x38 (Documentation/arch/arm64/booting.rst, "magic number"); copied;</li>
 * <li>an EFI zboot image (CONFIG_EFI_ZBOOT): "MZ" at 0, "zimg" at 4, the payload's offset and size as little-endian
 *     32-bit numbers at 8 and 12, the compression's name at 24 (drivers/firmware/efi/libstub/zboot-header.S); a gzip
 *     payload is unpacked, any other compression is refused by name.</li>
 * </ul>
 * The result must itself carry the arm64 magic, or it is deleted. Written to NAME.part and renamed when complete.
 * GZIPInputStream on Android is zlib in native code (java.util.zip.Inflater), so Java is not the slow part here.
 */
public final class KernelImage {
    private KernelImage() { }

    static final int ARM64_MAGIC_AT = 0x38;
    static final byte[] ARM64_MAGIC = { 'A', 'R', 'M', 0x64 };

    /** A kernel file that is neither form; the message says what it is not. */
    public static final class NotAKernel extends IOException {
        private static final long serialVersionUID = 1L;
        NotAKernel(String why) { super(why); }
    }

    /** Writes the Image from kernel to out; returns out. */
    public static File unpack(File kernel, File out) throws IOException {
        byte[] head = new byte[64];
        long payloadAt = -1, payloadLen = -1;
        try (RandomAccessFile r = new RandomAccessFile(kernel, "r")) {
            if (r.length() < head.length) throw new NotAKernel(kernel.getName() + " is too short to be a kernel");
            r.readFully(head);
            if (head[0] == 'M' && head[1] == 'Z' && ascii(head, 4, 4).equals("zimg")) {
                payloadAt = u32(head, 8);
                payloadLen = u32(head, 12);
                String comp = ascii(head, 24, 8).trim();
                if (!comp.equals("gzip")) throw new NotAKernel(kernel.getName() + " is an EFI zboot image compressed with " + comp + "; only gzip is unpacked");
                if (payloadAt < head.length || payloadLen <= 0 || payloadAt + payloadLen > r.length()) throw new NotAKernel(kernel.getName() + ": the zboot header points outside the file");
            } else if (!arm64(head)) {
                throw new NotAKernel(kernel.getName() + " is neither an arm64 Image nor an EFI zboot image");
            }
        }
        File part = new File(out.getPath() + ".part");
        try (InputStream raw = new BufferedInputStream(new FileInputStream(kernel), 1 << 16); OutputStream o = new FileOutputStream(part)) {
            InputStream in = raw;
            if (payloadAt >= 0) {
                skipFully(raw, payloadAt);
                in = new GZIPInputStream(new Bounded(raw, payloadLen), 1 << 16);
            }
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
        } catch (IOException e) {
            part.delete();
            throw e;
        }
        byte[] got = new byte[64];
        boolean ok;
        try (RandomAccessFile r = new RandomAccessFile(part, "r")) {
            ok = r.length() >= got.length;
            if (ok) { r.readFully(got); ok = arm64(got); }
        }
        if (!ok) { part.delete(); throw new NotAKernel(kernel.getName() + " unpacked to something without the arm64 Image magic"); }
        if (!part.renameTo(out)) { part.delete(); throw new IOException("cannot rename " + part + " to " + out); }
        return out;
    }

    static boolean arm64(byte[] head) {
        for (int i = 0; i < ARM64_MAGIC.length; i++) if (head[ARM64_MAGIC_AT + i] != ARM64_MAGIC[i]) return false;
        return true;
    }

    private static long u32(byte[] b, int at) {
        return (b[at] & 0xffL) | (b[at + 1] & 0xffL) << 8 | (b[at + 2] & 0xffL) << 16 | (b[at + 3] & 0xffL) << 24;
    }

    private static String ascii(byte[] b, int at, int len) {
        int end = at;
        while (end < at + len && b[end] != 0) end++;
        return new String(b, at, end - at, StandardCharsets.US_ASCII);
    }

    private static void skipFully(InputStream in, long n) throws IOException {
        while (n > 0) {
            long s = in.skip(n);
            if (s <= 0) throw new NotAKernel("the kernel file ends before its payload");
            n -= s;
        }
    }

    /** At most len bytes of in, so the gzip reader stops at the payload's end. */
    private static final class Bounded extends FilterInputStream {
        private long left;
        Bounded(InputStream in, long len) { super(in); left = len; }
        @Override public int read() throws IOException {
            if (left <= 0) return -1;
            int b = super.read();
            if (b >= 0) left--;
            return b;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = super.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }
        @Override public long skip(long n) throws IOException {
            long s = super.skip(Math.min(n, left));
            left -= s;
            return s;
        }
        @Override public int available() throws IOException { return (int) Math.min(super.available(), left); }
        @Override public boolean markSupported() { return false; }
    }
}
