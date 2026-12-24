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
}
