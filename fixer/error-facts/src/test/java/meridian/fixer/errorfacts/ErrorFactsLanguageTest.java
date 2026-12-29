package meridian.fixer.errorfacts;

import static org.junit.Assert.*;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;
import meridian.fixer.program.Program;

public class ErrorFactsLanguageTest {
    @Test public void JavaAndKotlinCompilerOutputSharesTheSameErrorFactsPipeline() {
        List<Program.File> files = Arrays.asList(
            new Program.File("src/Main.java", Arrays.asList("class Main {", "  void run() {", "    missing();", "  }", "}")),
            new Program.File("src/Worker.kt", Arrays.asList("class Worker {", "  fun run() {", "    missing()", "  }", "}"))
        );

        List<ErrorFacts.Loc> javaLocs = ErrorFacts.locations(
            "src/Main.java:3: error: cannot find symbol\n  symbol: variable missing", files);
        List<ErrorFacts.Loc> kotlinLocs = ErrorFacts.locations(
            "src/Worker.kt:3:5: error: Unresolved reference: missing", files);

        assertEquals(1, javaLocs.size());
        assertEquals("src/Main.java", javaLocs.get(0).file);
        assertEquals(3, javaLocs.get(0).line);
        assertEquals(1, kotlinLocs.size());
        assertEquals("src/Worker.kt", kotlinLocs.get(0).file);
        assertEquals(3, kotlinLocs.get(0).line);
        assertTrue(ErrorFacts.namesIn("  symbol: variable missing").contains("missing"));
        assertTrue(ErrorFacts.namesIn("Unresolved reference: missing").contains("missing"));
        assertEquals("org.example", ErrorFacts.missingModule("error: package org.example does not exist"));
        assertEquals(2, ErrorFacts.locations("Sources/App.swift:2: error: cannot find symbol", Arrays.asList(new Program.File("Sources/App.swift", Arrays.asList("func run() {", " missing()", "}")))).get(0).line);
    }

    @Test public void JavaAndKotlinSyntaxDiagnosticsAreRecognised() {
        assertTrue(ErrorFacts.isSyntax("Main.java:8: error: reached end of file while parsing"));
        assertTrue(ErrorFacts.isSyntax("Worker.kt:8: error: Expecting a top level declaration"));
    }

    /** what the page's engine read and this one did not (Grok's part A), and a number that is no Double */
    @Test public void aShellGccAndKotlinNameTheUnknown() {
        org.junit.Assert.assertEquals(java.util.Arrays.asList("totl"), ErrorFacts.namesIn("main.sh: line 3: totl: unbound variable"));
        org.junit.Assert.assertEquals(java.util.Arrays.asList("coutn"), ErrorFacts.namesIn("main.c:3:5: error: \u2018coutn\u2019 undeclared (first use in this function)"));
        org.junit.Assert.assertEquals(java.util.Arrays.asList("lenght"), ErrorFacts.namesIn("Main.kt:3:5: error: unresolved reference: lenght"));
        org.junit.Assert.assertEquals("", ErrorFacts.text(java.util.Collections.singletonMap("text", (Object) Integer.valueOf(0))));
    }

    /** real texts of gcc in a UTF-8 terminal, rustc, javac and go (28 December: 11 of 70 were read wrong, 5 of 10 of gcc's) */
    @Test public void compilersAsTheyReallyPrint() {
        String gcc = "impl.c: In function \u2018main\u2019:\nimpl.c:2:10: error: implicit declaration of function \u2018mystery_fn\u2019 [-Wimplicit-function-declaration]";
        assertEquals(Arrays.asList("mystery_fn"), ErrorFacts.namesIn(gcc));
        assertTrue(ErrorFacts.isSyntax("semi.c:4:3: error: expected \u2018,\u2019 or \u2018;\u2019 before \u2018printf\u2019"));
        assertTrue(ErrorFacts.isSyntax("Semi.java:3: error: ';' expected"));
        assertEquals("type", ErrorFacts.errClass(java.util.Map.of("text", "type.c:2:12: error: initialization of \u2018int *\u2019 from \u2018int\u2019 makes pointer from integer without a cast [-Wint-conversion]")));
        assertEquals("import", ErrorFacts.errClass(java.util.Map.of("text", "pkg.go:2:8: package no/such/pkg is not in std (/usr/local/go/src/no/such/pkg)")));
    }

    @Test public void whatStoppedTheCompilerComesBeforeItsWarnings() {
        List<Program.File> rs = Arrays.asList(new Program.File("mut.rs", Arrays.asList("fn main() {", "    let x = 1;", "    x = 2;", "}")));
        List<ErrorFacts.Loc> l = ErrorFacts.locations("warning: value assigned to `x` is never read\n --> mut.rs:2:9\n\nerror[E0384]: cannot assign twice to immutable variable `x`\n --> mut.rs:3:5", rs);
        assertEquals(3, l.get(0).line); assertEquals("the warning is kept, second", 2, l.get(1).line);
        List<Program.File> c = Arrays.asList(new Program.File("str.c", Arrays.asList("#include <stdio.h>", "int main(void) {", "  puts(\"hello);", "  return 0;", "}")));
        assertEquals(3, ErrorFacts.locations("str.c:3:8: warning: missing terminating \" character\nstr.c:3:8: error: missing terminating \" character\nstr.c:4:3: error: expected expression", c).get(0).line);
        assertEquals("only warnings: their order stays", 2, ErrorFacts.locations("mut.rs:2:9: warning: a\nmut.rs:3:5: warning: b", rs).get(0).line);
    }
}
