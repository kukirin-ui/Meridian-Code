package meridian.agent.turn;

import static org.junit.Assert.*;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import org.junit.Test;

public final class ArtifactBuilderTest {
    static String part(File f, String name) throws Exception {
        try (ZipFile z = new ZipFile(f)) { ZipEntry e = z.getEntry(name); assertEquals(ZipEntry.STORED, e.getMethod()); return new String(z.getInputStream(e).readAllBytes(), StandardCharsets.UTF_8); }
    }

    @Test public void filesAsTheOldShell() throws Exception {
        File dir = new File(Files.createTempDirectory("art").toFile(), "artifacts");
        File d = ArtifactBuilder.write(dir, "DOCX", "My report/2", "a < b\nline 2", null);
        assertTrue(d.getName().matches("My_report_2-\\d+\\.docx"));
        assertTrue(part(d, "word/document.xml").contains("<w:t>a &lt; b</w:t><w:br/><w:t>line 2</w:t>"));
        assertTrue(part(d, "[Content_Types].xml").contains("/word/document.xml"));
        File x = ArtifactBuilder.write(dir, "csv", " ", "### heading\nName,Age\nAna\t30\n", null);
        assertTrue(x.getName().startsWith("artifact-") && x.getName().endsWith(".xlsx"));
        String sheet = part(x, "xl/worksheets/sheet1.xml");
        assertTrue(sheet, sheet.contains("<row r=\"1\"><c r=\"A1\" t=\"inlineStr\"><is><t>Name</t></is></c><c r=\"B1\" t=\"inlineStr\"><is><t>Age</t></is></c></row>"));
        assertTrue(sheet.contains("<c r=\"B2\" t=\"inlineStr\"><is><t>30</t></is></c>")); assertFalse(sheet.contains("heading"));
        assertTrue(part(x, "_rels/.rels").contains("xl/workbook.xml"));
        File[] got = new File[1];
        File p = ArtifactBuilder.write(dir, null, "T", "text", (dd, n, t) -> { got[0] = new File(dd, n + ".pdf"); Files.writeString(got[0].toPath(), t); return got[0]; });
        assertEquals("T.pdf", p.getName());
        assertEquals("A", ArtifactBuilder.col(0)); assertEquals("Z", ArtifactBuilder.col(25)); assertEquals("AA", ArtifactBuilder.col(26)); assertEquals("AF", ArtifactBuilder.col(31));
    }
}
