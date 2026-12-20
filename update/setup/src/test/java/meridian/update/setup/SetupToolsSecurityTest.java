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
}
