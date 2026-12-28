package meridian.fixer.localize;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.fixer.program.Program;
import meridian.fixer.sbfl.Sbfl;
import org.junit.Test;

/** The ranking from the error alone: named places, an unknown name, a wrong output, and coverage. */
public class LocalizeTest {
    static Program.File file(String path, String... lines) { return new Program.File(path, Arrays.asList(lines)); }
    static Map<String, Object> err(String text) { Map<String, Object> e = new LinkedHashMap<>(); e.put("text", text); return e; }
    static double at(List<Sbfl.Location> rs, String path, int line) {
        for (Sbfl.Location l : rs) if (path.equals(l.file) && l.line == line) return l.w;
        return -1;
    }

    @Test public void theLineTheErrorNamesIsFirstAndASecondPlaceIsLower() {
        List<Program.File> prog = Arrays.asList(file("a.py", "x = 1", "print(x)"), file("b.py", "y = 2"));
        List<Sbfl.Location> rs = Localize.localize("python", null, err("a.py:2: error\nb.py:1: error"), prog, null);
        assertEquals(100, at(rs, "a.py", 2), 0);
        assertEquals(92, at(rs, "b.py", 1), 0);
        assertEquals(1, at(rs, "a.py", 1), 0);
        assertEquals("a.py", rs.get(0).file);
        assertEquals(2, rs.get(0).line);
    }

    @Test public void aLineThatUsesAnUnknownNameIsWeighedAboveTheRest() {
        List<Program.File> prog = Arrays.asList(file("a.py", "print(totl)", "total = 1"));
        List<Sbfl.Location> rs = Localize.localize("python", null, err("NameError: name 'totl' is not defined"), prog, null);
        assertEquals(70, at(rs, "a.py", 1), 0);
        assertEquals(1, at(rs, "a.py", 2), 0);
        List<Sbfl.Location> quiet = Localize.localize("python", null, err("all good"), prog, null);
        assertEquals(1, at(quiet, "a.py", 1), 0);
    }

    @Test public void aBlankLineIsNotRanked() {
        List<Program.File> prog = Arrays.asList(file("a.py", "x = 1", "", "y = 2"));
        List<Sbfl.Location> rs = Localize.localize("python", null, err("boom"), prog, null);
        assertEquals(-1, at(rs, "a.py", 2), 0);
        assertEquals(2, rs.size());
    }

    @Test public void aWrongOutputPointsAtThePrintAndTheAssignmentBehindIt() {
        List<Program.File> prog = Arrays.asList(file("a.py", "n = 4", "print(f\"hello {n}\")", "print(\"other\")"));
        Map<String, Object> e = err("stdout differs");
        e.put("tool", "diff");
        e.put("out", "hello 4");
        List<Sbfl.Location> rs = Localize.localize("python", "hello 5", e, prog, null);
        assertTrue(at(rs, "a.py", 2) > at(rs, "a.py", 1));
        assertTrue(at(rs, "a.py", 1) > at(rs, "a.py", 3));
        assertEquals(1, at(rs, "a.py", 3), 0);
    }

    @Test public void coverageRaisesALineOnlyTheFailuresRan() {
        List<Program.File> prog = Arrays.asList(file("a.py", "x = 1", "y = 2"));
        Map<String, Object> none = new LinkedHashMap<>();
        none.put("totalFailed", 0);
        List<Sbfl.Location> same = Localize.localize("python", null, err("boom"), prog, none);
        assertEquals(1, at(same, "a.py", 1), 0);
        assertEquals(1, at(same, "a.py", 2), 0);
        Map<String, Object> cov = new LinkedHashMap<>();
        cov.put("totalFailed", 2);
        Map<String, Object> failed = new LinkedHashMap<>(); failed.put("a.py:2", 2);
        Map<String, Object> passed = new LinkedHashMap<>(); passed.put("a.py:1", 4);
        cov.put("failed", failed); cov.put("passed", passed);
        List<Sbfl.Location> rs = Localize.localize("python", null, err("boom"), prog, cov);
        assertTrue(at(rs, "a.py", 2) > at(rs, "a.py", 1));
        assertEquals("a.py", rs.get(0).file);
        assertEquals(2, rs.get(0).line);
    }

    @Test public void aCommaInsideAStringDoesNotSplitTheArguments() {
        assertEquals(Arrays.asList("\"a, b\"", "c"), Localize.splitArgs("\"a, b\", c"));
        assertEquals(Arrays.asList("a", "b"), Localize.splitArgs("a, b"));
    }

    @Test public void aCallIsNamedAndAKeywordOrAStringIsNot() {
        assertEquals(Arrays.asList("save"), Localize.callsIn("save(n)", "python"));
        assertTrue(Localize.callsIn("return 1", "python").isEmpty());
        assertTrue(Localize.callsIn(Program.mask("name = \"save(n)\"", "python"), "python").isEmpty());
    }

    @Test public void anAssignmentIsNotAMereUse() {
        assertTrue(Localize.assignRe("n").matcher(Program.mask("n = 4", "python")).find());
        assertFalse(Localize.assignRe("n").matcher(Program.mask("print(n)", "python")).find());
    }

    @Test public void aBranchThatReturnsIsAGuardAndOneThatFallsThroughIsNot() {
        Program.File exits = file("a.py", "if ready:", "    return 1", "x = 2");
        assertTrue(Localize.guardExits(exits, 0, "python"));
        Program.File falls = file("a.py", "if ready:", "    x = 1", "y = 2");
        assertFalse(Localize.guardExits(falls, 0, "python"));
    }
}
