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
}
