package meridian.reach;

import java.io.File;

import meridian.kernel.json.Json;

public final class AskTest {
    private AskTest() { }
    public static void all() throws Exception {
        File file = File.createTempFile("reach-ask", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        Asks asks = new Asks(store, true);
        String state = asks.answer("chat", "{\"run\":\"r1\",\"engine\":\"reach\",\"ask\":\"state\",\"input\":{}}");
        Run.ok(state.indexOf("\"state\":\"done\"") >= 0 && state.indexOf("\"accounts\":0") >= 0 && state.indexOf("\"queue\":0") >= 0, "reach.state is the real row");
        store.grant("chat", "github", "never");
        String denied = asks.answer("chat", "{\"run\":\"r2\",\"engine\":\"reach\",\"ask\":\"fetch\",\"input\":{\"service\":\"github\",\"caller\":\"gaming\"}}");
        Run.ok(denied.indexOf("\"state\":\"refused\"") >= 0 && denied.indexOf("chat") >= 0 && denied.indexOf("gaming") < 0, "a caller in the JSON is ignored");
        store.grant("chat", "github", "ask");
        String later = asks.answer("chat", "{\"run\":\"r3\",\"engine\":\"reach\",\"ask\":\"fetch\",\"input\":{\"service\":\"github\",\"path\":\"/a\"}}");
        Run.ok(later.indexOf("\"state\":\"failed\"") >= 0 && later.indexOf("Not built yet.") >= 0, "fetch says it is not built");
        Run.ok(asks.answer("chat", "{\"run\":\"r\",\"engine\":\"reach\",\"ask\":\"put\",\"input\":{}}").indexOf("Not built yet.") >= 0, "put says it is not built");
        Run.ok(asks.answer("chat", "{\"run\":\"r\",\"engine\":\"reach\",\"ask\":\"share\",\"input\":{}}").indexOf("Not built yet.") >= 0, "share says it is not built");
        Run.ok(asks.answer("chat", "{\"run\":\"r\",\"engine\":\"reach\",\"ask\":\"query\",\"input\":{}}").indexOf("Not built yet.") >= 0, "query says it is not built");
        Run.ok(asks.answer("chat", "not json").indexOf("could not be read") >= 0, "a bad question is refused");
        Run.ok(asks.answer("", "{}").indexOf("could not confirm") >= 0, "an unnamed caller is refused");
        store.callerAllowed("chat", false);
        Run.ok(asks.answer("chat", "{\"run\":\"r\",\"engine\":\"reach\",\"ask\":\"state\",\"input\":{}}").indexOf("\"state\":\"refused\"") >= 0, "a caller who is off is refused");
        char[] big = new char[Asks.MAX_BODY + 1];
        java.util.Arrays.fill(big, 'x');
        Run.ok(asks.answer("parallel", new String(big)).indexOf("too large") >= 0, "a huge question is refused");
        Object parsed = Json.parse(state);
        Run.ok(parsed instanceof java.util.Map, "the answer is JSON");
        db.close();
        file.delete();
    }
}
