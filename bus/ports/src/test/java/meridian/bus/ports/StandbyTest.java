package meridian.bus.ports;

import static org.junit.Assert.*;
import org.junit.Test;
import java.nio.file.Files;
import java.nio.file.Path;

public class StandbyTest {
    @Test public void itAnswersTheSharedDataAndLeavesTheEnginesToCore() {
        for (String m : new String[] { "get", "list", "since", "put", "putif", "del", "add", "pub", "send", "log", "take" }) assertTrue(m, Standby.may(m, "brain"));
        for (String m : new String[] { "mind.put", "lib.search", "engine.ask", "online.now", "clear", null }) assertFalse(String.valueOf(m), Standby.may(m, "brain"));
        assertFalse("learned cards live in the Mind's database: here they would look empty", Standby.may("list", "learned.c"));
        assertFalse(Standby.may("get", null));
        assertTrue(Standby.reads("since")); assertFalse(Standby.reads("add"));
    }
    @Test public void coreIsWokenThreeTimesInTenMinutesAndThenLeftAlone() {
        java.util.ArrayDeque<Long> past = new java.util.ArrayDeque<>();
        for (int i = 0; i < 3; i++) assertTrue(Standby.mayWake(past, 1000L + i * 1000));
        assertFalse(Standby.mayWake(past, 5000)); assertFalse(Standby.mayWake(past, 600_999));
        assertTrue("ten minutes after the first", Standby.mayWake(past, 601_001));
    }
    @Test public void itSaysWhatItDidInOneSentence() {
        assertEquals("{\"at\":5,\"ms\":1840,\"reads\":14,\"writes\":1}", Standby.record(5, 1840, 14, 1));
        assertEquals("Core was away for 1.8 s and came back by itself. Its stand-in answered the apps meanwhile (14 readings, 1 change kept).", Standby.says(1840, 14, 1));
    }
    /** a stand-in in Core's own process, or one that starts all of Core, is none */
    @Test public void itIsAProcessOfItsOwnWithoutCoresParts() throws Exception {
        String root = Files.isDirectory(Path.of("front")) ? "" : "../../", man = Files.readString(Path.of(root + "front/core/src/android/AndroidManifest.xml"));
        String mine = man.substring(man.indexOf("com.meridian.core.data.StandbyProvider"));
        assertTrue(mine.substring(0, mine.indexOf("/>")).contains("android:process=\":standby\""));
        assertTrue(mine.substring(0, mine.indexOf("/>")).contains("readPermission=\"com.meridian.permission.FAMILY_PREFS\""));
        String app = Files.readString(Path.of(root + "front/core/src/android/java/com/meridian/core/CoreApp.java"));
        assertTrue(app.indexOf("if (standby()) return;") < app.indexOf("wire(this)"));
    }
}
