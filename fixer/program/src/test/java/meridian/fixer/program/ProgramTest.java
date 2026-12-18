package meridian.fixer.program;

import static org.junit.Assert.*;
import org.junit.Test;

public class ProgramTest {
    @Test public void recognizesSourceLanguagesByFileExtensionAcrossPathSeparators() {
        assertEquals("java", Program.languageOf("app/src/main/java/com/meridian/Core.java"));
        assertEquals("kotlin", Program.languageOf("app\\src\\main\\kotlin\\Core.kt"));
        assertEquals("kotlin", Program.languageOf("build.gradle.kts"));
        assertEquals("typescript", Program.languageOf("src/ui/page.tsx"));
        assertEquals("", Program.languageOf("README"));
        assertEquals("unknown", Program.languageOf("archive.unknown"));
        assertEquals("swift", Program.languageOf("Sources/App.swift"));
        assertTrue(Program.functions(new Program.File("Sources/App.swift", java.util.Arrays.asList("func run() {", "  missing()", "}")), "swift").isEmpty());
    }

    @Test public void fileTakesAnImmutableSnapshotOfItsLines() {
        java.util.List<String> source = new java.util.ArrayList<>();
        source.add("def before():");
        source.add("    return 1");
        Program.File file = new Program.File("sample.py", source);
        source.set(0, "def after():");
        source.add("def extra():");
        assertEquals("def before():", file.L.get(0));
        assertEquals(2, file.L.size());
        assertEquals("before", Program.functions(file, "python").get(0).name);
        try {
            file.L.add("def injected():");
            fail("file lines must be immutable");
        } catch (UnsupportedOperationException expected) { }
    }

    @Test public void bashDoubleQuotedCodeIsPreservedWithoutTreatingHashAsAComment() {
        String line = "echo \"hello # $name\"";
        String masked = Program.mask(line, "bash");
        assertEquals(line.length(), masked.length());
        assertTrue(masked.contains("# $name"));
    }

    @Test public void trailingEscapeDoesNotChangeTheMaskLength() {
        String line = "'value\\\\";
        String masked = Program.mask(line, "python");
        assertEquals(line.length(), masked.length());
    }

    @Test public void ordinaryQuotedStringsAndCommentsKeepTheirPositions() {
        String line = "value = 'text # literal' # trailing comment";
        String masked = Program.mask(line, "python");
        assertEquals(line.length(), masked.length());
        assertTrue(masked.startsWith("value = '"));
        assertFalse("string text is masked", masked.contains("literal"));
        assertFalse("a trailing comment is blanked", masked.contains("trailing"));
        assertEquals("no # is left: one is in the string, one starts the comment", -1, masked.indexOf('#'));
    }
}
