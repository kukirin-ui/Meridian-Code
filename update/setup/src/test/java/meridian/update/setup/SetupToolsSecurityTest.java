package meridian.update.setup;

import org.junit.Test;
import static org.junit.Assert.*;
import java.nio.file.*;

public class SetupToolsSecurityTest {
    @Test
    public void installToolsHasGuards() throws Exception {
        String src = Files.readString(Paths.get("update/setup/src/android/java/com/meridian/core/setup/MeridianSetup.java"));
        assertTrue("TOOLS is a fixed list", src.contains("static final String TOOLS = \"binutils radare2 openjdk-21 clang make\""));
        assertTrue("respects Core's internet switch", src.contains("netOk(c)") && src.contains("Core's internet is off"));
        assertTrue("cannot start twice", src.contains("state.has(\"toolsRun\")") && src.contains("already installing"));
    }

    @Test
    public void inventoryEscapesVersion() throws Exception {
        String sh = Files.readString(Paths.get("update/setup/src/main/resources/termux/meridian-setup.sh"));
        assertTrue("jesc escapes quotes and newlines", sh.contains("s=${s//\\\\/\\\\\\\\}") && sh.contains("s=${s//\\\"/\\\\\\\"}"));
        assertTrue("tools version goes through jesc", sh.contains("jesc \"$tv\""));
    }
}
