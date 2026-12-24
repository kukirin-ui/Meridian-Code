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
    /** MASTER G6: a missing header or symbol is one failure wherever and at whatever position it shows up */
    @Test public void positionsAndDirectoriesDoNotSplitOneFailure() {
        String[] same = {
            "src/net/http.c:12:5: fatal error: 'curl/curl.h' file not found",
            "/data/data/com.termux/files/home/proj/lib/x.c:3:1: fatal error: 'curl/curl.h' file not found",
        };
        String id = Fingerprint.of("clang", null, "", same[0]).id;
        for (String m : same) assertEquals(m, id, Fingerprint.of("clang", null, "", m).id);
        assertEquals(Fingerprint.of("javac", null, "", "Foo.java:12: error: cannot find symbol").id,
                     Fingerprint.of("javac", null, "", "app/src/Bar.java:300: error: cannot find symbol").id);
    }

    @Test public void normalizeRemovesParameters() {
        assertEquals("cannot open <p> version <ver> at <h>, <n> bytes", Fingerprint.normalize("Cannot open /data/x/y.so version 3.10.2 at 0x7ffd12, 4096 bytes"));
    }

    /** the audit of 24.12.: words of a to f are words, a hash may be upper case, a Makefile has lines, a frame may have a number in its name */
    @Test public void whatTheAuditFound() {
        assertEquals("the defaced affable page", Fingerprint.normalize("the defaced affable page"));
        assertEquals(Fingerprint.normalize("commit 1a2b3c4d5e"), Fingerprint.normalize("commit 9F8E7D6C5B"));
        assertEquals(Fingerprint.normalize("Makefile:14: *** missing separator"), Fingerprint.normalize("Makefile:88: *** missing separator"));
        assertNotEquals(Fingerprint.of("a", java.util.Arrays.asList("x.c:12:op:2b"), "", "").id, Fingerprint.of("a", java.util.Arrays.asList("x.c:12:opb"), "", "").id);
        assertNotEquals(Fingerprint.of("a", java.util.Arrays.asList("f", "g"), "", "").id, Fingerprint.of("a", java.util.Arrays.asList("f\nframe:g"), "", "").id);
    }
}
