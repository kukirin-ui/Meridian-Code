package org.json;

import static org.junit.Assert.*;

import org.junit.Test;

/** The behaviour the phone's org.json has and the agent code relies on. */
public final class AndroidJsonTest {
    @Test public void writesAsAndroid() throws Exception {
        JSONObject o = new JSONObject().put("b", 1).put("a", "x/y\"\n").put("d", 2.0).put("e", 2.5).put("n", JSONObject.NULL).put("t", true);
        assertEquals("{\"b\":1,\"a\":\"x\\/y\\\"\\n\",\"d\":2,\"e\":2.5,\"n\":null,\"t\":true}", o.toString());
        assertEquals("\"a\\/b\"", JSONObject.quote("a/b"));
        assertEquals("[1,\"x\",{\"k\":[]}]", new JSONArray().put(1).put("x").put(new JSONObject().put("k", new JSONArray())).toString());
        assertEquals("{\n  \"a\": [\n    1\n  ]\n}", new JSONObject().put("a", new JSONArray().put(1)).toString(2));
    }

    @Test public void readsAsAndroid() throws Exception {
        JSONObject o = new JSONObject("{'a': 1, b = \"two\", c => [1,,2], /* c */ d: null, e: 3000000000, f: 1.5, g: true}");
        assertEquals(1, o.getInt("a")); assertEquals("two", o.getString("b"));
        assertEquals(3, o.getJSONArray("c").length()); assertTrue(o.isNull("d")); assertEquals("null", o.optString("d"));
        assertEquals(3000000000L, o.getLong("e")); assertEquals(1, o.optInt("f")); assertEquals(1.5, o.getDouble("f"), 0);
        assertEquals("", o.optString("zz")); assertEquals("1", o.optString("a")); assertEquals(7, o.optInt("b", 7));
        assertEquals("true", o.optString("g"));
        try { new JSONObject("[1]"); fail(); } catch (JSONException e) { /* This exception is the assertion; fail() runs only when it is not thrown. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20 */ }
        try { o.get("missing"); fail(); } catch (JSONException e) { assertEquals("No value for missing", e.getMessage()); }
    }
}
