package meridian.lab.vm;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.fail;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.zip.GZIPOutputStream;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class KernelImageTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    /** a stand-in arm64 Image: the magic at 0x38 and some body */
    static byte[] image() {
        byte[] b = new byte[4096];
        for (int i = 0; i < b.length; i++) b[i] = (byte) (i * 7);
        b[0x38] = 'A'; b[0x39] = 'R'; b[0x3a] = 'M'; b[0x3b] = 0x64;
        return b;
    }

    static void le32(byte[] b, int at, long v) { for (int i = 0; i < 4; i++) b[at + i] = (byte) (v >>> (8 * i)); }

    /** an EFI zboot file around payload, compressed with comp */
    static byte[] zboot(byte[] payload, String comp) throws Exception {
        ByteArrayOutputStream z = new ByteArrayOutputStream();
        try (GZIPOutputStream g = new GZIPOutputStream(z)) { g.write(payload); }
        byte[] gz = z.toByteArray();
        byte[] head = new byte[512];
        head[0] = 'M'; head[1] = 'Z';
        System.arraycopy("zimg".getBytes(StandardCharsets.US_ASCII), 0, head, 4, 4);
        le32(head, 8, head.length);
        le32(head, 12, gz.length);
        byte[] c = comp.getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(c, 0, head, 24, c.length);
        byte[] out = new byte[head.length + gz.length + 64];   /* the trailer a real zboot has after its payload */
        System.arraycopy(head, 0, out, 0, head.length);
        System.arraycopy(gz, 0, out, head.length, gz.length);
        return out;
    }

    private File write(String name, byte[] b) throws Exception {
        File f = new File(tmp.getRoot(), name);
        Files.write(f.toPath(), b);
        return f;
    }

    @Test(timeout = 30000)
    public void aZbootKernelUnpacksToItsImage() throws Exception {
        File out = KernelImage.unpack(write("vmlinuz", zboot(image(), "gzip")), new File(tmp.getRoot(), "Image"));
        assertArrayEquals(image(), Files.readAllBytes(out.toPath()));
    }

    @Test(timeout = 30000)
    public void aPlainImageIsCopied() throws Exception {
        File out = KernelImage.unpack(write("Image.in", image()), new File(tmp.getRoot(), "Image"));
        assertArrayEquals(image(), Files.readAllBytes(out.toPath()));
    }

    @Test(timeout = 30000)
    public void whatIsNoArm64KernelIsRefusedAndLeavesNothing() throws Exception {
        byte[] notArm = image(); notArm[0x38] = 'X';
        byte[][] bad = { new byte[10], notArm, zboot(image(), "zstd"), zboot(notArm, "gzip") };
        for (int i = 0; i < bad.length; i++) {
            File out = new File(tmp.getRoot(), "Image" + i);
            try { KernelImage.unpack(write("k" + i, bad[i]), out); fail("accepted case " + i); }
            catch (KernelImage.NotAKernel expected) { }
            assertFalse(out.exists());
            assertFalse(new File(out.getPath() + ".part").exists());
        }
    }

    @Test(timeout = 30000)
    public void aZbootHeaderPointingOutsideTheFileIsRefused() throws Exception {
        byte[] z = zboot(image(), "gzip");
        le32(z, 12, z.length);   /* the payload would run past the end */
        try { KernelImage.unpack(write("k", z), new File(tmp.getRoot(), "Image")); fail(); }
        catch (KernelImage.NotAKernel expected) { }
    }
}
