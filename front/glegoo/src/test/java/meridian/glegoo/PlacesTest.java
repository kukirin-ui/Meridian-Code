package meridian.glegoo;

import static org.junit.Assert.*;

import java.util.HashSet;
import java.util.Set;

import org.junit.Test;

public class PlacesTest {
    @Test public void everyPlaceIsGooglesAndStandsOnce() {
        Set<String> ids = new HashSet<>();
        for (String[] p : Places.ALL) {
            assertTrue(p[1], ids.add(p[1])); assertTrue(p[0], p[0].matches("every|ai|build")); assertEquals(5, p.length);
            assertTrue(p[4], p[4].matches("https://([a-z0-9-]+\\.)*(google\\.com|google|withgoogle\\.com|youtube\\.com|blogger\\.com|kaggle\\.com|appsheet\\.com|android\\.com|web\\.dev)/.*"));
        }
        assertTrue(ids.size() > 70); assertNotNull(Places.url("workstations")); assertNull(Places.url("https://evil.example/")); assertEquals(Places.ALL.length, Places.list().size());
    }
}
