package meridian.library.card;

import java.util.Arrays;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import meridian.kernel.json.Json;
import meridian.library.card.CardRules;
import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

/** Core's LibCardsTest cases for this station */
public class CardRulesTest {
    @Test public void malformedCardsAreRefused() {
        refused("{not json", "not JSON");
        refused("[1]", "JSON object");
        refused("{\"lang\":\"python\",\"fixed\":\"x\"}", "error");
        refused(card("python", "", "x=1"), "signature");
        refused(card("python", "E", ""), "fixed");
        refused(card("py thon", "E", "x=1"), "lang");
        refused(card("python", "E", "x=1").replace("\"generator\"", "\"spam\""), "source");
        refused(card("python", "E", "x=1").replace("\"line\":3", "\"line\":-1"), "line");
        StringBuilder big = new StringBuilder(); for (int i = 0; i < CardRules.MAX_SIG + 1; i++) big.append('a');
        refused(card("python", big.toString(), "x=1"), "signature is longer");
    }

    @Test public void cardLimitCountsUtf8BytesNotUtf16CodeUnits() {
        String code = "漢".repeat(CardRules.MAX_CODE - 100);
        String json = "{\"kind\":\"fix\",\"tier\":\"proven\",\"lang\":\"python\","
            + "\"error\":{\"signature\":\"E\",\"text\":\"t\"},\"wrong\":\"" + code
            + "\",\"fixed\":\"" + code + "\",\"file\":\"main.py\",\"line\":1,\"source\":\"user\"}";
        assertTrue(json.length() < CardRules.MAX_CARD);
        assertTrue(json.getBytes(StandardCharsets.UTF_8).length > CardRules.MAX_CARD);
        refused(json, "card over " + CardRules.MAX_CARD + " bytes");
    }

    @Test public void normalizedCardMustAlsoFitThePortLimit() {
        Map<String, Object> input = new LinkedHashMap<>();
        input.put("kind", "fix"); input.put("tier", "proven"); input.put("lang", "python");
        Map<String, Object> error = new LinkedHashMap<>();
        error.put("signature", "E".repeat(300)); error.put("text", "t".repeat(4000)); input.put("error", error);
        input.put("wrong", "w".repeat(14600)); input.put("fixed", "f".repeat(14600));
        input.put("file", "a".repeat(400)); input.put("line", 1.0);
        List<Object> lines = new ArrayList<>();
        for (int i = 0; i < CardRules.MAX_LINES; i++) lines.add(123456789012.0);
        input.put("lines", lines);
        Map<String, Object> test = new LinkedHashMap<>();
        test.put("cmd", "c".repeat(1000)); test.put("hash", "h".repeat(128)); input.put("test", test);
        Map<String, Object> tools = new LinkedHashMap<>();
        for (int i = 0; i < CardRules.MAX_TOOLS; i++)
            tools.put(String.format("k%02d", i) + "x".repeat(61), "v".repeat(64));
        input.put("tools", tools); input.put("source", "user");
        String json = Json.json(input);
        assertTrue(json.getBytes(StandardCharsets.UTF_8).length <= CardRules.MAX_CARD);
        refused(json, "normalized card over " + CardRules.MAX_CARD + " bytes");
    }

    @Test public void coreSetsIdAppAndCount() {
        Map<String, Object> m = CardRules.check(card("Python", "NameError: x", "x = 1\\nprint(x)"), "parallel", 1000).m;
        assertEquals("python", m.get("lang"));
        assertEquals("parallel", m.get("app"));   /* the caller Android reported, not what the card claims */
        assertEquals(1.0, m.get("count"));
        assertTrue(String.valueOf(m.get("id")).startsWith("F-"));
    }

    @Test public void sameLangSignatureAndFixedTextIsTheSameCard() {
        CardRules.Card a = CardRules.check(card("python", "NameError:  name 'x'", "x = 1\\nprint(x)"), "chat", 1);
        CardRules.Card b = CardRules.check(card("python", "NameError: name 'x'", "x = 1   \\r\\nprint(x)\\n\\n"), "parallel", 2);
        assertEquals(a.key, b.key);
        assertEquals(a.id, b.id);
        assertNotEquals(a.key, CardRules.check(card("python", "NameError: name 'x'", "x = 2\\nprint(x)"), "chat", 3).key);
        assertNotEquals(a.key, CardRules.check(card("ruby", "NameError: name 'x'", "x = 1\\nprint(x)"), "chat", 3).key);
    }

    @Test public void mergeCountsAndKeepsTheNewestText() {
        Map<String, Object> old = CardRules.check(card("python", "E", "x=1"), "chat", 100).m;
        Map<String, Object> newer = CardRules.check(card("python", "E", "x=1").replace("Traceback", "Traceback (newer)"), "parallel", 200).m;
        Map<String, Object> m = CardRules.merge(old, newer);
        assertEquals(old.get("id"), m.get("id"));
        assertEquals(2.0, m.get("count"));
        assertEquals(100.0, m.get("first"));
        assertEquals(200.0, m.get("at"));
        assertEquals("Traceback (newer)", ((Map<?, ?>) m.get("error")).get("text"));
        assertEquals(3.0, CardRules.merge(m, newer).get("count"));
    }

    @Test public void storedJsonReadsBack() {
        Map<String, Object> m = CardRules.check(card("python", "E \\\"q\\\"", "a\\tb\\u2028"), "chat", 5).m;
        Object back = Json.parse(Json.json(m));
        assertEquals(Json.json(m), Json.json(back));
        assertTrue(Json.json(m).contains("\"line\":3"));
    }

    @Test public void threeIndependentProvenSolutionsForOneErrorRemainThreeCards() {
        String sig = "TypeError: cannot read property length";
        CardRules.Card a = CardRules.check(card("javascript", sig, "if (value) return value.length;"), "parallel", 10);
        CardRules.Card b = CardRules.check(card("javascript", sig, "return value?.length ?? 0;"), "chat", 11);
        CardRules.Card c = CardRules.check(card("javascript", sig, "return Array.isArray(value) ? value.length : 0;"), "nullcloud", 12);
        assertNotEquals(a.id, b.id);
        assertNotEquals(a.id, c.id);
        assertNotEquals(b.id, c.id);
        assertEquals("proven", a.m.get("tier"));
        assertEquals("proven", b.m.get("tier"));
        assertEquals("proven", c.m.get("tier"));
        assertTrue(((Map<?, ?>) a.m.get("icm")).get("intent") instanceof String);
        assertTrue(((Map<?, ?>) b.m.get("icm")).get("context") instanceof String);
        assertTrue(((Map<?, ?>) c.m.get("icm")).get("method") instanceof String);
    }

    /* 2.6.31: lessons, a change a model tried that the Sandbox refused */
    @Test public void lessonsAreCheckedLikeCards() {
        refused(lesson("return gcd(a % b, b)", "return gcd(a % b, b)  ", "crash"), "nothing was changed");
        refused(lesson("x", "", "crash"), "tried is missing");
        refused(lesson("x", "y", "maybe"), "outcome");
        refused(lesson("x", "y", "crash").replace("\"failed\"", "\"proven\""), "tier is failed");
        refused(card("python", "E", "x=1").replace("\"fix\"", "\"note\""), "kind");
        Map<String, Object> m = CardRules.check(lesson("return gcd(a % b, b)", "return gcd(a // b, b)", "crash"), "parallel", 7).m;
        assertTrue(String.valueOf(m.get("id")).startsWith("T-"));
        assertEquals("return gcd(a // b, b)", m.get("tried"));
        assertFalse(m.containsKey("fixed"));
        assertEquals("helper:qwen", m.get("by"));
        assertTrue(String.valueOf(((Map<?, ?>) m.get("icm")).get("method")).contains("do not repeat"));
    }

    @Test public void aLessonAndTheFixOfTheSameChangeShareTheContradictionKey() {
        CardRules.Card l = CardRules.check(lesson("return gcd(a % b, b)", "return gcd(b, a % b)", "output"), "parallel", 1);
        CardRules.Card f = CardRules.check(card("python", "python: RecursionError: maximum recursion depth exceeded", "return gcd(b, a % b)"), "parallel", 2);
        assertEquals(f.key, l.ckey);     /* LibStore refuses the lesson when that fix is stored, and retires it when the fix arrives */
        assertEquals(f.key, f.ckey);
        assertNotEquals(f.key, l.key);   /* never merged into one row */
        assertNotEquals(l.key, CardRules.check(lesson("return gcd(a, b)", "return gcd(b, a % b)", "output"), "parallel", 3).key);
        assertEquals(l.key, CardRules.check(lesson("return gcd(a % b, b)", "return gcd(b, a % b)", "crash"), "chat", 4).key);
    }

    @Test public void mergeKeepsTheKnowledgeLink() {
        Map<String, Object> old = CardRules.check(card("python", "E", "x=1"), "chat", 100).m;
        old.put("knowledgeId", old.get("id"));
        Map<String, Object> newer = CardRules.check(card("python", "E", "x=1").replace("Traceback", "Traceback (newer)"), "parallel", 200).m;
        Map<String, Object> m = CardRules.merge(old, newer);
        assertEquals(old.get("id"), m.get("id"));
        assertEquals(old.get("knowledgeId"), m.get("knowledgeId"));
        assertEquals(2.0, m.get("count"));
    }

    private static String card(String lang, String sig, String fixed) {
        return "{\"kind\":\"fix\",\"tier\":\"proven\",\"lang\":\"" + lang + "\",\"error\":{\"signature\":\"" + sig + "\",\"text\":\"Traceback\"},"
            + "\"wrong\":\"print(x)\",\"fixed\":\"" + fixed + "\",\"file\":\"main.py\",\"line\":3,\"source\":\"generator\",\"app\":\"gaming\"}";
    }
    private static void refused(String json, String why) {
        try { CardRules.check(json, "parallel", 1); fail("accepted: " + json); }
        catch (IllegalArgumentException e) { assertTrue(e.getMessage(), e.getMessage().contains(why)); }
    }

    private static String lesson(String wrong, String tried, String outcome) {
        return "{\"kind\":\"lesson\",\"tier\":\"failed\",\"lang\":\"python\",\"error\":{\"signature\":\"python: RecursionError: maximum recursion depth exceeded\",\"text\":\"Traceback\"},"
            + "\"wrong\":\"" + wrong + "\",\"tried\":\"" + tried + "\",\"file\":\"main.py\",\"line\":5,\"outcome\":\"" + outcome + "\",\"by\":\"helper:qwen\",\"view\":\"pdb stopped at main.py:5\",\"source\":\"generator\"}";
    }
}
