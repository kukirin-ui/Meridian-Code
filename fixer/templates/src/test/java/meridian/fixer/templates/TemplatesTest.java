package meridian.fixer.templates;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.fixer.program.Program;
import meridian.fixer.sbfl.Sbfl;
import org.junit.Test;

/** One direct test for each fix pattern: it applies, it does not apply, and a string or a comment stays. */
public class TemplatesTest {
    static Program.File file(String path, String... lines) { return new Program.File(path, Arrays.asList(lines)); }
    static Templates.Ctx ctx(String lang, String text, Program.File... files) {
        Templates.Ctx c = new Templates.Ctx();
        c.lang = lang; c.text = text; c.prog = Arrays.asList(files);
        c.ranked = new java.util.ArrayList<>();
        for (Program.File f : files) c.byFile.put(f.path, f);
        return c;
    }
    static void rank(Templates.Ctx c, String path, int line) { c.ranked.add(new Sbfl.Location(path, line, 2)); }
    static boolean has(List<Templates.Cand> cs, String pattern) {
        for (Templates.Cand c : cs) if (pattern.equals(c.pattern)) return true;
        return false;
    }

    @Test public void aNumberWrittenAsTextLosesItsQuotesAndACommentKeepsThem() {
        Program.File code = file("a.py", "x = '5'");
        assertTrue(has(Templates.textNumberPatterns(ctx("python", "", code)), "type"));
        assertTrue(Templates.textNumberPatterns(ctx("python", "", file("a.py", "x = name"))).isEmpty());
        Program.File note = file("a.py", "# x = '5'", "note = \"use 5\"");
        for (Templates.Cand c : Templates.textNumberPatterns(ctx("python", "", note))) {
            assertFalse(c.ins.get(0).startsWith("#"));
            assertTrue(c.ins.get(0).contains("use 5") || !c.ins.get(0).contains("note"));
        }
    }

    @Test public void aMissingJavaTypeGainsItsImport() {
        String err = "Foo.java:3: error: cannot find symbol\n  symbol: class ArrayList";
        Program.File code = file("Foo.java", "package app;", "", "class Foo { ArrayList xs; }");
        List<Templates.Cand> added = Templates.javaImports(ctx("java", err, code));
        assertTrue(has(added, "missing-import"));
        assertEquals("import java.util.ArrayList;", added.get(0).ins.get(0));
        assertEquals(0, added.get(0).del);
        assertTrue(Templates.javaImports(ctx("java", "Foo.java:3: error: cannot find symbol\n  symbol: class NotARealType", code)).isEmpty());
        Program.File commented = file("Foo.java", "// ArrayList stays a comment");
        List<Templates.Cand> beside = Templates.javaImports(ctx("java", err, commented));
        assertTrue(has(beside, "missing-import"));
        for (Templates.Cand c : beside) {
            assertEquals(0, c.del);
            for (String line : c.ins) assertTrue(line.startsWith("import "));
        }
    }

    @Test public void aMissingModuleIsRenamedOnlyOnAnImportLine() {
        String err = "ModuleNotFoundError: No module named 'sy'";
        Program.File code = file("a.py", "import sy");
        assertTrue(has(Templates.importPatterns(ctx("python", err, code)), "missing-import"));
        assertTrue(Templates.importPatterns(ctx("python", "nothing missing", code)).isEmpty());
        Program.File comment = file("a.py", "# import sy", "name = 'sy'");
        List<Templates.Cand> cs = Templates.importPatterns(ctx("python", err, comment));
        for (Templates.Cand c : cs) assertFalse(c.ins.get(0).startsWith("#") || c.ins.get(0).contains("'sy'"));
    }

    @Test public void aPythonHeaderWithoutAColonGainsOneAndACommentDoesNot() {
        Program.File code = file("a.py", "def f()");
        assertTrue(has(Templates.syntaxPatterns(ctx("python", "SyntaxError", code)), "syntax"));
        assertFalse(has(Templates.syntaxPatterns(ctx("python", "SyntaxError", file("a.py", "def f():"))), "syntax"));
        List<Templates.Cand> cs = Templates.syntaxPatterns(ctx("python", "SyntaxError", file("a.py", "# def f()")));
        for (Templates.Cand c : cs) assertFalse(c.ins.get(0).startsWith("# def"));
    }

    @Test public void anUnknownNameIsRenamedToANameAlreadyInTheFile() {
        String err = "NameError: name 'totl' is not defined";
        Program.File code = file("a.py", "print(totl)", "total = 1");
        List<Templates.Cand> named = Templates.namePatterns(ctx("python", err, code));
        assertTrue(has(named, "undefined-name"));
        assertTrue(named.get(0).ins.get(0).contains("total"));
        assertFalse(named.get(0).ins.get(0).contains("totl"));
        assertTrue(Templates.namePatterns(ctx("python", "all good", code)).isEmpty());
    }

    @Test public void anOperatorIsSwappedAndACommentIsNotCode() {
        List<Templates.Cand> swapped = Templates.operatorPatterns(file("a.py", "n = a + b"), 1, "python");
        assertTrue(has(swapped, "operator"));
        boolean minus = false;
        for (Templates.Cand c : swapped) if ("n = a - b".equals(c.ins.get(0))) minus = true;
        assertTrue(minus);
        assertTrue(Templates.operatorPatterns(file("a.py", "ready = True"), 1, "python").isEmpty());
        assertTrue(Templates.operatorPatterns(file("a.py", "# a + b"), 1, "python").isEmpty());
    }

    @Test public void aConditionIsInvertedAndAPlainLineIsNot() {
        assertTrue(has(Templates.invertPatterns(file("a.py", "if ready:"), 1, "python"), "invert"));
        assertTrue(Templates.invertPatterns(file("a.py", "x = 1"), 1, "python").isEmpty());
        List<Templates.Cand> cs = Templates.invertPatterns(file("a.py", "# if ready:"), 1, "python");
        for (Templates.Cand c : cs) assertTrue(c.ins.get(0).startsWith("#"));
    }

    @Test public void anOffByOneTouchesARangeAndNotAName() {
        assertTrue(has(Templates.offByOnePatterns(file("a.py", "for i in range(n):"), 1, "python"), "off-by-one"));
        assertTrue(Templates.offByOnePatterns(file("a.py", "ready = True"), 1, "python").isEmpty());
        List<Templates.Cand> cs = Templates.offByOnePatterns(file("a.py", "# range(n)"), 1, "python");
        for (Templates.Cand c : cs) assertTrue(c.ins.get(0).startsWith("#"));
    }

    @Test public void aReturnConstantIsFlippedAndACommentIsNotAReturn() {
        Program.Fn top = new Program.Fn("", 1, 1, true);
        assertTrue(has(Templates.returnPatterns(file("a.py", "    return True"), 1, "python", top), "return"));
        assertTrue(Templates.returnPatterns(file("a.py", "    x = 1"), 1, "python", top).isEmpty());
        List<Templates.Cand> cs = Templates.returnPatterns(file("a.py", "    # return True"), 1, "python", top);
        for (Templates.Cand c : cs) assertTrue(c.ins.get(0).contains("#"));
    }

    @Test public void twoArgumentsAreSwappedAndOneArgumentIsNot() {
        Program.Fn top = new Program.Fn("other", 1, 1, false);
        assertTrue(has(Templates.argsPatterns(file("a.py", "f(a, b)"), 1, "python", top), "args"));
        assertTrue(Templates.argsPatterns(file("a.py", "f(a)"), 1, "python", top).isEmpty());
        List<Templates.Cand> cs = Templates.argsPatterns(file("a.py", "# f(a, b)"), 1, "python", top);
        for (Templates.Cand c : cs) assertTrue(c.ins.get(0).startsWith("#"));
    }

    @Test public void aConversionIsRemovedAndABareNameIsNot() {
        assertTrue(has(Templates.unwrapPatterns(file("a.py", "y = int(x)"), 1, "python"), "type"));
        assertTrue(Templates.unwrapPatterns(file("a.py", "y = x"), 1, "python").isEmpty());
        List<Templates.Cand> cs = Templates.unwrapPatterns(file("a.py", "y = \"int(x)\""), 1, "python");
        for (Templates.Cand c : cs) assertTrue(c.ins.get(0).contains("\"int(x)\""));
    }

    @Test public void anIntegerTypeIsWidenedAndAFloatIsNot() {
        List<Templates.Cand> wide = Templates.widenPatterns(file("a.c", "int n;"), 1, "c");
        assertTrue(has(wide, "widen"));
        assertTrue(wide.get(0).ins.get(0).contains("long long"));
        assertTrue(Templates.widenPatterns(file("a.c", "double n;"), 1, "c").isEmpty());
    }

    @Test public void aMissingKeyGainsAGuardAndACommentDoesNot() {
        Templates.Ctx c = ctx("python", "KeyError: 'k'", file("a.py", "n = d[k] + 1"));
        rank(c, "a.py", 1);
        assertTrue(has(Templates.nullPatterns(c), "null-guard"));
        Templates.Ctx quiet = ctx("python", "all good", file("a.py", "n = d[k] + 1"));
        rank(quiet, "a.py", 1);
        assertTrue(Templates.nullPatterns(quiet).isEmpty());
        Templates.Ctx note = ctx("python", "KeyError: 'k'", file("a.py", "# n = d[k] + 1"));
        rank(note, "a.py", 1);
        for (Templates.Cand cand : Templates.nullPatterns(note)) assertTrue(cand.ins.get(0).startsWith("#"));
    }

    @Test public void anOpenFileIsClosedAndOneAlreadyClosedIsLeft() {
        Program.File open = file("a.py", "f = open('a', 'w')", "f.write('x')");
        assertTrue(has(Templates.closePatterns(ctx("python", "0 rows", open)), "close"));
        Program.File closed = file("a.py", "f = open('a', 'w')", "f.close()");
        assertTrue(Templates.closePatterns(ctx("python", "0 rows", closed)).isEmpty());
        Program.File note = file("a.py", "# f = open('a', 'w')");
        assertTrue(Templates.closePatterns(ctx("python", "0 rows", note)).isEmpty());
    }

    @Test public void aCallArgumentIsWrappedWhenTheTypesDisagree() {
        Templates.Ctx c = ctx("python", "TypeError: can only concatenate str", file("a.py", "print(n)"));
        rank(c, "a.py", 1);
        assertTrue(has(Templates.typePatterns(c), "type"));
        Templates.Ctx quiet = ctx("python", "all good", file("a.py", "print(n)"));
        rank(quiet, "a.py", 1);
        assertTrue(Templates.typePatterns(quiet).isEmpty());
        Templates.Ctx note = ctx("python", "TypeError: can only concatenate str", file("a.py", "# print(n)"));
        rank(note, "a.py", 1);
        for (Templates.Cand cand : Templates.typePatterns(note)) assertTrue(cand.ins.get(0).startsWith("#"));
    }

    @Test public void loadBecomesLoadsWhenTheErrorSaysTheTextHasNoRead() {
        Program.File code = file("a.py", "json.load(text)");
        List<Templates.Cand> twins = Templates.twinPatterns(ctx("python", "'str' object has no attribute 'read'", code));
        assertTrue(has(twins, "type"));
        assertEquals("json.loads(text)", twins.get(0).ins.get(0));
        assertFalse(has(Templates.twinPatterns(ctx("python", "all good", code)), "type"));
    }

    @Test public void aNameUsedOnceIsRenamedToTheNameUsedTwice() {
        Program.File code = file("a.py", "total = 1", "total = total + 1", "totl = 0");
        assertTrue(has(Templates.lonePatterns(ctx("python", "", code)), "undefined-name"));
        assertTrue(Templates.lonePatterns(ctx("python", "", file("a.py", "a = 1", "b = 2"))).isEmpty());
        Program.File note = file("a.py", "total = 1", "total = total + 1", "# totl");
        for (Templates.Cand c : Templates.lonePatterns(ctx("python", "", note)))
            assertFalse(c.ins.get(0).startsWith("#"));
    }

    @Test public void aProvenCardIsReplayedOnTheSameShape() {
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("lang", "python"); card.put("id", "c1"); card.put("wrong", "x = a + b"); card.put("fixed", "x = a - b");
        Templates.Ctx c = ctx("python", "", file("a.py", "x = a + b"));
        List<Templates.Cand> replayed = Templates.replayPatterns(c, Arrays.asList(card));
        assertTrue(has(replayed, "replay"));
        assertEquals("x = a - b", replayed.get(0).ins.get(0));
        assertTrue(Templates.replayPatterns(c, Arrays.asList()).isEmpty());
        assertTrue(Templates.replayPatterns(ctx("python", "", file("a.py", "y = 1")), Arrays.asList(card)).isEmpty());
        Templates.Ctx note = ctx("python", "", file("a.py", "# x = a + b"));
        assertTrue(Templates.replayPatterns(note, Arrays.asList(card)).isEmpty());
    }

    @Test public void aDonorNeedsASiblingWithTheSameStem() {
        Program.File alone = file("a.py", "def run_a():", "    return 1");
        Templates.Ctx c = ctx("python", "", alone);
        Program.Fn fn = Program.functions(alone, "python").get(0);
        assertTrue(Templates.donorPatterns(c, alone, fn).isEmpty());
        Program.File pair = file("a.py", "def run_left():", "    return ready", "def run_right():", "    return ready", "    save()");
        List<Program.Fn> fns = Program.functions(pair, "python");
        Templates.Ctx both = ctx("python", "", pair);
        boolean any = false;
        for (Program.Fn f : fns) if (has(Templates.donorPatterns(both, pair, f), "donor")) any = true;
        assertTrue(any);
        Program.File note = file("a.py", "# def run_left():", "    return ready", "def run_right():", "    return ready", "    save()");
        for (Program.Fn f : Program.functions(note, "python"))
            assertTrue(Templates.donorPatterns(ctx("python", "", note), note, f).isEmpty());
    }

    @Test public void aMissingCloserIsInsertedAndACommentIsNotABlock() {
        Program.File open = file("A.java", "void f() {", "    if (ready) {", "        return 1;");
        List<Templates.Cand> missing = Templates.closers(open, "java");
        assertTrue(has(missing, "syntax"));
        assertTrue(missing.get(0).ins.get(0).contains("}"));
        Program.File shut = file("A.java", "void f() {", "    return 1;", "}");
        assertTrue(Templates.closers(shut, "java").isEmpty());
        Program.File note = file("A.java", "// void f() {", "void g() { return 1; }");
        assertTrue(Templates.closers(note, "java").isEmpty());
    }

    @Test public void learnedPriorsCountAWinAndIgnoreALossOutsideZeroAndOne() {
        Priors p = new Priors();
        assertEquals(1, p.learnedWeight("python", "type", "operator"), 0);
        p.learn("python", "type", "operator", 1);
        assertTrue(p.learnedWeight("python", "type", "operator") > 1);
        double after = p.learnedWeight("python", "type", "operator");
        p.learn("python", "type", "operator", 2);
        assertEquals(after, p.learnedWeight("python", "type", "operator"), 0);
        p.learn("python", "type", "operator", 0);
        assertTrue(p.learnedWeight("python", "type", "operator") < after);
    }
}
