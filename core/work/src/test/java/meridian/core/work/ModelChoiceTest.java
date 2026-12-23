package meridian.core.work;

import static org.junit.Assert.*;

import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;
import meridian.engine.residency.Residency;
import meridian.engine.router.Breaker;
import meridian.engine.router.Choice;
import meridian.engine.router.Router;
import meridian.engine.router.Table;
import meridian.library.mind.Mind;
import meridian.library.testdb.PyDb;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** Which running model gets a job, end to end as Core does it: this repository's own ports and jobs, the real record in the
 *  Mind (SQLite and the kernel's Thompson sampling), the servers' /props, the router. Only the servers are stand-ins. */
public final class ModelChoiceTest {
    static final String A = "Qwen3.5-4B-Q4_K_M", B = "Coder-2B-Q4_K_M", C = "Gemma-E2B";
    static final long DAY = 24L * 3600 * 1000;
    static final Table T = table();
    static final Router R = new Router(T);
    static Table table() { try { return Table.fromDir(Paths.get("../../ports"), Paths.get("../../engine/router/conf/jobs.json"), Set.of("core", "chat", "gaming", "parallel", "nullcloud")); } catch (Exception e) { throw new IllegalStateException(e); } }

    PyDb db; Mind mind; final AtomicLong clock = new AtomicLong(1_766_000_000_000L), seq = new AtomicLong();
    final Map<Integer, Router.Health> phone = new HashMap<>(); final Map<Integer, String> props = new HashMap<>(); final Map<String, Double> speed = new HashMap<>();
    final Random rnd = new Random(5); final List<Integer> asked = new ArrayList<>();

    @Before public void setUp() throws Exception {
        db = new PyDb(); mind = new Mind(db, clock::incrementAndGet, () -> String.format("%013d", seq.incrementAndGet()));
        runs(8080, A, 16384, false); runs(8081, B, 16384, false);
    }
    @After public void tearDown() { db.close(); }

    void runs(int port, String model, int ctx, boolean vision) {
        phone.put(port, Router.Health.UP);
        props.put(port, "{\"default_generation_settings\":{\"n_ctx\":" + ctx + "},\"model_path\":\"/data/data/com.termux/files/home/models/" + model + ".gguf\",\"modalities\":{\"vision\":" + vision + "}}");
    }
    void told(String app, String kind, String model, boolean pass, int times) {
        for (int i = 0; i < times; i++) { Map<String, Object> o = new LinkedHashMap<>(); o.put("action", "model:" + kind); o.put("ctx", model); o.put("reward", pass ? 1.0 : 0.0); o.put("evidence", "the Sandbox ran it"); mind.outcome(o, app); }
    }
    Router.Route go(String job, int pick, boolean image, double tokens) {
        Choice c = new Choice(pick, image, tokens, p -> { asked.add(p); return ModelFacts.seat(p, props.get(p)); }, ModelFacts.record(mind, rnd, (p, m) -> speed.getOrDefault(Choice.key(m), 0.0)));
        return R.resolve(job, "parallel", true, p -> phone.getOrDefault(p, Router.Health.DOWN), new Breaker(), 0, c);
    }
    int first(String job, int port, int of) { int n = 0; for (int i = 0; i < of; i++) if (go(job, 0, false, 0).port == port) n++; return n; }

    Router.Route weighed(String job, int need) {
        Choice c = new Choice(0, false, 0, p -> ModelFacts.seat(p, props.get(p)), ModelFacts.record(mind, rnd, (p, m) -> 0.0)).weighed(need);
        return R.resolve(job, "parallel", true, p -> phone.getOrDefault(p, Router.Health.DOWN), new Breaker(), 0, c);
    }
    /** what runs decides the example: a 4B on 8080 and a 1B on 8081 */
    @Test public void aMessageGoesToTheSmallestModelThatIsStrongEnough() {
        runs(8080, "Qwen3.5-4B-Q4_K_M", 16384, false); runs(8081, "Tiny-1.7B-Q8_0", 16384, false);
        Router.Route r = weighed("chat", 2); assertEquals(8081, r.port); assertTrue(r.why, r.why.contains("enough for a quick question"));
        assertEquals(8080, weighed("chat", 3).port); assertEquals("a hard message: the bigger one", 8080, weighed("chat", 4).port);
        assertEquals("nobody weighed it: the table", 8080, weighed("chat", 0).port);
        runs(8081, "my-model", 16384, false); assertEquals("a name without a size is no reason to change anything", 8080, weighed("chat", 2).port);
    }
    @Test public void onlyTalkIsWeighedAndByItsNewestMessage() {
        String body = "{\"messages\":[{\"role\":\"user\",\"content\":\"design a scheduler and prove it\"},{\"role\":\"assistant\",\"content\":\"x\"},{\"role\":\"user\",\"content\":\"hvala puno\"}]}";
        assertEquals(1, ModelFacts.need("chat", body)); assertEquals(0, ModelFacts.need("code", body)); assertEquals(0, ModelFacts.need("chat", "not json")); assertEquals(0, ModelFacts.need("chat", "{}"));
    }

    @Test public void theBetterProvenModelGoesFirstAndSaysWhy() {
        told("parallel", "code", A, true, 4); told("parallel", "code", A, false, 14);
        told("chat", "code", B, true, 10); told("parallel", "code", B + ".gguf", true, 4); told("parallel", "code", B, false, 4);   /* two apps, one model */
        assertTrue("8081 first", first("agent", 8081, 200) > 190);
        Router.Route r = go("agent", 0, false, 0); while (r.port != 8081) r = go("agent", 0, false, 0);
        assertEquals("Coder-2B-Q4_K_M: 14 of 18 code jobs passed", r.why);
        assertEquals(8081, r.order[0]); assertEquals(8080, r.order[1]); assertTrue(r.order.length == T.job("agent").ports.length);
        /* when it fails to answer, the other one is next, though the table has it before */
        assertEquals(8080, R.after("agent", r.order, 8081, p -> phone.getOrDefault(p, Router.Health.DOWN), new Breaker(), 0, new ArrayList<>()));
        /* another kind of job has no results: the table's order, and the servers are asked nothing for it */
        asked.clear(); r = go("chat", 0, false, 0);
        assertEquals(8080, r.port); assertEquals("", r.why); assertTrue(asked.isEmpty());
    }

    @Test public void theOwnersChoiceWins() {
        told("parallel", "code", A, false, 20); told("parallel", "code", B, true, 20);
        for (int i = 0; i < 100; i++) assertEquals(8080, go("agent", 8080, false, 0).port);
        assertNotEquals("a port that is not the job's own is no choice", 8084, go("agent", 8084, false, 0).port);
    }

    @Test public void underSixResultsTheTablesOrderStands() {
        told("parallel", "code", A, false, Choice.LEARN - 1); told("parallel", "code", B, true, 30);
        for (int i = 0; i < 200; i++) { Router.Route r = go("agent", 0, false, 0); assertEquals(8080, r.port); assertArrayEquals(T.job("agent").ports, r.order); }
        told("parallel", "code", A, false, 1);
        assertTrue("the sixth result opens it", first("agent", 8081, 200) > 150);
    }

    @Test public void aModelNobodyJudgedTakesNoTurnsFromAProvenOne() {
        told("parallel", "code", A, true, 14); told("parallel", "code", A, false, 4);
        int kept = first("agent", 8080, 300); assertTrue("kept " + kept, kept >= 285);
        told("parallel", "code", B, true, 2);   /* two passes are not enough to call it better */
        kept = first("agent", 8080, 300); assertTrue("kept " + kept, kept >= 285);
        told("parallel", "code", B, false, 2);
        told("parallel", "code", A, false, 40);   /* the proven one does badly: now the unknown one is worth a try */
        int tried = first("agent", 8081, 300); assertTrue("tried " + tried, tried >= 285);
    }

    @Test public void aStoppedOrBusyPortIsSkipped() {
        told("parallel", "code", A, false, 20); told("parallel", "code", B, true, 20);
        for (Router.Health h : new Router.Health[] { Router.Health.DOWN, Router.Health.BUSY, Router.Health.LOADING }) { phone.put(8081, h); assertEquals(8080, go("agent", 0, false, 0).port); assertEquals(8080, go("agent", 8081, false, 0).port); }
        phone.put(8080, Router.Health.DOWN); phone.put(8081, Router.Health.UP); told("parallel", "code", B, false, 60);
        assertEquals("the table's first is stopped: the running one, however it did", 8081, go("agent", 0, false, 0).port); assertEquals(8081, go("agent", 8080, false, 0).port);
    }

    @Test public void aModelThatGotWorseLosesItsPlace() {
        told("parallel", "code", A, true, 40); told("parallel", "code", B, true, 14); told("parallel", "code", B, false, 6);
        int before = first("agent", 8080, 200); assertTrue("before " + before, before > 180);
        told("parallel", "code", A, false, 20);   /* 40 of 60 in all, but the last 20 failed */
        int after = first("agent", 8081, 200); assertTrue("after " + after, after > 140);
    }

    @Test public void oldResultsCountLess() {
        told("parallel", "code", A, true, 10); told("parallel", "code", B, false, 10);
        assertEquals(10.0, (Double) mind.models("code", Choice::key, rnd).get(Choice.key(A)).get("results"), 0);
        clock.addAndGet(60 * DAY);
        assertEquals("half after 60 days, so under six again", 5.0, (Double) mind.models("code", Choice::key, rnd).get(Choice.key(A)).get("results"), 0.01);
        Router.Route r = go("agent", 0, false, 0); assertEquals(8080, r.port); assertEquals("", r.why);
    }

    @Test public void asGoodAndFasterGoesFirst() {
        told("parallel", "code", A, true, 36); told("parallel", "code", A, false, 4); told("parallel", "code", B, true, 36); told("parallel", "code", B, false, 4);
        speed.put(Choice.key(A), 9.0); speed.put(Choice.key(B), 21.5);
        for (int i = 0; i < 50; i++) assertEquals(8081, go("agent", 0, false, 0).port);
        speed.clear(); int slow = first("agent", 8080, 200);
        assertTrue("no speed measured: either may go first (" + slow + ")", slow > 40 && slow < 160);
    }

    @Test public void aModelThatCannotDoTheJobIsOutAndNoneIsLoadedForIt() {
        Router.Route r = go("media", 0, true, 0);   /* two run, neither sees */
        assertEquals(0, r.port); assertTrue(r.why, r.why.contains("8080 cannot see pictures"));
        assertFalse("8082 could be started, but not for a choice", r.mayWake());
        assertTrue("the old way would have started one", new Residency(T).target("media", p -> phone.getOrDefault(p, Router.Health.DOWN), null) > 0);
        runs(8083, C, 8192, true); assertEquals(8083, go("media", 0, true, 0).port);
        assertEquals("the pick cannot see either", 8083, go("media", 8080, true, 0).port);
        /* nothing runs at all: as before, one may be started */
        phone.clear(); assertTrue(go("media", 0, true, 0).mayWake());
    }

    @Test public void tooSmallAContextIsOutWhenAnotherFits() {
        runs(8080, A, 4096, false);
        assertEquals(8081, go("agent", 0, false, 9000).port);
        assertEquals("it fits nowhere: the server says so itself, as before", 8080, go("agent", 0, false, 90000).port);
    }

    @Test public void theLabsTestsCountButAreNotCalledJobs() {
        for (int i = 0; i < 6; i++) { Map<String, Object> o = new LinkedHashMap<>(); o.put("action", "model:code"); o.put("ctx", A); o.put("reward", 0.8); o.put("evidence", "Model Lab"); mind.outcome(o, "chat"); }
        assertEquals("Qwen3.5-4B-Q4_K_M: 72% in this phone's code tests", go("agent", 0, false, 0).why);   /* the mean of six 0.8 with Beta(1,1), older ones a little less */
    }

    @Test public void whatAServerSaysItIs() {
        Choice.Seat lite = ModelFacts.seat(8087, "{\"n_ctx\":4096,\"backend\":\"npu\",\"engine\":\"litert-lm\",\"model\":\"Qwen3-0.6B.litertlm\"}");
        assertEquals(4096, lite.ctx); assertEquals("qwen3-0.6b", Choice.key(lite.model)); assertEquals(Boolean.FALSE, lite.vision);
        Choice.Seat cut = ModelFacts.seat(8080, "{\"default_generation_settings\":{\"n_c"); assertEquals("", cut.model); assertNull(cut.vision);
        assertTrue(ModelFacts.image("{\"messages\":[{\"content\":[{\"type\":\"image_url\",\"image_url\":{}}]}]}")); assertEquals(0, ModelFacts.tokens("short"), 0);
    }

    @Test public void aRecordThatCannotBeReadStopsNoJob() { db.close(); assertEquals(8080, go("agent", 0, false, 0).port); }

    private String said(String reply) { return "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":" + reply + "}}]}"; }
    @Test public void aTalkJobThatGotNoAnswerGoesToTheNextBiggerModelThatRuns() {
        String ask = "{\"messages\":[{\"role\":\"system\",\"content\":\"Say I don't know when you do not know.\"},{\"role\":\"user\",\"content\":\"tko je napisao ovu knjigu?\"}]}";
        assertEquals("said it does not know", ModelFacts.weak("aurora", 2, ask, said("\"Ne znam.\"")));
        assertEquals("gave no answer", ModelFacts.weak("chat", 2, ask, said("null")));
        assertEquals("an answer", "", ModelFacts.weak("aurora", 2, ask, said("\"Napisao ju je Ivo Andrić.\"")));
        assertEquals("the Coder's jobs are judged by their tests", "", ModelFacts.weak("code", 2, ask, said("\"Ne znam.\"")));
        assertEquals("a tool call has no words", "", ModelFacts.weak("aurora", 2, ask, "{\"choices\":[{\"message\":{\"content\":\"\",\"tool_calls\":[{\"id\":\"1\"}]}}]}"));
        assertEquals("not JSON: nobody can say", "", ModelFacts.weak("aurora", 2, ask, "data: {"));
        /* 8080 runs 4B, 8081 runs 2B */
        int[] order = R.table.job("aurora").ports;
        assertEquals(8080, R.bigger("aurora", order, 8081, p -> ModelFacts.seat(p, props.get(p)), 0, p -> phone.getOrDefault(p, Router.Health.DOWN), new Breaker(), 0));
        assertEquals("nothing bigger runs", 0, R.bigger("aurora", order, 8080, p -> ModelFacts.seat(p, props.get(p)), 0, p -> phone.getOrDefault(p, Router.Health.DOWN), new Breaker(), 0));
        phone.put(8080, Router.Health.DOWN);
        assertEquals("a bigger one that does not run is not started", 0, R.bigger("aurora", order, 8081, p -> ModelFacts.seat(p, props.get(p)), 0, p -> phone.getOrDefault(p, Router.Health.DOWN), new Breaker(), 0));
    }
}
