package meridian.update.setup;

import org.junit.Test;
import static org.junit.Assert.*;
import java.nio.file.*;

public class SetupToolsSecurityTest {
    /** a file of this station by its path from the repository root, found whether the test runs from the root or, as
     *  Gradle runs it, from the station's own folder (update/setup) */
    static String read(String fromRoot) throws Exception {
        Path p = Paths.get(fromRoot);
        if (!Files.exists(p)) p = Paths.get(fromRoot.replaceFirst("^update/setup/", ""));
        return Files.readString(p);
    }

    @Test
    public void installToolsHasGuards() throws Exception {
        String src = read("update/setup/src/android/java/com/meridian/core/setup/MeridianSetup.java");
        assertTrue("TOOLS is a fixed list", src.contains("static final String TOOLS = \"binutils radare2 openjdk-21 clang make\""));
        assertTrue("respects Core's internet switch", src.contains("netOk(c)") && src.contains("Core's internet is off"));
        assertTrue("cannot start twice", src.contains("state.has(\"toolsRun\")") && src.contains("already installing"));
    }


    @Test
    public void installToolsRefusesActiveSetupRun() throws Exception {
        String src = read("update/setup/src/android/java/com/meridian/core/setup/MeridianSetup.java");
        assertTrue("refuses tools install while setup is running",
            src.contains("running || packages.hasJob(\"setup\")") && src.contains("setup is running"));
    }

    @Test
    public void inventoryEscapesVersion() throws Exception {
        String sh = read("update/setup/src/main/resources/termux/meridian-setup.sh");
        assertTrue("jesc escapes quotes and newlines", sh.contains("s=${s//\\\\/\\\\\\\\}") && sh.contains("s=${s//\\\"/\\\\\\\"}"));
        assertTrue("tools version goes through jesc", sh.contains("jesc \"$tv\""));
    }

    /** the real function in a real bash: Termux's default when nothing is chosen, never over the owner's choice */
    @Test
    public void setupChoosesOneMirrorAndKeepsTheOwners() throws Exception {
        String sh = read("update/setup/src/main/resources/termux/meridian-setup.sh");
        int a = sh.indexOf("one_mirror() {"), b = sh.indexOf("\n}\n", a); assertTrue(a > 0 && b > a);
        assertTrue("before anything is installed", sh.indexOf("    one_mirror\n") < sh.indexOf("    pkg --check-mirror update -y") && sh.indexOf("    one_mirror\n") > b);
        Path p = Files.createTempDirectory("prefix"), m = Files.createDirectories(p.resolve("etc/termux/mirrors/europe")).getParent(), chosen = p.resolve("etc/termux/chosen_mirrors");
        Files.writeString(m.resolve("default"), "MAIN=x\n");
        ProcessBuilder r = new ProcessBuilder("bash", "-c", sh.substring(a, b + 3) + "one_mirror"); r.environment().put("PREFIX", p.toString());
        assertEquals(0, r.start().waitFor()); assertEquals(m.resolve("default").toRealPath(), chosen.toRealPath());
        Files.delete(chosen); Files.createSymbolicLink(chosen, m.resolve("europe"));
        assertEquals(0, r.start().waitFor()); assertEquals(m.resolve("europe").toRealPath(), chosen.toRealPath());
    }

    /** pkg's output goes through tail, whose end is always well: what is there is asked of dpkg */
    @Test public void aFailedInstallIsNotCalledOk() throws Exception {
        String sh; try (java.io.InputStream in = SetupToolsSecurityTest.class.getResourceAsStream("/termux/meridian-setup.sh")) { sh = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8); }
        int a = sh.indexOf("  PKGS=\"${PKG_ORDER[*]}"), b = sh.indexOf("  for c in llama-server", a); assertTrue(a > 0 && b > a);
        for (String left : new String[] { "libpopt", "" }) {
            String head = "PKG_ORDER=(python libpopt); HAVE=' python '; one_mirror() { :; }; fail() { echo \"FAILED $*\"; exit 1; }\n"
                + "dpkg() { case \"$HAVE\" in *\" $2 \"*) return 0;; esac; return 1; }\n"
                + "pkg() { [ \"$2\" = update ] && return 0; HAVE=\" python libpopt termux-api \"; echo done; " + (left.isEmpty() ? "" : "HAVE=' python termux-api '; echo 'E: no'; return 100; ") + "}\n";
            Process p = new ProcessBuilder("bash", "-c", "shopt -s lastpipe; " + head + sh.substring(a, b).replace("pkg install -y", "pkg install -y >/dev/null; pkg install -y") + "echo GOOD").redirectErrorStream(true).start();
            String out = new String(p.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8); p.waitFor();
            if (left.isEmpty()) assertTrue(out, out.endsWith("GOOD\n")); else assertTrue(out, out.contains("FAILED packages did not install: libpopt") && !out.contains("GOOD"));
        }
    }
}
