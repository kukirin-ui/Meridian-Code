package meridian.core.google;

import static org.junit.Assert.*;

import java.util.List;
import java.util.Map;

import org.junit.Test;

public class ManualsTest {
    private static String json(String... pages) {
        StringBuilder s = new StringBuilder("{\"results\":[");
        for (int i = 0; i < pages.length; i += 2) s.append(i > 0 ? "," : "").append("{\"parent\":\"documents/").append(pages[i]).append("\",\"content\":\"").append(pages[i + 1]).append("\"}");
        return s + "]}";
    }
    private static String text(String json, String q, int most) { return (String) Manuals.pick(json, q, most).get("text"); }

    @Test public void onlyThePageThatHoldsTheNameIsGiven() {
        String j = json("developer.android.com/a", "All about buttons and lists.", "developer.android.com/b", "A SecurityException is thrown when startForeground lacks its type.");
        Map<String, Object> r = Manuals.pick(j, "Java SecurityException startForeground", 2000);
        assertEquals("https://developer.android.com/b\nA SecurityException is thrown when startForeground lacks its type.", r.get("text"));
        assertEquals(1, ((List<?>) r.get("from")).size());
    }
    @Test public void nothingIsGivenWhenNothingIsAboutIt() {
        assertEquals("", text(json("developers.google.com/p", "Python has the standard while loop."), "Java ArrayIndexOutOfBoundsException", 2000));
        assertEquals("", text("not json", "NullPointerException", 2000)); assertEquals("", text("{}", "x", 2000)); assertEquals("", text(null, null, 2000));
    }
    @Test public void aLongPageIsCutAroundThePlaceAndTheWholeStaysInsideItsRoom() {
        StringBuilder w = new StringBuilder(); for (int i = 0; i < 400; i++) w.append("word").append(i).append(' ');
        String page = w + "here IllegalStateException is explained " + w, t = text(json("a.dev/x", page, "a.dev/y", page), "Kotlin IllegalStateException", 1000);
        assertTrue(t.contains("IllegalStateException is explained")); assertTrue(t.length() <= 1000); assertFalse(t.contains("a.dev/y"));
        assertTrue(text(json("a.dev/x", page, "a.dev/y", page), "Kotlin IllegalStateException", 3000).contains("a.dev/y"));
    }
}
