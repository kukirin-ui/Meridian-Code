package meridian.fixer.fingerprint;

import static org.junit.Assert.*;
import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class FingerprintTest {
    @Test public void theSameFailureWithOtherValuesGroupsTogether() {
        Fingerprint.Result a = Fingerprint.of("clang", null, "", "foo.c:3:10: fatal error: 'zlib.h' file not found");
        Fingerprint.Result b = Fingerprint.of("clang", null, "", "bar.c:91:2: fatal error: 'zlib.h' file not found");
        Fingerprint.Result c = Fingerprint.of("clang", null, "", "bar.c:91:2: fatal error: 'ssl.h' file not found");
        assertEquals(a.id, b.id);
        assertEquals(a.id, c.id);                       /* the header is a parameter: one issue "header not found" */
        assertEquals("message", a.basis);
        assertNotEquals(a.id, Fingerprint.of("gcc", null, "", "foo.c:3:10: fatal error: 'zlib.h' file not found").id);
    }
    @Test public void aStackWinsOverTheMessage() {
        Fingerprint.Result s1 = Fingerprint.of("python", Arrays.asList("app/main.py:run:12", "app/io.py:load:40"), "KeyError", "KeyError: 'a'");
        Fingerprint.Result s2 = Fingerprint.of("python", Arrays.asList("app/main.py:run:15", "app/io.py:load:44"), "KeyError", "KeyError: 'zzz'");
        assertEquals("stack", s1.basis);
        assertEquals(s1.id, s2.id);                     /* line numbers moved, same place in the code */
        assertEquals("exception", Fingerprint.of("python", Collections.emptyList(), "KeyError", "x").basis);
    }
    @Test public void normalizeRemovesParameters() {
        assertEquals("cannot open <path> version <ver> at <hex>, <n> bytes", Fingerprint.normalize("Cannot open /data/x/y.so version 3.10.2 at 0x7ffd12, 4096 bytes"));
    }
}
