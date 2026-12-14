package meridian.lab.vm;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class FetchTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    private static final byte[] BODY = "the guest's bytes".getBytes(StandardCharsets.UTF_8);

    private static Guest.File pin(String url, byte[] body) throws Exception {
        return new Guest.File("g", url, Fetch.hex(MessageDigest.getInstance("SHA-256").digest(body)), body.length);
    }

    @Test(timeout = 30000)
    public void aMatchingDownloadIsKeptAndNotFetchedAgain() throws Exception {
        File dir = tmp.newFolder();
        AtomicInteger opened = new AtomicInteger();
        Guest.File f = pin("https://x/g", BODY);
        Fetch.fetch(u -> { opened.incrementAndGet(); return new ByteArrayInputStream(BODY); }, f, dir, null);
        Fetch.fetch(u -> { opened.incrementAndGet(); return new ByteArrayInputStream(BODY); }, f, dir, null);
        assertEquals(1, opened.get());
        assertTrue(Fetch.present(f, dir));
        assertFalse(new File(dir, "g.part").exists());
    }

    @Test(timeout = 30000)
    public void aWrongDigestOrSizeLeavesNothingBehind() throws Exception {
        File dir = tmp.newFolder();
        Guest.File f = pin("https://x/g", BODY);
        byte[] other = "the guest's bytez".getBytes(StandardCharsets.UTF_8);
        byte[] longer = "the guest's bytes and more".getBytes(StandardCharsets.UTF_8);
        byte[] shorter = "the guest".getBytes(StandardCharsets.UTF_8);
        for (byte[] b : new byte[][] { other, longer, shorter }) {
            try { Fetch.fetch(u -> new ByteArrayInputStream(b), f, dir, null); fail("accepted " + new String(b, StandardCharsets.UTF_8)); }
            catch (Fetch.Mismatch expected) { }
            assertEquals(0, dir.list().length);
        }
    }

    @Test(timeout = 30000)
    public void onlyHttpsIsAsked() throws Exception {
        File dir = tmp.newFolder();
        try { Fetch.fetch(u -> { throw new AssertionError("opened " + u); }, pin("http://x/g", BODY), dir, null); fail(); }
        catch (IOException expected) { assertTrue(expected.getMessage().contains("https")); }
    }

    @Test(timeout = 30000)
    public void aChangedFileOnDiskIsFetchedAgain() throws Exception {
        File dir = tmp.newFolder();
        Guest.File f = pin("https://x/g", BODY);
        Files.write(new File(dir, "g").toPath(), "the guest's bytez".getBytes(StandardCharsets.UTF_8));
        assertFalse(Fetch.present(f, dir));
        Fetch.fetch(u -> new ByteArrayInputStream(BODY), f, dir, null);
        assertTrue(Fetch.present(f, dir));
    }
}
