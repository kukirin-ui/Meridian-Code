package meridian.core.google;

import static org.junit.Assert.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.Test;

/** the owner's rules for Google, and what the list keeps */
public final class GoogleRulesTest {
    private static String may(Map<String, String> r, boolean online, String s, String k) { return String.valueOf(GoogleRules.may(r, online, s, k).get("answer")); }

    @Test public void offlineComesBeforeEveryRule() {
        Map<String, String> r = new LinkedHashMap<>(); for (String[] s : GoogleRules.SERVICES) assertNull(GoogleRules.set(r, GoogleRules.key(s[0]), "read"));
        for (String[] s : GoogleRules.SERVICES) for (String k : new String[] { "read", "change", "delete" }) assertEquals("no", may(r, false, s[0], k));
    }
    @Test public void whatWasNeverSetIsAskedAndOffIsOff() {
        Map<String, String> r = new LinkedHashMap<>();
        assertEquals("ask", may(r, true, "drive", "read"));
        assertNull(GoogleRules.set(r, "drive", "off")); assertEquals("no", may(r, true, "drive", "read")); assertEquals("ask", may(r, true, "gmail", "read"));
        assertEquals("no", may(r, true, "youtube", "read"));
        assertEquals("a manual holds nothing of the owner", "yes", may(r, true, "devknow", "read")); assertEquals("ask", may(r, true, "devknow", "change"));
    }
    @Test public void aChangeIsAskedEveryTimeAlsoWhenReadingIsFree() {
        Map<String, String> r = new LinkedHashMap<>(); GoogleRules.set(r, "gmail", "read");
        assertEquals("yes", may(r, true, "gmail", "read"));
        for (String k : new String[] { "change", "delete", "", null, "READ", "anything" }) assertEquals(String.valueOf(k), "ask", may(r, true, "gmail", k));
    }
    @Test public void allOfGoogleCloudStandsUnderOneRule() {
        Map<String, String> r = new LinkedHashMap<>();
        assertNotNull("not one by one", GoogleRules.set(r, "compute", "read")); assertNull(GoogleRules.set(r, "cloud", "off"));
        assertEquals("no", may(r, true, "compute", "read")); assertEquals("no", may(r, true, "iam", "read")); assertEquals("ask", may(r, true, "drive", "read"));
        assertEquals("{cloud=off}", GoogleRules.read("{\"cloud\":\"off\",\"compute\":\"read\"}").toString());
    }
    @Test public void whatMeridianKnowsHasARuleOfItsOwn() {
        Map<String, String> r = new LinkedHashMap<>(); assertEquals("ask", may(r, true, "meridian", "read"));
        assertNull(GoogleRules.set(r, "meridian", "off")); assertEquals("no", may(r, true, "meridian", "read")); assertEquals("ask", may(r, true, "drive", "read"));
        assertEquals("off", GoogleRules.state(r, true, null, 0).get("meridian")); assertEquals("no", may(new LinkedHashMap<>(), false, "meridian", "read"));
    }
    @Test public void onlyRulesOfOursAreKept() {
        Map<String, String> r = GoogleRules.read("{\"drive\":\"read\",\"gmail\":\"always\",\"bank\":\"read\",\"colab\":3}");
        assertEquals("{drive=read}", r.toString());
        assertTrue(GoogleRules.read("{broken").isEmpty()); assertTrue(GoogleRules.read(null).isEmpty());
        assertNotNull(GoogleRules.set(r, "drive", "always")); assertNotNull(GoogleRules.set(r, "bank", "ask")); assertEquals("read", r.get("drive"));
    }
    @SuppressWarnings("unchecked")
    @Test public void theListHoldsNamesAndSizesNeverTheText() {
        String l = GoogleRules.note(null, 5, "gmail", "send_message\n{\"to\":\"secret@x.hr\"}", "change", 812, 40, "sent");
        Map<String, Object> m = (Map<String, Object>) GoogleRules.lines(l).get(0);
        assertEquals("gmail", m.get("service")); assertEquals(812.0, m.get("out")); assertEquals("sent", m.get("end"));
        assertFalse(l, l.contains("@") || l.contains("{\"to") || l.contains("\n"));
        for (int i = 0; i < 400; i++) l = GoogleRules.note(l, i, "drive", "search_files", "read", 1, 1, "sent");
        assertEquals(300, GoogleRules.lines(l).size());
        assertEquals("delete", ((Map<String, Object>) GoogleRules.lines(GoogleRules.note("[", 1, "x", null, "?", -4, -4, "")).get(0)).get("kind"));
    }
    @SuppressWarnings("unchecked")
    @Test public void everyAddressIsGooglesAndHttps() {
        java.util.Set<String> ids = new java.util.HashSet<>(), at = new java.util.HashSet<>();
        for (String[] s : GoogleRules.SERVICES) {
            assertTrue(s[2], s[2].matches("https://[a-z]+\\.googleapis\\.com/((storage/)?mcp(/[a-z0-9-]+)?|v1beta/interactions)")); assertEquals(6, s.length);
            assertTrue(s[0], s[0].matches("[a-z]{3,30}") && ids.add(s[0]) && at.add(s[2])); assertTrue(s[4], s[4].matches("gemini|yours|make|cloud")); assertTrue(s[3], s[3].endsWith("."));
        }
        Map<String, Object> st = GoogleRules.state(new LinkedHashMap<>(), true, "[1,2,3]", 2);
        assertEquals(88, ((List<Object>) st.get("services")).size()); assertEquals(2, ((List<Object>) st.get("seen")).size());
    }
}
