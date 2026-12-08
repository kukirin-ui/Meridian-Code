package meridian.hardware.killer;

import static org.junit.Assert.*;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.Test;

/** The old Gaming task killer's rules, as its smali decides them. */
public final class KillerTest {
    static final Map<String, Integer> FLAGS = Map.of("com.mobile.legends", 0, "com.instagram.android", 0, "com.termux", 0, "com.android.vending", 0x81,
        "com.android.calendar", 0x1, "com.sec.android.app.launcher", 0x1, "com.example.keyboard", 0);

    @Test public void targetsKeepWhatMustNeverStop() {
        List<String> t = Killer.targets(List.of("com.mobile.legends", "com.termux", "com.instagram.android", "com.instagram.android", "android", "bad name", "com.android.calendar",
            "com.android.vending", "com.example.keyboard", "com.not.installed", "com.android.systemui.plugin"), Set.of("com.example.keyboard"), FLAGS::get);
        assertEquals(List.of("com.mobile.legends", "com.instagram.android", "com.android.vending"), t);
    }

    @Test public void atMostEightyAreLookedAt() {
        java.util.List<String> many = new java.util.ArrayList<>(); for (int i = 0; i < 100; i++) many.add("com.app.n" + i);
        assertEquals(80, Killer.targets(many, Set.of(), p -> 0).size());
    }

    @Test public void fromAndroid14OnNothingIsStoppedAndTheAnswerSaysSo() {
        List<String> t = List.of("com.mobile.legends", "com.instagram.android");
        assertEquals("{\"asked\":2,\"skipped\":3,\"sdk\":33}", Killer.killAnswer(5, t, 33));
        assertEquals("the owner's S26 (Android 16): nothing", "{\"asked\":0,\"skipped\":3,\"sdk\":36}", Killer.killAnswer(5, t, 36));
    }

    @Test public void theListIsMostRecentFirstThenByName() {
        Map<String, String> launcher = Map.of("com.b", "Beta", "com.a", "alpha", "com.c", "Gamma", "com.termux", "Termux", "com.keep", "Keep");
        Map<String, Long> last = new java.util.HashMap<>(Map.of("com.b", 5L, "com.a", 5L, "com.c", 9L, "com.termux", 10L, "com.keep", 1L, "com.notlauncher", 99L));
        String j = Killer.list(launcher, last, Set.of("com.keep"), p -> false, true, "usage", 36);
        assertEquals("{\"usage\":true,\"source\":\"usage\",\"sdk\":36,\"apps\":[{\"pkg\":\"com.c\",\"label\":\"Gamma\",\"last\":9},{\"pkg\":\"com.a\",\"label\":\"alpha\",\"last\":5},{\"pkg\":\"com.b\",\"label\":\"Beta\",\"last\":5}]}", j);
    }
}
