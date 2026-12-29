package meridian.update.setup;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class MobileDataTest {
    @Test public void oneYesIsForOneSetup() {
        MobileData m = new MobileData();
        assertFalse("Wi-Fi never asks", m.waits(false)); assertTrue(m.waits(true));
        m.allow(); assertFalse(m.waits(true));
        m.ended(List.of("permission")); assertFalse("a stop for the owner is the same setup", m.waits(true));
        m.ended(List.of()); assertTrue("done: the next one asks again", m.waits(true));
    }
    @Test public void theQuestionSaysTheSize() {
        Map<String, Long> p = new LinkedHashMap<>(); p.put("The search model", 639_150_592L); p.put("Termux packages", 615_700L); p.put("Model servers", 0L);
        assertTrue(MobileData.question(p, false).startsWith("You are on mobile data. To download, about 640 MB:\n• The search model: 639 MB\n• Termux packages: 615 KB\n• Model servers: size not known\n\nWait"));
        assertTrue(MobileData.question(Map.of("Termux packages", 615_700L), true).contains("about 615 KB:\n• Termux packages: 615 KB\nYou are roaming"));
        assertTrue(MobileData.question(null, false).contains("not known yet"));
        assertEquals("3.4 GB", MobileData.size(3_460_000_000L));
    }
    /** the Governor refused all of setup on mobile data, before a step could say "mobile": the page showed only "failed" and never
     *  its Download on mobile data button. The Governor asks for a network; the owner's yes is setup's own, before each download. */
    @Test public void setupReachesItsOwnQuestionOnMobileData() throws Exception {
        String f = "src/android/java/com/meridian/core/setup/MeridianSetup.java";
        String src = Files.readString(Path.of(Files.isRegularFile(Path.of(f)) ? f : "update/setup/" + f));
        String tick = src.substring(src.indexOf("public static void tick("), src.indexOf("private static boolean fetchAurora"));
        assertTrue(tick.contains("Need.of(64, 0).net(true)"));
        String part4 = src.substring(src.indexOf("/* 4 Termux's part"), src.indexOf("packages.submit(\"setup\""));
        assertTrue("nothing is downloaded before canDownload", part4.contains("String wait = inv.downloads() ? canDownload(c) : null; if (wait != null)"));
        assertFalse("no yes that lasts for good", src.contains("putBoolean(\"mobileOk\""));
    }
    @Test public void aLastingYesHoldsAtHomeOnly() {
        MobileData m = new MobileData();
        assertTrue(m.waits(true, false, false)); assertFalse(m.waits(true, true, false)); assertTrue(m.waits(true, true, true)); assertFalse(m.waits(false, false, true));
        m.allow(); assertFalse(m.waits(true, true, true));
    }
}
