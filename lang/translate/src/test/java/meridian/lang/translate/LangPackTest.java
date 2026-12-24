package meridian.lang.translate;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.zip.GZIPOutputStream;

import org.junit.Test;

/** Core · Translator's Croatian pack: Mozilla's models pinned by checksum, unpacked whole, set up as Firefox sets them up. */
public class LangPackTest {

    @Test public void everyFileIsPinnedForBothDirections() {
        assertEquals(6, LangPack.FILES.length);
        for (String[] f : LangPack.FILES) {
            assertTrue(f[2], f[2].matches("[0-9a-f]{64}"));
            assertTrue(f[1], f[1].contains("." + f[0] + "."));
        }
        assertEquals(40, LangPack.COMMIT.length());
        long mb = LangPack.totalBytes() / 1048576;
        assertTrue("about 30 MB: " + mb, mb >= 25 && mb <= 35);
        assertEquals("hren", LangPack.pair("hr", "en"));
        assertEquals("enhr", LangPack.pair("en", "hr"));
    }

    @Test public void theConfigPointsAtThePairsOwnFilesWithFirefoxsSettings() {
        String c = LangPack.config(new File("/data/x/lang/hren"), "hren");
        assertTrue(c.contains("  - /data/x/lang/hren/model.hren.intgemm.alphas.bin\n"));
        assertTrue(c.contains("vocabs:\n  - /data/x/lang/hren/vocab.hren.spm\n  - /data/x/lang/hren/vocab.hren.spm\n"));
        assertTrue(c.contains("shortlist:\n  - /data/x/lang/hren/lex.50.50.hren.s2t.bin\n  - false\n"));
        assertTrue(c.contains("gemm-precision: int8shiftAlphaAll\n") && c.contains("beam-size: 1\n"));
    }

    @Test public void aPackFileIsUnpackedWholeAndItsChecksumIsHex() throws Exception {
        File d = Files.createTempDirectory("langpack").toFile();
        File gz = new File(d, "x.gz"), out = new File(d, "x");
        byte[] body = "Hrvatski ⟦0⟧ model".getBytes(StandardCharsets.UTF_8);
        try (GZIPOutputStream o = new GZIPOutputStream(new FileOutputStream(gz))) { o.write(body); }
        LangPack.unpack(gz, out);
        assertEquals(new String(body, StandardCharsets.UTF_8), new String(Files.readAllBytes(out.toPath()), StandardCharsets.UTF_8));
        assertEquals("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", LangPack.hex(MessageDigest.getInstance("SHA-256").digest(new byte[0])));
        LangPack.rm(d);
    }

    /** 3.0.32 a download that fails says why in words: a host that cannot be found is the phone's DNS, not a missing www */
    @Test public void aFailedSourceIsExplained() {
        String dns = LangPack.explain("https://media.githubusercontent.com/media/x", new java.net.UnknownHostException("media.githubusercontent.com"));
        assertTrue(dns, dns.startsWith("media.githubusercontent.com could not be found") && dns.contains("Private DNS") && dns.contains("no www"));
        assertTrue(LangPack.explain("https://github.com/a", new java.net.SocketTimeoutException()).contains("did not answer"));
        for (String[] f : LangPack.FILES) assertTrue(LangPack.stored(f[0], f[1]).matches("https://storage\\.googleapis\\.com/moz-fx-translations-data[^ ]*/models/(hr-en|en-hr)/[^/]+/exported/" + java.util.regex.Pattern.quote(f[1]) + "\\.gz"));
    }
}
