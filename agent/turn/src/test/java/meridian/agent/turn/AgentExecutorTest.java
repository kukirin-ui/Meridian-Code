package meridian.agent.turn;

import static org.junit.Assert.*;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** A whole turn with a scripted online model. */
public final class AgentExecutorTest {
    static final class Events implements AgentEvents {
        final List<String> status = new ArrayList<>(); boolean stop;
        public boolean cancelled() { return stop; }
        public void status(String t) { status.add(t); }
        public void token(String t) { }
    }

    static String user(String text) { return "{\"mode\":\"online\",\"provider\":\"groq\",\"model\":\"m\",\"messages\":[{\"role\":\"user\",\"content\":" + JSONObject.quote(text) + "}]"; }

    @Test public void aToolRoundThenTheAnswer() throws Exception {
        List<JSONObject> asked = new ArrayList<>(); int[] n = { 0 };
        AgentExecutor x = new AgentExecutor(new AgentToolsTest.FakePhone(), body -> {
            try {
                asked.add(new JSONObject(body));
                if (n[0]++ == 0) return "{\"ok\":true,\"content\":\"\",\"tool_calls\":[{\"id\":\"t1\",\"name\":\"calculate\",\"arguments\":\"{\\\"expression\\\":\\\"6*7\\\"}\"}],\"usage\":{\"total_tokens\":100},\"costUsd\":0.01}";
                return "{\"ok\":true,\"content\":\"It is 42.\",\"tool_calls\":[],\"costUsd\":0.02}";
            } catch (Exception e) { throw new RuntimeException(e); }
        }, b -> "{}", null);
        Events ev = new Events();
        JSONObject r = new JSONObject(x.runTurn(user("what is 6*7") + "}", ev));
        assertTrue(r.toString(), r.getBoolean("ok")); assertEquals("It is 42.", r.getString("content"));
        assertEquals(0.03, r.getDouble("costUsd"), 1e-9); assertEquals(100, r.getLong("tokens")); assertEquals("online", r.getString("mode")); assertFalse(r.getBoolean("reviewed"));
        assertEquals("[Thinking (step 1)…, Running calculate…, Thinking (step 2)…]", ev.status.toString());
        JSONArray second = asked.get(1).getJSONArray("messages");
        assertEquals("tool", second.getJSONObject(3).getString("role")); assertEquals("42.0", second.getJSONObject(3).getString("content"));
        assertEquals("auto", asked.get(0).getString("tool_choice")); assertFalse(asked.get(0).getBoolean("vpnOnly"));
        assertTrue(asked.get(0).getJSONArray("messages").getJSONObject(0).getString("content").startsWith("You are Meridian Chat"));
        assertEquals("1 calc", r.getJSONObject("workLog").getString("summary").split(" · ")[0]);
    }

    @Test public void refusalsStopsAndTheReview() throws Exception {
        AgentExecutor x = new AgentExecutor(new AgentToolsTest.FakePhone(), b -> "{\"ok\":false,\"error\":\"no-key\",\"message\":\"Add a key\"}", b -> "{}", null);
        assertEquals("{\"ok\":false,\"error\":\"no-key\",\"message\":\"Add a key\"}", x.runTurn(user("hi") + "}"));
        assertEquals("{\"ok\":false,\"error\":\"local-unavailable\",\"message\":\"Local engine is not part of this build.\"}", x.runTurn("{\"mode\":\"local\"}"));
        assertEquals("vpn-required", new JSONObject(x.runTurn("{\"vpnOnly\":true}")).getString("error"));
        Events stop = new Events(); stop.stop = true;
        JSONObject s = new JSONObject(x.runTurn(user("hi") + "}", stop));
        assertEquals("Stopped.", s.getString("content")); assertEquals("Stopped.", s.getString("stopped"));
        String longAnswer = "A".repeat(100);
        AgentExecutor y = new AgentExecutor(new AgentToolsTest.FakePhone(), b -> "{\"ok\":true,\"content\":\"" + longAnswer + "\"}", b -> "{\"ok\":true,\"content\":\"Better answer.\"}", null);
        JSONObject rv = new JSONObject(y.runTurn(user("explain") + ",\"quality\":\"max\"}"));
        assertTrue(rv.getBoolean("reviewed")); assertEquals("Better answer.", rv.getString("content"));
        AgentExecutor z = new AgentExecutor(new AgentToolsTest.FakePhone(), b -> "{\"ok\":true,\"content\":\"" + longAnswer + "\"}", b -> "{\"ok\":true,\"content\":\"REVIEW_OK\"}", null);
        assertEquals(longAnswer, new JSONObject(z.runTurn(user("explain") + ",\"quality\":\"max\"}")).getString("content"));
    }

    @Test public void aPromiseInProseIsNudgedOnce() throws Exception {
        int[] n = { 0 }; List<String> last = new ArrayList<>();
        AgentExecutor x = new AgentExecutor(new AgentToolsTest.FakePhone(), b -> {
            last.add(b);
            return n[0]++ == 0 ? "{\"ok\":true,\"content\":\"Let me search the web for that.\"}" : "{\"ok\":true,\"content\":\"Done.\"}";
        }, b -> "{}", null);
        assertEquals("Done.", new JSONObject(x.runTurn(user("news?") + "}")).getString("content"));
        assertTrue(last.get(1).contains(AgentTurnPolicy.NUDGE_DIRECTIVE.substring(0, 40)));
    }

    @Test public void theToolDefinitions() throws Exception {
        assertEquals("{\"type\":\"function\",\"function\":{\"name\":\"calculate\",\"description\":\"Evaluate a numeric expression.\",\"parameters\":{\"type\":\"object\",\"properties\":{\"expression\":{\"type\":\"string\"}}}}}", AgentExecutor.toolDef("calculate").toString());
        assertTrue(AgentExecutor.toolDef("nullcloud").toString().contains("\"enum\":[\"summary\",\"facts\",\"claims\",\"eli5\",\"translate\",\"ask\"]"));
        assertFalse(AgentExecutor.systemPrompt(true, true).contains("content safety")); assertTrue(AgentExecutor.systemPrompt(false, false).contains("Never invent URLs"));
    }
}
