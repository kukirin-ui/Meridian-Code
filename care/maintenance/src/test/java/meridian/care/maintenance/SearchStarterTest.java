package meridian.care.maintenance;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

import meridian.kernel.json.Json;

import org.junit.Test;

/** The page fetches care/maintenance's search-up.sh. It must not keep another copy of the script. */
public final class SearchStarterTest {
    private static File root() {
        File d = new File("").getAbsoluteFile();
        for (int i = 0; i < 6 && d != null; i++) {
            if (new File(d, "settings.gradle").isFile()) return d;
            d = d.getParentFile();
        }
        throw new AssertionError("repo root not found from " + new File("").getAbsolutePath());
    }

    @Test public void theFetchedFileIsTheMaintenanceScript() throws Exception {
        File root = root();
        String js = Files.readString(root.toPath().resolve("engine/search-index/web/search-model.js"));
        assertFalse(js.contains("var STARTER ="));
        assertFalse(js.contains("b64(STARTER)"));
        assertFalse(js.contains("return STARTER"));
        assertTrue(js.contains("search-up.sh"));
        String assets = Files.readString(root.toPath().resolve("front/chat/web/assets.json"));
        Object parsed = Json.parse(assets);
        @SuppressWarnings("unchecked")
        java.util.Map<String, Object> www = (java.util.Map<String, Object>) ((java.util.Map<String, Object>) parsed).get("www");
        assertEquals("care/maintenance/src/main/resources/termux/search-up.sh", www.get("search-up.sh"));
        byte[] script = Files.readAllBytes(root.toPath().resolve("care/maintenance/src/main/resources/termux/search-up.sh"));
        assertTrue(new String(script, StandardCharsets.UTF_8).startsWith("#!"));
        try (java.io.InputStream in = SearchStarterTest.class.getClassLoader().getResourceAsStream("termux/search-up.sh")) {
            assertTrue(in != null);
            assertEquals(new String(script, StandardCharsets.UTF_8), new String(in.readAllBytes(), StandardCharsets.UTF_8));
        }
    }
}
