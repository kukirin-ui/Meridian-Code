package meridian.agent.turn;

import static org.junit.Assert.*;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;
import org.json.JSONObject;
import org.junit.Test;

/** The old shell's tools with a stand-in phone. */
public final class AgentToolsTest {
    public static final class FakePhone implements AgentTools.Phone {
        String facts = "[]"; String target = "com.meridian.parallel"; String asked; boolean refuse; int exit = 0; String ran = "";
        public String facts() { return facts; }
        public void facts(String j) { facts = j; }
        public File artifact(String kind, String title, String content) throws Exception { File f = File.createTempFile("art", "." + kind); Files.writeString(f.toPath(), content); return f; }
        public String nullcloud(JSONObject a) { return "nullcloud:" + a.optString("q"); }
        public String parallelTarget() { return target; }
        public String packageName() { return "com.meridian.chat"; }
        public boolean installed(String p) { return false; }
        public boolean vpnActive() { return false; }
        public void askParallel(String t, String id, String cmd) throws Exception {
            if (refuse) throw new Exception("no");
            asked = t + " " + cmd;
            new Thread(() -> { try { Thread.sleep(50); } catch (InterruptedException e) { Thread.currentThread().interrupt(); /* The exception clears the interrupt flag; put it back so the caller can stop. https://docs.oracle.com/javase/tutorial/essential/concurrency/interrupt.html */ } ParallelWait.deliver(id, exit, "out", ran); }).start();
        }
    }

    static AgentTools tools(FakePhone p, WorkLog log) { return new AgentTools(p, new FetchAllowlist(null, Arrays.asList("no links")), new AgentPlan(), log); }

    @Test public void calculatorAsTheOldShell() {
        AgentTools t = tools(new FakePhone(), new WorkLog());
        assertEquals("4.0", t.run("calculate", "{\"expression\":\"2 + 2\"}"));
        assertEquals("-7.0", t.run("calculate", "{\"value\":\"-(3+4)\"}"));
        assertEquals("2.5", t.run("calculate", "{\"expression\":\"5/2 apples\"}"));
        assertEquals("4.0", t.run("calculate", "{\"expression\":\"2+2 \"}"));
        assertEquals("Could not calculate: 2+2)", t.run("calculate", "{\"expression\":\"2+2)\"}"));
        assertEquals("Empty expression.", t.run("calculate", "{\"expression\":\"abc\"}"));
    }

    @Test public void memoryAndTheRest() throws Exception {
        FakePhone p = new FakePhone(); WorkLog log = new WorkLog(); AgentTools t = tools(p, log);
        assertEquals("Nothing to remember.", t.run("remember_fact", "{\"fact\":\" \"}"));
        assertEquals("Remembered: likes tea", t.run("remember_fact", "{\"text\":\"likes tea\"}"));
        t.run("remember_fact", "{\"fact\":\"lives in Zagreb\"}");
        assertEquals("- lives in Zagreb\n- likes tea", t.run("recall_memories", "{}"));
        assertEquals("- likes tea", t.run("recall_memories", "{\"query\":\"TEA\"}"));
        assertEquals("No matching memories.", t.run("recall_memories", "{\"query\":\"x\"}"));
        for (int i = 0; i < 90; i++) t.run("remember_fact", "{\"fact\":\"f" + i + "\"}");
        assertEquals(80, new org.json.JSONArray(p.facts).length());
        assertEquals(FetchAllowlist.REFUSAL, t.run("fetch_url", "{\"url\":\"https://x.org\"}"));
        FetchAllowlist httpShared = new FetchAllowlist(null, Arrays.asList("http://example.org/page"));
        AgentTools httpTools = new AgentTools(p, httpShared, new AgentPlan(), new WorkLog());
        assertTrue(httpTools.run("fetch_url", "{\"url\":\"http://example.org/page\"}").contains("only supports public HTTPS"));
        assertEquals("Missing url.", t.run("fetch_url", "{}"));
        assertEquals("Question for user: which one?", t.run("ask_user", "{\"prompt\":\"which one?\"}"));
        assertEquals("Plan updated (1 steps).", t.run("update_plan", "{\"steps\":[{\"title\":\"a\"}]}"));
        assertEquals("nullcloud:q1", t.run("nullcloud", "{\"q\":\"q1\"}"));
        assertEquals("Unknown tool: rm", t.run("rm", ""));
        assertTrue(t.run("calculate", "not json").startsWith("Tool error: "));
        String a = t.run("create_artifact", "{\"format\":\"md\",\"markdown\":\"# hi\"}");
        assertTrue(a, a.startsWith("Created md at art") && a.contains(" (4 bytes). Path: ")); assertNotNull(t.lastArtifactPath());
        assertTrue(t.run("get_current_time", "").matches("\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d .+"));
        assertTrue(log.summary().contains("calc") || log.summary().contains("tools"));
    }

    @Test public void parallelAsTheOldShell() {
        FakePhone p = new FakePhone(); AgentTools t = tools(p, new WorkLog());
        assertEquals("Missing command.", t.run("run_on_parallel", "{}"));
        assertEquals("Parallel ran: ls\nexit code: 0\noutput:\nout", t.run("run_on_parallel", "{\"command\":\"ls\"}"));
        assertEquals("com.meridian.parallel ls", p.asked);
        p.ran = "ls -la"; assertEquals("Parallel ran: ls -la (edited by the user)\nexit code: 0\noutput:\nout", t.run("run_on_parallel", "{\"cmd\":\"ls\"}"));
        p.refuse = true; assertEquals("Parallel did not accept the request (update Parallel to a version with family requests).", t.run("run_on_parallel", "{\"command\":\"ls\"}"));
        p.target = null; assertEquals("Parallel is not installed. Install Parallel to run device commands.", t.run("run_on_parallel", "{\"command\":\"ls\"}"));
        ParallelWait.register("z"); ParallelWait.cancelAll(); assertNull(ParallelWait.await("z", 1000));
    }
}
