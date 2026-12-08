package meridian.agent.turn;

import static org.junit.Assert.*;

import java.util.Arrays;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** The smaller pieces of the old shell's agent: plan, work log, compactor, local prompt, fetch allow-list. */
public final class AgentPartsTest {
    @Test public void plan() throws Exception {
        AgentPlan p = new AgentPlan();
        p.applyUpdate("{\"steps\":[{\"title\":\"Read\"},{\"text\":\"Write\",\"status\":\"active\"},7,{}]}");
        assertEquals("[{\"id\":\"s0\",\"title\":\"Read\",\"status\":\"pending\"},{\"id\":\"s1\",\"title\":\"Write\",\"status\":\"active\"},{\"id\":\"s3\",\"title\":\"Step 4\",\"status\":\"pending\"}]", p.toJson().toString());
        p.applyUpdate("{\"mark\":{\"id\":\"s0\"}}"); assertEquals("done", p.toJson().getJSONObject(0).getString("status"));
        p.applyUpdate("not json"); assertEquals(3, p.toJson().length());
    }

    @Test public void workLog() throws Exception {
        long[] t = { 1000 }; WorkLog w = new WorkLog(() -> t[0]);
        assertEquals("answered directly · 1s", w.summary());
        w.add("update_plan", null); w.add("fetch_url", "x"); w.add("fetch_url", "y"); w.add("ask_user", ""); t[0] = 5500;
        assertEquals("1 plan · read 2 pages · 1 tools · 4s", w.summary());
        JSONObject j = w.toJson(); assertEquals(4, j.getJSONArray("steps").length()); assertEquals("", j.getJSONArray("steps").getJSONObject(0).getString("detail"));
    }

    @Test public void compactor() throws Exception {
        JSONArray m = new JSONArray();
        for (int i = 0; i < 10; i++) m.put(new JSONObject().put("role", i % 2 == 0 ? "tool" : "assistant").put("tool_call_id", "c" + i).put("content", "x".repeat(300)));
        assertSame(m, ContextCompactor.compact(m, 1 << 20));
        JSONArray c = ContextCompactor.compact(m, 100);
        assertEquals(240 + 12, c.getJSONObject(0).getString("content").length()); assertEquals("c0", c.getJSONObject(0).getString("tool_call_id"));
        assertEquals(300, c.getJSONObject(4).getString("content").length());
        assertEquals("the last six stay", 300, c.getJSONObject(6).getString("content").length());
    }

    @Test public void localPrompt() throws Exception {
        JSONArray m = new JSONArray()
            .put(new JSONObject().put("role", "system").put("content", "dropped"))
            .put(new JSONObject().put("role", "user").put("content", "hi"))
            .put(new JSONObject().put("role", "assistant").put("content", " ok ").put("tool_calls", new JSONArray().put(new JSONObject().put("function", new JSONObject().put("name", "calculate").put("arguments", "{\"e\":1}")))))
            .put(new JSONObject().put("role", "tool").put("content", "2"))
            .put(new JSONObject().put("role", "system").put("content", "be brief"));
        List<String[]> c = LocalPrompt.toChat(m, "SYS");
        assertEquals(4, c.size());
        assertEquals("ok\n<tool_call>\n{\"name\":\"calculate\",\"arguments\":{\"e\":1}}\n</tool_call>", c.get(2)[1]);
        assertEquals("<tool_response>\n2\n</tool_response>\n(System note) be brief", c.get(3)[1]);
        assertTrue(LocalPrompt.toolBlock(new JSONArray().put(new JSONObject().put("a", 1))).contains("<tools>\n{\"a\":1}\n</tools>"));
        assertEquals("Hi", LocalPrompt.visible("Hi <tool_call>{\"name\":\"x\"}</tool_call>"));
    }

    @Test public void fetchAllowlist() {
        FetchAllowlist f = new FetchAllowlist(Arrays.asList("https://www.Example.org/a/?q=1"), Arrays.asList("see docs.python.org please"));
        assertTrue(f.permits("http://example.org/a?q=1")); assertFalse(f.permits("https://example.org/b"));
        assertTrue(f.permits("https://docs.python.org/3/library")); assertFalse(f.permits("https://evil-docs.python.org.x/"));
        assertEquals("example.org/anull", FetchAllowlist.key("https://user@www.example.org:443/a/"));
        assertEquals(Arrays.asList("https://a.org/x", "http://b.com"), FetchAllowlist.urlsIn("go https://a.org/x. or (http://b.com)!"));
        assertFalse(new FetchAllowlist(null, null).hasKnownUrls());
    }
}
