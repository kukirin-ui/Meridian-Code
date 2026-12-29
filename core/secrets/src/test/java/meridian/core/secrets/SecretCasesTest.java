package meridian.core.secrets;

import org.junit.Test;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;

import static org.junit.Assert.assertTrue;

/** the same list as core/secrets/test/hiddentest.js: 60 texts whose secret has to go, 60 that have to stay as they are */
public class SecretCasesTest {
    @SuppressWarnings("unchecked")
    @Test public void whatHasToGoGoesAndWhatMayStayStays() throws Exception {
        List<String> bad = new ArrayList<>();
        try (InputStream in = SecretCasesTest.class.getResourceAsStream("/secret-cases.json")) {
            for (Object o : (List<Object>) Json.parse(new String(in.readAllBytes(), StandardCharsets.UTF_8))) {
                Map<String, Object> c = (Map<String, Object>) o; String t = (String) c.get("text"), m = SecretScan.mask(t); List<String> s = SecretScan.scan(t);
                if (Boolean.TRUE.equals(c.get("catch"))) {
                    for (Object g : (List<Object>) c.get("gone")) if (m.contains((String) g)) bad.add(c.get("id") + " still there: " + g);
                    if (s.isEmpty()) bad.add(c.get("id") + " " + c.get("what") + ": scan says nothing");
                } else if (!m.equals(t) || !s.isEmpty()) bad.add(c.get("id") + " " + c.get("what") + " changed: " + m + " " + s);
            }
        }
        assertTrue(String.join("\n", bad), bad.isEmpty());
    }
}
