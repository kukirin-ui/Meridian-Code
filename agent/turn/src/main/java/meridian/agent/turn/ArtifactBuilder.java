package meridian.agent.turn;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * create_artifact's files, written in Java from the old shell's smali (agent/ArtifactBuilder): a Word file (one
 * paragraph, a line break for each new line), a spreadsheet (one row a line, cells by tab or comma, at most 500 rows
 * and 32 columns, "### " lines left out; "csv" makes one too) or a PDF (drawn by the phone: Pdf). The parts are stored,
 * not compressed, as before.
 */
public final class ArtifactBuilder {
    private ArtifactBuilder() { }

    /** the phone's PDF writer (Android's PdfDocument) */
    public interface Pdf { File write(File dir, String name, String text) throws Exception; }

    /** write: in dir (made if missing), named after the title (or "artifact") and the time */
    public static File write(File dir, String kind, String title, String content, Pdf pdf) throws Exception {
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IllegalStateException("artifacts dir");
        String name = (AgentTools.blank(title) ? "artifact" : title).replaceAll("[^A-Za-z0-9._-]+", "_");
        kind = kind == null ? "pdf" : kind.toLowerCase(Locale.US);
        if ("docx".equals(kind)) return writeDocx(dir, name, content);
        if ("xlsx".equals(kind) || "csv".equals(kind)) return writeXlsx(dir, name, content);
        return pdf.write(dir, name, content);
    }

    static File writeDocx(File dir, String name, String text) throws Exception {
        File f = new File(dir, name + "-" + System.currentTimeMillis() + ".docx");
        String body = escapeXml(text == null ? "" : text).replace("\n", "</w:t><w:br/><w:t>");
        String doc = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>" + body + "</w:t></w:r></w:p></w:body></w:document>";
        try (ZipOutputStream z = new ZipOutputStream(new FileOutputStream(f))) {
            put(z, "[Content_Types].xml", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>".getBytes(StandardCharsets.UTF_8));
            put(z, "_rels/.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>".getBytes(StandardCharsets.UTF_8));
            put(z, "word/document.xml", doc.getBytes(StandardCharsets.UTF_8));
        }
        return f;
    }

    static File writeXlsx(File dir, String name, String text) throws Exception {
        File f = new File(dir, name + "-" + System.currentTimeMillis() + ".xlsx");
        StringBuilder b = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>");
        int row = 1;
        for (String line : (text == null ? "" : text).split("\n")) {
            if (line.startsWith("### ")) continue;
            String[] cells = line.split(line.contains("\t") ? "\t" : ",", -1);
            b.append("<row r=\"").append(row).append("\">");
            for (int c = 0; c < cells.length && c < 32; c++)
                b.append("<c r=\"").append(col(c) + row).append("\" t=\"inlineStr\"><is><t>").append(escapeXml(cells[c].trim())).append("</t></is></c>");
            b.append("</row>");
            if (++row > 500) break;
        }
        b.append("</sheetData></worksheet>");
        try (ZipOutputStream z = new ZipOutputStream(new FileOutputStream(f))) {
            put(z, "[Content_Types].xml", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/></Types>".getBytes(StandardCharsets.UTF_8));
            put(z, "_rels/.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>".getBytes(StandardCharsets.UTF_8));
            put(z, "xl/workbook.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets><sheet name=\"Sheet1\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>".getBytes(StandardCharsets.UTF_8));
            put(z, "xl/_rels/workbook.xml.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/></Relationships>".getBytes(StandardCharsets.UTF_8));
            put(z, "xl/worksheets/sheet1.xml", b.toString().getBytes(StandardCharsets.UTF_8));
        }
        return f;
    }

    /** 0 -> A, 25 -> Z, 26 -> AA */
    static String col(int i) {
        StringBuilder b = new StringBuilder();
        do { b.insert(0, (char) ('A' + i % 26)); i = i / 26 - 1; } while (i >= 0);
        return b.toString();
    }

    static String escapeXml(String s) { return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;"); }

    private static void put(ZipOutputStream z, String name, byte[] b) throws Exception {
        ZipEntry e = new ZipEntry(name);
        e.setMethod(ZipEntry.STORED); e.setSize(b.length); e.setCompressedSize(b.length);
        CRC32 c = new CRC32(); c.update(b); e.setCrc(c.getValue());
        z.putNextEntry(e); z.write(b); z.closeEntry();
    }
}
