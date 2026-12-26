package meridian.front.shell;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.Test;

/**
 * Regression checks for Aurora ear-recovery hooks and Activity lifecycle wiring across Core and the family shells.
 */
public class LifecycleWiringTest {
    private static Path repoRoot() {
        Path cur = Paths.get(System.getProperty("user.dir")).toAbsolutePath();
        while (cur != null) {
            if (Files.isRegularFile(cur.resolve("settings.gradle")) && Files.isDirectory(cur.resolve("front/core"))) {
                return cur;
            }
            cur = cur.getParent();
        }
        throw new IllegalStateException("Could not locate repository root from " + System.getProperty("user.dir"));
    }

    private static String read(String rel) throws IOException {
        return Files.readString(repoRoot().resolve(rel), StandardCharsets.UTF_8);
    }

    private static String stripComments(String src) {
        return src.replaceAll("/\\*[\\s\\S]*?\\*/", "").replaceAll("//[^\\n]*", "");
    }

    private static String methodBody(String src, String signatureRegex) {
        Matcher m = Pattern.compile(signatureRegex).matcher(src);
        assertTrue("Expected method matching: " + signatureRegex, m.find());
        int open = src.indexOf('{', m.end() - 1);
        assertTrue("Expected opening brace for method: " + signatureRegex, open >= 0);
        int depth = 0;
        for (int i = open; i < src.length(); i++) {
            char ch = src.charAt(i);
            if (ch == '{') depth++;
            else if (ch == '}') {
                depth--;
                if (depth == 0) return src.substring(open, i + 1);
            }
        }
        throw new AssertionError("Unclosed method body for: " + signatureRegex);
    }

    /** A touch without a finger is shown in all five apps, a finger's is not (the owner, 26 December: nobody saw what the agent pressed) */
    @Test public void aProgramsTouchIsShownInEveryApp() throws IOException {
        for (String f : new String[] { "front/shell/src/android/java/com/meridian/shell/MainActivity.java", "front/core/src/android/java/com/meridian/core/CoreActivity.java" })
            assertTrue(f, read(f).contains("dispatchTouchEvent(android.view.MotionEvent e) { meridian.front.shell.TouchPulse.see(this, e); return super.dispatchTouchEvent(e); }"));
        assertTrue("a real finger draws nothing", read("front/shell/src/android/java/meridian/front/shell/TouchPulse.java").contains("e.getDeviceId() >= 0) return;"));
    }

    @Test
    public void bootAndUpdateRegisterAuroraEarRecoveryInCoreApp() throws IOException {
        String manifest = read("front/core/src/android/AndroidManifest.xml");
        assertTrue("Core manifest must request RECEIVE_BOOT_COMPLETED",
            manifest.contains("android.permission.RECEIVE_BOOT_COMPLETED"));
        assertTrue("Core manifest must declare RefreshReceiver with exported=false",
            manifest.contains("android:name=\"com.meridian.core.refresh.RefreshReceiver\" android:exported=\"false\""));
        assertTrue("RefreshReceiver must listen for BOOT_COMPLETED",
            manifest.contains("android.intent.action.BOOT_COMPLETED"));
        assertTrue("RefreshReceiver must listen for MY_PACKAGE_REPLACED",
            manifest.contains("android.intent.action.MY_PACKAGE_REPLACED"));

        String coreApp = stripComments(read("front/core/src/android/java/com/meridian/core/CoreApp.java"));
        assertTrue("CoreApp.wire must register RefreshReceiver.onBoot",
            Pattern.compile("RefreshReceiver\\.onBoot\\s*\\(").matcher(coreApp).find());
        assertTrue("RefreshReceiver.onBoot callback must call AuralisKeep.resume(..., false, ...) from background",
            Pattern.compile("RefreshReceiver\\.onBoot\\s*\\([^;]*AuralisKeep\\.resume\\s*\\([^,]+,\\s*false\\s*,").matcher(coreApp).find());
    }

    @Test
    public void coreActivityOnResumeRecoversAuroraEarsOffUiThread() throws IOException {
        String coreAct = stripComments(read("front/core/src/android/java/com/meridian/core/CoreActivity.java"));
        String onResume = methodBody(coreAct, "protected\\s+void\\s+onResume\\s*\\(\\s*\\)");
        assertTrue("CoreActivity.onResume must trigger Aurora ear recovery",
            onResume.contains("queueAuroraResume()") || onResume.contains("Auralis.handle") || onResume.contains("AuralisKeep.resume"));
        assertTrue("CoreActivity must invoke Auralis.handle(..., \"resume\", ..., \"core\") on auroraState lane",
            Pattern.compile("auroraState\\.execute\\s*\\([\\s\\S]*?Auralis\\.handle\\s*\\([^,]+,\\s*\"resume\"[^)]*,\\s*\"core\"\\s*\\)").matcher(coreAct).find());
    }

    @Test
    public void chatShellIsolatesSessionsPerActivityAndGuardsAgentHost() throws IOException {
        String src = stripComments(read("front/chat/src/android/java/meridian/front/chat/ChatShell.java"));
        assertTrue("ChatShell must preserve ShellApp.APP contract", src.contains("public static final ShellApp APP = new ChatShell();"));
        assertTrue("ChatShell must track per-Activity sessions",
            Pattern.compile("Map<\\s*Activity\\s*,\\s*Session\\s*>\\s+sessions").matcher(src).find());
        assertFalse("ChatShell must not store mutable FilesBridge directly on singleton APP",
            Pattern.compile("(?m)^\\s{4}FilesBridge\\s+files\\s*;").matcher(src).find());
        assertFalse("ChatShell must not store mutable Ears directly on singleton APP",
            Pattern.compile("(?m)^\\s{4}Ears\\s+ears\\s*;").matcher(src).find());
        assertFalse("ChatShell must not store mutable Deck directly on singleton APP",
            Pattern.compile("(?m)^\\s{4}Deck\\s+deck\\s*;").matcher(src).find());
        assertTrue("ChatShell.destroy must remove only the destroyed Activity's session",
            src.contains("sessions.remove(act)"));
        assertTrue("ChatShell must only clear AgentPhone.host when it still points to the pausing/destroying Activity",
            src.contains("if (AgentPhone.host == act) AgentPhone.host = null;"));
    }

    @Test
    public void gamingShellIsolatesSessionsPerActivity() throws IOException {
        String src = stripComments(read("front/gaming/src/android/java/meridian/front/gaming/GamingShell.java"));
        assertTrue("GamingShell must preserve ShellApp.APP contract", src.contains("public static final ShellApp APP = new GamingShell();"));
        assertTrue("GamingShell must track per-Activity sessions",
            Pattern.compile("Map<\\s*Activity\\s*,\\s*Session\\s*>\\s+sessions").matcher(src).find());
        assertFalse("GamingShell must not store mutable GamingPhone directly on singleton APP",
            Pattern.compile("(?m)^\\s{4}GamingPhone\\s+phone\\s*;").matcher(src).find());
        assertTrue("GamingShell.destroy must remove only the destroyed Activity's session",
            src.contains("sessions.remove(act)"));
    }

    @Test
    public void parallelShellIsolatesSessionsPerActivity() throws IOException {
        String src = stripComments(read("front/parallel/src/android/java/meridian/front/parallel/ParallelShell.java"));
        assertTrue("ParallelShell must preserve ShellApp.APP contract", src.contains("public static final ShellApp APP = new ParallelShell();"));
        assertTrue("ParallelShell must track per-Activity sessions",
            Pattern.compile("Map<\\s*Activity\\s*,\\s*Session\\s*>\\s+sessions").matcher(src).find());
        assertFalse("ParallelShell must not store mutable ParallelPhone directly on singleton APP",
            Pattern.compile("(?m)^\\s{4}ParallelPhone\\s+phone\\s*;").matcher(src).find());
        assertFalse("ParallelShell must not store mutable Ears directly on singleton APP",
            Pattern.compile("(?m)^\\s{4}Ears\\s+ears\\s*;").matcher(src).find());
        assertTrue("ParallelShell.destroy must remove only the destroyed Activity's session",
            src.contains("sessions.remove(act)"));
    }

    @Test
    public void meridianGamesHasSingleAuthoritativeOwnerInGamingShell() throws IOException {
        String gamingShell = stripComments(read("front/gaming/src/android/java/meridian/front/gaming/GamingShell.java"));
        String coreAsync = stripComments(read("bus/link/src/android/java/com/meridian/shell/CoreAsync.java"));
        assertTrue("GamingShell must attach MeridianGames",
            gamingShell.contains("\"MeridianGames\"") && gamingShell.contains("new GameScan("));
        assertFalse("CoreAsync must not reflectively instantiate GameScan",
            coreAsync.contains("com.meridian.shell.GameScan"));
        assertFalse("CoreAsync must not overwrite MeridianGames",
            coreAsync.contains("\"MeridianGames\""));
    }

    @Test
    public void mainActivityOnDestroyDetachesAndDestroysWebView() throws IOException {
        String mainAct = stripComments(read("front/shell/src/android/java/com/meridian/shell/MainActivity.java"));
        String onDestroy = methodBody(mainAct, "protected\\s+void\\s+onDestroy\\s*\\(\\s*\\)");
        int appDestroy = onDestroy.indexOf("app.destroy(this, web)");
        int stopLoading = onDestroy.indexOf(".stopLoading()");
        int removeView = onDestroy.indexOf(".removeView(");
        int webDestroy = onDestroy.indexOf(".destroy()");
        assertTrue("MainActivity.onDestroy must call app.destroy(this, web)", appDestroy >= 0);
        assertTrue("MainActivity.onDestroy must null web before/during teardown", onDestroy.contains("web = null;"));
        assertTrue("MainActivity.onDestroy must call stopLoading() on the WebView", stopLoading > appDestroy);
        assertTrue("MainActivity.onDestroy must detach the WebView from its parent ViewGroup", removeView > stopLoading);
        assertTrue("MainActivity.onDestroy must call destroy() on the WebView after detaching", webDestroy > removeView);
    }
}
