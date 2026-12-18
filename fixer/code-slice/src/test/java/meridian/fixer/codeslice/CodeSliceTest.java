package meridian.fixer.codeslice;

import static org.junit.Assert.*;
import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

/** What the slice does, in small readable cases. */
public class CodeSliceTest {
    static CodeSlice.Source py(String path, int functions) {
        List<String> L = new ArrayList<>();
        for (int k = 0; k < functions; k++) { L.add("def f" + k + "(x):"); for (int i = 0; i < 20; i++) L.add("    x = x + " + i + (k > 0 && i == 5 ? " + f" + (k - 1) + "(x)" : "")); L.add("    return x"); L.add(""); }
        return new CodeSlice.Source(path, L);
    }

    @Test public void JavaAndKotlinErrorsLocateTheirSourceAndMethods() {
        CodeSlice.Source java = new CodeSlice.Source("src/Main.java", List.of("class Main {", "    public void runTask() {", "        missing();", "    }", "}"));
        CodeSlice.Source kotlin = new CodeSlice.Source("src/Worker.kt", List.of("class Worker {", "    suspend fun runTask() {", "        missing()", "    }", "}"));
        assertEquals("src/Main.java:3", CodeSlice.locations("src/Main.java:3: error: cannot find symbol", List.of(java)).get(0).toString());
        assertEquals("src/Worker.kt:3", CodeSlice.locations("src/Worker.kt:3:5: error: Unresolved reference: missing", List.of(kotlin)).get(0).toString());
        CodeSlice.Source swift = new CodeSlice.Source("Sources/App.swift", List.of("func run() {", "    missing()", "}"));
        assertEquals("Sources/App.swift:2", CodeSlice.locations("Sources/App.swift:2: error: cannot find symbol", List.of(swift)).get(0).toString());
        assertTrue(Lang.definition("java", "runTask").matcher("    public void runTask() {").find());
        assertTrue(Lang.definition("kotlin", "runTask").matcher("    suspend fun runTask() {").find());
    }

    @Test public void aShortProgramIsShownWhole() {
        CodeSlice.Source f = py("main.py", 3);
        CodeSlice.Slice s = CodeSlice.slice(new CodeSlice.Failure("python", "  File \"main.py\", line 30, in f1\nTypeError", 1, ""), List.of(f));
        assertTrue(s.whole);
        assertEquals("main.py:30", s.hits.get(0).toString());
    }

    @Test public void aLongProgramIsCutToTheFailingFunctionAndWhatItCalls() {
        CodeSlice.Source f = py("main.py", 40);                       /* 40 functions of 23 lines: 920 lines */
        int failing = 23 * 30 + 7;                                    /* inside f30, which calls f29 */
        CodeSlice.Slice s = CodeSlice.slice(new CodeSlice.Failure("python", "Traceback (most recent call last):\n  File \"main.py\", line " + failing + ", in f30\nTypeError", 1, ""), List.of(f));
        assertFalse(s.whole);
        assertTrue(CodeSlice.count(s.segs) <= CodeSlice.MAX_LINES);
        boolean caller = false, callee = false;
        for (CodeSlice.Seg g : s.segs) { caller |= g.a <= failing && g.b >= failing; callee |= g.a <= 23 * 29 + 1 && g.b >= 23 * 29 + 1; }
        assertTrue("the failing line is shown", caller);
        assertTrue("the function it calls is shown", callee);
    }

    @Test public void aTracebackPointsAtItsLastFrame() {
        CodeSlice.Source f = py("app/main.py", 2);
        List<CodeSlice.Hit> h = CodeSlice.locations("Traceback (most recent call last):\n  File \"./app/main.py\", line 3\n  File \"/home/u/main.py\", line 9\nValueError", List.of(f));
        assertEquals("app/main.py:9", h.get(0).toString());
    }

    @Test public void aLockedTestFileRewritesWhatItCalls() {
        CodeSlice.Source test = new CodeSlice.Source("test.py", List.of("def test_sum():", "    assert total([1, 2]) == 3")), lib = new CodeSlice.Source("lib.py", List.of("def total(xs):", "    return 0"));
        CodeSlice.Failure c = new CodeSlice.Failure("python", "  File \"test.py\", line 2, in test_sum\nAssertionError", 1, "");
        List<CodeSlice.Source> files = List.of(test, lib);
        List<CodeSlice.Region> r = CodeSlice.regions(c, files, CodeSlice.slice(c, files), p -> !p.equals("test.py"));
        assertEquals("[lib.py:1-2 total]", r.toString());
    }
}
