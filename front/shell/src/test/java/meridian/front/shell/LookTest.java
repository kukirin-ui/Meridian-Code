package meridian.front.shell;

import static org.junit.Assert.*;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Test;

public class LookTest {
    @Test public void aRestedAppGoesBackOnceAndNotForEver() throws Exception {
        File d = Files.createTempDirectory("look").toFile(), pic = new File(d, "p"), place = new File(d, "q"); long now = System.currentTimeMillis();
        Look l = new Look(pic, place);
        assertFalse("nothing yet", l.fresh(now)); assertEquals("", l.take(now));
        Files.write(pic.toPath(), new byte[] { 1 }); assertFalse("a picture alone promises a place that is not there", l.fresh(now));
        Files.write(place.toPath(), "{\"tab\":2}".getBytes(StandardCharsets.UTF_8)); assertTrue(l.fresh(now));
        assertFalse("too old", l.fresh(now + Look.KEPT_MS + 1000)); assertEquals("", l.take(now + Look.KEPT_MS + 1000));
        assertEquals("{\"tab\":2}", l.take(now)); assertEquals("once", "", l.take(now)); assertFalse(l.fresh(now));
        Files.write(place.toPath(), "null".getBytes(StandardCharsets.UTF_8)); assertEquals("", l.take(now));
        Files.write(place.toPath(), "{}".getBytes(StandardCharsets.UTF_8)); l.forget(); assertEquals("opened for something else", "", l.take(now));
    }
    @Test public void theFamilyIsTheFamily() {
        assertEquals(5, Look.FAMILY.length);
        for (String p : Look.FAMILY) assertTrue(p, FamilyNames.ok(p));
    }
    static final class FamilyNames { static boolean ok(String p) { return p.matches("com\\.meridian\\.[a-z.]{1,40}"); } }
}
