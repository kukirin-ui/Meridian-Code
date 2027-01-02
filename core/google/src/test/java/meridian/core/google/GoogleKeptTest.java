package meridian.core.google;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.junit.Test;

import meridian.kernel.json.Json;

public class GoogleKeptTest {
    @Test public void theNewestStandsFirstAndTheSameWordsOnce() {
        List<Map<String, Object>> l = GoogleKept.add(new ArrayList<>(), 1, " A  question ", "one", "ask", false); l = GoogleKept.add(l, 2, "", "two words", "colab", true); l = GoogleKept.add(l, 3, "again", "one", "ask", false);
        assertEquals(2, l.size()); assertEquals("google-3", l.get(0).get("id")); assertEquals("two words", l.get(1).get("title")); assertEquals(true, l.get(1).get("private"));
        assertEquals(l.size(), GoogleKept.read(Json.json(new ArrayList<Object>(l))).size()); assertNull(GoogleKept.add(l, 4, "x", "  ", "ask", false));
        assertFalse(((Map<?, ?>) GoogleKept.rows(l).get(0)).containsKey("text")); assertEquals(Collections.singletonList("google-2"), GoogleKept.gone(l, GoogleKept.drop(l, "google-2"))); assertEquals(0, GoogleKept.read("broken").size());
    }
    @Test public void itDoesNotGrowForEver() {
        List<Map<String, Object>> l = new ArrayList<>(); for (int i = 0; i < 350; i++) l = GoogleKept.add(l, i, "t", "text " + i, "ask", false); assertEquals(300, l.size()); assertEquals("google-349", l.get(0).get("id"));
        char[] big = new char[70_000]; l = new ArrayList<>(); for (int i = 0; i < 100; i++) { java.util.Arrays.fill(big, (char) ('a' + i % 26)); big[i] = '!'; l = GoogleKept.add(l, i, "t", new String(big), "ask", false); }
        long sum = 0; for (Map<String, Object> x : l) sum += ((String) x.get("text")).length(); assertTrue(sum <= 4_000_000 && l.size() > 50);
    }
}
