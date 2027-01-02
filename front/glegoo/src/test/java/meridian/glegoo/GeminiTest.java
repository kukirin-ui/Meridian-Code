package meridian.glegoo;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.Test;

import meridian.kernel.json.Json;

/** Gemini's words, in the forms of Google's own handbook of 2 January 2027 */
@SuppressWarnings("unchecked")
public final class GeminiTest {
    private static Map<String, Object> map(String s) { return (Map<String, Object>) Json.parse(s); }
    private static List<Object> list(Object o) { return (List<Object>) o; }
    private static final Set<String> ALL = new HashSet<>(Arrays.asList("search", "maps", "pages", "code"));
    private static final List<String[]> MINE = Arrays.asList(new String[] { "drive", "Drive", "Find files." }, new String[] { "gmail", "Gmail", "Mail." });
    private static List<String> types(String q) { List<String> l = new ArrayList<>(); Object t = map(q).get("tools"); if (t != null) for (Object o : list(t)) { Map<String, Object> m = (Map<String, Object>) o; l.add("function".equals(m.get("type")) ? String.valueOf(m.get("name")) : String.valueOf(m.get("type"))); } return l; }

    @Test public void aTalkIsSentWholeAndGoogleKeepsNone() {
        Talk t = new Talk(); List<Object> c = new ArrayList<>(); c.add(Gemini.text("hi")); t.said(c, "gemini-helium", ALL, false);
        Map<String, Object> q = map(t.question(null));
        assertEquals(false, q.get("store")); assertEquals("gemini-helium", q.get("model")); assertEquals("user_input", ((Map<String, Object>) list(q.get("input")).get(0)).get("type"));
        assertEquals(Arrays.asList("google_search", "google_maps", "code_execution", "url_context"), types(t.question(null)));
    }
    @Test public void whatGeminiSaidGoesBackExactlyAndEveryCallGetsAnAnswer() {
        Talk t = new Talk(); List<Object> c = new ArrayList<>(); c.add(Gemini.text("find it")); t.said(c, "gemini-helium", new HashSet<>(), true);
        Map<String, Object> a = Gemini.read(200, "{\"status\":\"requires_action\",\"steps\":[{\"type\":\"thought\",\"signature\":\"SIG==\"},{\"type\":\"function_call\",\"id\":\"c1\",\"name\":\"open_service\",\"arguments\":{\"service\":\"drive\"}},{\"type\":\"function_call\",\"id\":\"c2\",\"name\":\"open_service\",\"arguments\":{\"service\":\"gmail\"}}]}");
        assertEquals(2, list(a.get("calls")).size()); assertNull(a.get("why")); t.came(list(a.get("steps")), list(a.get("calls")));
        t.answered("c1", "Open now: drive", false); t.answered("c1", "twice", false); t.answered("c9", "never asked", false);
        t.said(new ArrayList<>(c), "gemini-helium", new HashSet<>(), true);   // the owner writes on while c2 waits
        List<Object> in = list(map(t.question(MINE)).get("input")); List<String> k = new ArrayList<>(); for (Object o : in) k.add(String.valueOf(((Map<String, Object>) o).get("type")));
        assertEquals(Arrays.asList("user_input", "thought", "function_call", "function_call", "function_result", "function_result", "user_input"), k);
        assertEquals("SIG==", ((Map<String, Object>) in.get(1)).get("signature")); assertEquals("c2", ((Map<String, Object>) in.get(5)).get("call_id")); assertEquals(true, ((Map<String, Object>) in.get(5)).get("is_error"));
    }
    @Test public void withTheOwnersMailOpenNoPageIsOpenedByAnAddress() {
        Talk t = new Talk(); List<Object> c = new ArrayList<>(); c.add(Gemini.text("x")); t.said(c, "gemini-helium", ALL, true);
        assertTrue(types(t.question(MINE)).contains("url_context")); assertTrue(types(t.question(MINE)).contains("open_service"));
        t.open("gmail", list(Mcp.tools(200, "{\"result\":{\"tools\":[{\"name\":\"search_threads\",\"description\":\"Finds mail.\",\"inputSchema\":{\"type\":\"object\",\"properties\":{\"query\":{\"type\":\"string\"}}}}]}}").get("tools")));
        List<String> now = types(t.question(MINE)); assertFalse(now.toString(), now.contains("url_context")); assertTrue(now.contains("gmail__search_threads"));
        assertArrayEquals(new String[] { "gmail", "search_threads" }, t.tool("gmail__search_threads")); assertNull(t.tool("drive__trash_file"));
    }
    @Test public void threeServicesAtMostAreOpen() {
        Talk t = new Talk(); List<Object> one = list(Mcp.tools(200, "{\"result\":{\"tools\":[{\"name\":\"get\",\"inputSchema\":{\"type\":\"object\"}}]}}").get("tools"));
        for (String s : new String[] { "drive", "gmail", "docs" }) t.open(s, one);
        assertTrue(t.open("tasks", one).contains("Closed again to make room: drive")); assertNull(t.tool("drive__get")); assertNotNull(t.tool("tasks__get"));
    }
    @Test public void anAnswerIsShownInItsOrderWithItsSources() {
        Map<String, Object> a = Gemini.read(200, "{\"id\":\"v1_x\",\"status\":\"completed\",\"steps\":[{\"type\":\"google_search_call\",\"id\":\"s\",\"arguments\":{\"queries\":[\"who won euro 2024\"]}},{\"type\":\"google_search_result\",\"call_id\":\"s\",\"result\":[{\"search_suggestions\":\"<div>x</div>\"}]},"
            + "{\"type\":\"model_output\",\"content\":[{\"type\":\"text\",\"text\":\"Spain won.\",\"annotations\":[{\"type\":\"url_citation\",\"url\":\"https://www.uefa.com/a\",\"title\":\"uefa.com\"},{\"type\":\"url_citation\",\"url\":\"javascript:alert(1)\",\"title\":\"x\"},{\"type\":\"url_citation\",\"url\":\"https://www.uefa.com/a\"}]},{\"type\":\"image\",\"mime_type\":\"image/png\",\"data\":\"AAAA\"}]}]}");
        List<String> k = new ArrayList<>(); for (Object o : list(a.get("show"))) k.add(String.valueOf(((Map<String, Object>) o).get("kind")));
        assertEquals(Arrays.asList("looked", "suggest", "text", "made"), k); assertEquals(1, list(((Map<String, Object>) list(a.get("show")).get(2)).get("from")).size());
    }
    @Test public void faultsAreSaidInWords() {
        assertEquals(true, Gemini.read(401, "{\"error\":{\"message\":\"API key not valid. Please pass a valid API key.\"}}").get("key"));
        assertTrue(String.valueOf(Gemini.read(429, "{\"error\":{\"message\":\"You exceeded your current quota, please check your plan and billing details. limit: 0\"}}").get("why")).startsWith("This is not free at Google"));
        assertTrue(String.valueOf(Gemini.read(503, "<html>").get("why")).contains("fault of its own")); assertTrue(String.valueOf(Gemini.read(0, "").get("why")).contains("could not be reached"));
        assertTrue(String.valueOf(Gemini.read(200, "{\"status\":\"failed\",\"error\":{\"message\":\"too long\"}}").get("why")).contains("too long"));
    }
    @Test public void theNewestFittingModelIsTakenFromGooglesOwnList() {
        StringBuilder b = new StringBuilder("{\"models\":["); for (String n : new String[] { "gemini-helium", "gemini-4-hydrogen", "gemini-3.8-flash-tts", "gemini-live-1", "gemini-nano-banana-2.1", "lyria-4", "gemini-omni-1.2-flash", "gemini-embedding-2", "gemini-robotics-er-2-preview", "gemini-transcribe-1", "gemma-4-31b-it" }) b.append(b.length() > 12 ? "," : "").append("{\"name\":\"models/").append(n).append("\"}");
        Map<String, Object> m = Gemini.models(200, b + "]}"), f = (Map<String, Object>) m.get("first"), k = (Map<String, Object>) m.get("kinds");
        assertEquals("{ask=gemini-helium, picture=gemini-nano-banana-2.1, speech=gemini-3.8-flash-tts, music=lyria-4, film=gemini-omni-1.2-flash, research=deep-research-preview-04-2026}", f.toString()); assertEquals(2, list(k.get("ask")).size());
        assertEquals("a name nobody knew yet", "gemini-9-xenon", ((Map<String, Object>) Gemini.models(200, "{\"models\":[{\"name\":\"models/gemini-9-xenon\"}]}").get("first")).get("ask"));
    }
    @Test public void whatIsMadeIsAskedForInGooglesForm() {
        Map<String, Object> how = map("{\"voice\":\"Puck\",\"style\":\"calm\",\"shape\":\"9:16\"}");
        String s = Gemini.make("speech", "gemini-3.8-flash-tts", "Dobar dan", null, how);
        assertTrue(s, s.contains("\"speech_config\":[{\"voice\":\"Puck\"}]") && s.contains("\"response_format\":{\"type\":\"audio\"}") && s.contains("\"speech_metadata\""));
        assertTrue(Gemini.make("film", "gemini-omni-1.2-flash", "x", null, how).contains("\"delivery\":\"uri\",\"aspect_ratio\":\"9:16\"")); assertFalse(Gemini.make("music", "lyria-4", "x", null, how).contains("response_format"));
        assertEquals("https://generativelanguage.googleapis.com/v1beta/files/abc-1", Gemini.fileOf("https://generativelanguage.googleapis.com/v1beta/files/abc-1:download")); assertNull(Gemini.fileOf("https://evil.example/x"));
        assertEquals(true, map(Gemini.research("q")).get("background"));
    }
    @Test public void aFormWithReferencesAndCyclesBecomesPlain() {
        Map<String, Object> d = map("{\"Node\":{\"type\":\"object\",\"properties\":{\"next\":{\"$ref\":\"#/$defs/Node\"},\"kind\":{\"type\":\"string\",\"enum\":[\"KIND_UNSPECIFIED\",\"A\"]}}}}");
        String s = Json.json(Mcp.schema(map("{\"type\":\"object\",\"properties\":{\"n\":{\"$ref\":\"#/$defs/Node\",\"description\":\"Where.\"},\"l\":{\"type\":[\"array\",\"null\"],\"items\":{\"type\":\"integer\"}}},\"required\":[\"n\",\"gone\"],\"additionalProperties\":false}"), d, 0));
        assertFalse(s, s.contains("$ref") || s.contains("UNSPECIFIED") || s.contains("gone") || s.contains("additionalProperties")); assertTrue(s, s.contains("\"required\":[\"n\"]") && s.contains("\"Where.\"") && s.contains("\"items\":{\"type\":\"integer\"}"));
    }
    @Test public void aToolsNameFitsAndStaysItsOwn() {
        String a = Gemini.tool("bigquerydatatransfer", "a_very_long_name_of_a_tool_that_goes_on_and_on_one"), b = Gemini.tool("bigquerydatatransfer", "a_very_long_name_of_a_tool_that_goes_on_and_on_two");
        assertTrue(a, a.length() <= 60 && a.matches("[a-zA-Z0-9_]+")); assertNotEquals(a, b); assertEquals("mapscode__retrieve_instructions", Gemini.tool("mapscode", "retrieve-instructions"));
    }
}
