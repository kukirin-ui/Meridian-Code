package meridian.update.release;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.file.Files;

import org.junit.Test;

/** An update is taken only when it is newer and its bytes are the ones announced (the old LinkMachineTest's release part). */
public class ReleasePolicyTest {
    @Test public void newerAndSameBytes() throws Exception {
        byte[] data = "meridian".getBytes("UTF-8");
        String hex = ReleasePolicy.sha256Hex(data);
        assertTrue(ReleasePolicy.sha256Matches(data, hex.toUpperCase()));
        assertTrue(ReleasePolicy.sha256Matches(data, " " + hex.substring(0, 2) + ":" + hex.substring(2) + " "));
        assertFalse(ReleasePolicy.sha256Matches(data, "ab"));
        assertFalse(ReleasePolicy.sha256Matches(null, hex));
        File tmp = File.createTempFile("rel", ".apk"); tmp.deleteOnExit(); Files.write(tmp.toPath(), data);
        assertTrue(ReleasePolicy.sha256FileMatches(tmp, hex));
        assertFalse(ReleasePolicy.sha256FileMatches(new File(tmp.getPath() + ".none"), hex));
        assertTrue(ReleasePolicy.isNewer(5, 4)); assertFalse(ReleasePolicy.isNewer(4, 4)); assertFalse(ReleasePolicy.isNewer(3, 4));
        assertEquals("1.5 MB", ReleasePolicy.formatSize(1_500_000)); assertEquals("999 B", ReleasePolicy.formatSize(999));
    }
    @Test public void olderVersionCodeIsRefusedInPlainWords() {
        String refused = ReleasePolicy.checkVersion(40100, true, 40200);
        assertTrue("lower versionCode must be refused", refused != null && refused.toLowerCase(java.util.Locale.ROOT).contains("older"));
        assertEquals("equal versionCode is allowed", null, ReleasePolicy.checkVersion(40200, true, 40200));
        assertEquals("newer versionCode is allowed", null, ReleasePolicy.checkVersion(40300, true, 40200));
        assertEquals("fresh install when not installed is allowed", null, ReleasePolicy.checkVersion(40100, false, 40200));
    }
}
