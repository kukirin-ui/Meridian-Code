package meridian.update.setup;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.Test;

/** Core's one-tap Termux: the right file of the newest release, the SHA-256 the release publishes, and no mixing of
 *  GitHub's and F-Droid's builds. The release answers are shaped like GitHub's API (names as Termux's releases use them). */
public class TermuxReleaseTest {
    static String asset(String name, String digest) {
        return "{\"name\":\"" + name + "\",\"size\":35100000,\"browser_download_url\":\"https://github.com/termux/termux-app/releases/download/v0.118.3/" + name + "\""
            + (digest == null ? "" : ",\"digest\":\"" + digest + "\"") + "}";
    }
    static final String SHA = "ab".repeat(32);
    static String app(boolean pre, String... assets) {
        return "{\"tag_name\":\"v0.118.3\",\"prerelease\":" + pre + ",\"draft\":false,\"assets\":[" + String.join(",", assets) + "]}";
    }

    @Test public void thePhonesOwnFileWithGitHubsDigest() {
        String rel = app(false, asset("termux-app_v0.118.3+github-debug_universal.apk", "sha256:" + "cd".repeat(32)),
            asset("termux-app_v0.118.3+github-debug_arm64-v8a.apk", "sha256:" + SHA), asset("termux-app_v0.118.3+github-debug_x86.apk", null),
            asset("termux-app_v0.118.3+github-debug_sha256sums", null));
        TermuxRelease.Asset a = TermuxRelease.pick(rel, true, "arm64-v8a");
        assertEquals("termux-app_v0.118.3+github-debug_arm64-v8a.apk", a.name);
        assertEquals(SHA, a.sha);
        assertEquals("v0.118.3", a.tag);
        assertTrue(a.sumsUrl.endsWith("_sha256sums"));
        assertEquals("an unknown ABI takes the universal file", "termux-app_v0.118.3+github-debug_universal.apk", TermuxRelease.pick(rel, true, "riscv64").name);
    }

    @Test public void theAndroid7BuildNotTheAndroid5One() {
        String rel = app(false, asset("termux-app_v0.119.0+apt-android-5-github-debug_arm64-v8a.apk", null), asset("termux-app_v0.119.0+apt-android-7-github-debug_arm64-v8a.apk", null));
        assertEquals("termux-app_v0.119.0+apt-android-7-github-debug_arm64-v8a.apk", TermuxRelease.pick(rel, true, "arm64-v8a").name);
        assertEquals("no digest: the sums file names it", "", TermuxRelease.pick(rel, true, "arm64-v8a").sha);
    }

    @Test public void theSumsFileGivesTheChecksumWhenGitHubHasNone() {
        String sums = SHA + "  termux-app_v0.118.3+github-debug_arm64-v8a.apk\n" + "cd".repeat(32) + " *termux-app_v0.118.3+github-debug_universal.apk\n";
        assertEquals(SHA, TermuxRelease.sumOf(sums, "termux-app_v0.118.3+github-debug_arm64-v8a.apk"));
        assertEquals("cd".repeat(32), TermuxRelease.sumOf(sums, "termux-app_v0.118.3+github-debug_universal.apk"));
        assertEquals("", TermuxRelease.sumOf(sums, "other.apk"));
        assertEquals("", TermuxRelease.sumOf(null, "x"));
    }

    @Test public void termuxApiIsOneFile() {
        String rel = "{\"tag_name\":\"v0.53.0\",\"prerelease\":false,\"assets\":[{\"name\":\"termux-api-app_v0.53.0+github.debug.apk\",\"size\":9000000,"
            + "\"browser_download_url\":\"https://github.com/termux/termux-api/releases/download/v0.53.0/termux-api-app_v0.53.0+github.debug.apk\",\"digest\":\"sha256:" + SHA + "\"}]}";
        TermuxRelease.Asset a = TermuxRelease.pick(rel, false, "arm64-v8a");
        assertEquals("termux-api-app_v0.53.0+github.debug.apk", a.name);
        assertEquals(SHA, a.sha);
    }

    @Test public void noFinalReleaseNoFileNoOtherHostIsRefused() {
        refused(app(true, asset("termux-app_v0.119.0-beta.3+github-debug_arm64-v8a.apk", null)), "not a final one");
        refused(app(false, asset("termux-app_v0.118.3+github-debug_x86.apk", null)), "no file for this phone");
        refused("{\"tag_name\":\"x\",\"assets\":[{\"name\":\"termux-app+github_universal.apk\",\"browser_download_url\":\"https://evil.example/termux.apk\"}]}", "not on Termux's own GitHub");
        refused("not json", "could not be read");
    }
    static void refused(String rel, String why) {
        try { TermuxRelease.pick(rel, true, "arm64-v8a"); fail("not refused: " + why); }
        catch (IllegalArgumentException e) { assertTrue(e.getMessage(), e.getMessage().contains(why)); }
    }

    @Test public void githubAndFDroidAreNotMixed() {
        assertEquals(TermuxRelease.Step.SKIP, TermuxRelease.decide("x", "x", "x", true));
        assertEquals(TermuxRelease.Step.INSTALL, TermuxRelease.decide(null, null, "g", true));
        assertEquals(TermuxRelease.Step.INSTALL, TermuxRelease.decide(null, "g", "g", false));
        assertEquals(TermuxRelease.Step.OTHER_SOURCE, TermuxRelease.decide(null, "fdroid", "g", false));
        assertTrue(TermuxRelease.otherSource("Termux:API").contains("f-droid.org/packages/com.termux.api"));
    }

    /* Android's installer, in plain words (2026-12-20: an add-on from another source, a screen that never came back) */
    @Test public void aSharedUserRefusalNamesTheLeftoverAddOns() {
        String says = "INSTALL_FAILED_SHARED_USER_INCOMPATIBLE: Package com.termux has no signatures that match those in shared user com.termux; ignoring!";
        String one = TermuxRelease.sharedUserWords("Termux", says, java.util.Arrays.asList("com.termux.boot"));
        assertTrue(one, one.contains("Termux:Boot is still installed") && one.contains("Remove it"));
        String two = TermuxRelease.sharedUserWords("Termux", says, java.util.Arrays.asList("com.termux.api", "com.termux.widget", "com.termux.x11"));
        assertTrue(two, two.contains("Termux:API, Termux:Widget and Termux:X11 are still installed") && two.contains("Remove them"));
        String none = TermuxRelease.sharedUserWords("Termux:API", "INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match", java.util.Collections.<String>emptyList());
        assertTrue(none, none.contains("Secure Folder"));
        assertEquals("any other refusal keeps Android's own words", null, TermuxRelease.sharedUserWords("Termux", "INSTALL_FAILED_INSUFFICIENT_STORAGE", java.util.Arrays.asList("com.termux.boot")));
        assertEquals(null, TermuxRelease.sharedUserWords("Termux", null, null));
        assertEquals("Termux:Float", TermuxRelease.nameOf("com.termux.window"));
        assertEquals("only Termux's own packages can be removed from here", null, TermuxRelease.nameOf("com.android.settings"));
    }

    @Test public void theDownloadSaysHowMuchOfHowMuch() {
        assertEquals("7.1 / 112.0 MB \u00b7 6 %", TermuxRelease.progressWords(7_444_889L, 117_440_512L));
        assertEquals("0.0 / 112.0 MB \u00b7 0 %", TermuxRelease.progressWords(0, 117_440_512L));
        assertEquals("112.0 / 112.0 MB \u00b7 100 %", TermuxRelease.progressWords(117_440_512L, 117_440_512L));
        assertEquals("no size from the release: only what came", "7.1 MB", TermuxRelease.progressWords(7_444_889L, 0));
    }

    @Test public void anEmptyAnswerIsSaidInPlainWords() {
        assertTrue(TermuxRelease.plain("End of input at character 0 of ").startsWith("GitHub sent Core an empty answer"));
        assertTrue(TermuxRelease.plain("GitHub's answer could not be read").startsWith("GitHub sent Core an empty answer"));
        assertTrue(TermuxRelease.plain("HTTP 403").contains("limit"));
        assertTrue(TermuxRelease.plain("Unable to resolve host \"api.github.com\"").contains("could not reach GitHub"));
        assertTrue(TermuxRelease.plain(null).contains("without a reason"));
        assertEquals("anything else as it came", "The release publishes no SHA-256", TermuxRelease.plain("The release publishes no SHA-256"));
    }

    @Test public void theWaitingInstallScreenOpensAgainOnlyWhenItMust() {
        assertTrue("Android dropped it in the background: open it on return", TermuxRelease.reopenOnReturn(true, false, true, true, 60_000));
        assertTrue("the owner turned on Allow from this source from it: Android closed it", TermuxRelease.reopenOnReturn(true, true, true, false, 5_000));
        assertTrue("not right after opening it", !TermuxRelease.reopenOnReturn(true, true, true, false, 1_000));
        assertTrue("it is on screen and nothing changed: Core coming back after Install must not open it twice", !TermuxRelease.reopenOnReturn(true, true, true, true, 60_000));
        assertTrue("nothing waits", !TermuxRelease.reopenOnReturn(false, false, true, false, 60_000));
    }
    @Test public void termuxItselfIsNeverOfferedForRemoval() {
        String says = "INSTALL_FAILED_SHARED_USER_INCOMPATIBLE: Package com.termux.api has no signatures that match those in shared user com.termux; ignoring!";
        String words = TermuxRelease.sharedUserWords("Termux:API", says, java.util.Arrays.asList("com.termux"));
        assertTrue("expected refusal words", words != null);
        assertTrue("must not tell owner to remove Termux: " + words, !words.contains("Remove it") && !words.contains("button below"));
        assertTrue("must explain Termux holds models: " + words, words.toLowerCase(java.util.Locale.ROOT).contains("models"));
        assertTrue("must explain add-on must come from same place: " + words, words.toLowerCase(java.util.Locale.ROOT).contains("same place"));

        String mixed = TermuxRelease.sharedUserWords("Termux:API", says, java.util.Arrays.asList("com.termux", "com.termux.boot"));
        assertTrue("mixed refusal still protects Termux: " + mixed, mixed != null && mixed.toLowerCase(java.util.Locale.ROOT).contains("models"));
        assertTrue("mixed refusal still names removable add-on: " + mixed, mixed.contains("Termux:Boot") && mixed.contains("button below"));

        assertTrue("com.termux must never be removable", !TermuxRelease.removable("com.termux"));
        assertTrue("add-ons remain removable", TermuxRelease.removable("com.termux.api") && TermuxRelease.removable("com.termux.boot"));
        assertTrue("non-Termux apps are never removable", !TermuxRelease.removable("com.android.settings") && !TermuxRelease.removable(null));
        assertEquals(java.util.Arrays.asList("com.termux.boot", "com.termux.x11"),
            TermuxRelease.removableLeftovers(java.util.Arrays.asList("com.termux", "com.termux.boot", "com.termux.x11")));
    }

    @Test public void sumsUrlOnOtherHostIsRefused() {
        String rel = app(false,
            asset("termux-app_v0.118.3+github-debug_arm64-v8a.apk", null),
            "{\"name\":\"termux-app_v0.118.3+github-debug_sha256sums\",\"size\":200,\"browser_download_url\":\"https://evil.example/sha256sums\"}");
        refused(rel, "not on Termux's own GitHub");
    }
}
