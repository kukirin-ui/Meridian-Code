package meridian.reach;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

public final class NetTest {
    private NetTest() { }
    static final class Fake implements Net.Transport {
        final List<Integer> codes = new ArrayList<Integer>();
        int calls;
        @Override public Net.Response exchange(String method, String url, byte[] body, int deadlineMs) {
            calls++;
            int code = codes.isEmpty() ? 200 : codes.remove(0).intValue();
            return new Net.Response(code, new byte[] { 1 }, code == 429 ? "2" : null);
        }
    }

    public static void all() throws Exception {
        File file = File.createTempFile("reach-net", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        Net net = new Net(store, clock);
        Fake closed = new Fake();
        Net.Result off = net.call("reach", "github", "GET", "https://example.com/a?token=secret", null, closed, false, false, true);
        Run.ok(!off.sent && closed.calls == 0 && "Offline by your choice".equals(off.why), "master off sends nothing");
        Net.Result hard = net.call("reach", "github", "GET", "https://example.com/a", null, closed, true, true, true);
        Run.ok(!hard.sent && closed.calls == 0 && "Offline by your choice".equals(hard.why), "hard offline sends nothing");
        store.appNet(false);
        Net.Result mine = net.call("reach", "github", "GET", "https://example.com/a", null, closed, true, false, true);
        Run.ok(!mine.sent && "Offline by your choice".equals(mine.why), "this app's switch sends nothing");
        store.appNet(true);
        store.grant("chat", "github", "never");
        Fake never = new Fake();
        Net.Result refused = net.call("chat", "github", "GET", "https://example.com/a?token=secret", null, never, true, false, true);
        Run.ok(!refused.sent && never.calls == 0 && refused.why.indexOf("never") >= 0, "never does not open a connection");
        store.grant("chat", "github", "ask");
        Net.Result ask = net.call("chat", "github", "GET", "https://example.com/a", null, never, true, false, true);
        Run.ok(!ask.sent && never.calls == 0 && ask.why.indexOf("ask you") >= 0, "ask does not open a connection");
        store.grant("chat", "github", "always");
        Fake ok = new Fake();
        Net.Result sent = net.call("chat", "github", "GET", "https://example.com/a?token=secret", new byte[] { 1, 2 }, ok, true, false, true);
        Run.ok(sent.sent && ok.calls == 1 && "example.com".equals(sent.host), "always sends once");
        Run.ok("example.com".equals(store.journal().get(0).host) && store.journal().get(0).result.indexOf("token") < 0, "the journal stores the host, not the query");
        Fake slow = new Fake();
        slow.codes.add(Integer.valueOf(429));
        slow.codes.add(Integer.valueOf(200));
        long slept = clock.slept;
        net.call("reach", "github", "GET", "https://example.com/a", null, slow, true, false, true);
        Run.ok(slow.calls == 2 && clock.slept - slept == 2000, "a 429 waits for Retry-After");
        Fake down = new Fake();
        down.codes.add(Integer.valueOf(500));
        down.codes.add(Integer.valueOf(500));
        down.codes.add(Integer.valueOf(500));
        down.codes.add(Integer.valueOf(500));
        net.call("reach", "github", "GET", "https://down.example/a", null, down, true, false, true);
        net.call("reach", "github", "GET", "https://down.example/a", null, down, true, false, true);
        net.call("reach", "github", "GET", "https://down.example/a", null, down, true, false, true);
        Net.Result paused = net.call("reach", "github", "GET", "https://down.example/a", null, down, true, false, true);
        Run.ok(down.calls == 3 && !paused.sent && paused.why.indexOf("paused") >= 0, "repeated 500s open the breaker");
        Fake plain = new Fake();
        Net.Result http = net.call("reach", "github", "GET", "http://example.com/a", null, plain, true, false, true);
        Run.ok(!http.sent && plain.calls == 0 && "Reach only uses https.".equals(http.why), "http is refused in Net");
        Net.Result ftp = net.call("reach", "github", "GET", "ftp://example.com/a", null, plain, true, false, true);
        Run.ok(!ftp.sent && plain.calls == 0, "a scheme other than https is refused");
        final class Down implements Net.Transport {
            int calls;
            @Override public Net.Response exchange(String method, String url, byte[] body, int deadlineMs) {
                calls++;
                return new Net.Response(0, new byte[0], null, "No network.");
            }
        }
        Down lost = new Down();
        Net.Result first = net.call("reach", "github", "GET", "https://lost.example/a", null, lost, true, false, true);
        net.call("reach", "github", "GET", "https://lost.example/a", null, lost, true, false, true);
        net.call("reach", "github", "GET", "https://lost.example/a", null, lost, true, false, true);
        Net.Result held = net.call("reach", "github", "GET", "https://lost.example/a", null, lost, true, false, true);
        Run.ok(!first.sent && "No network.".equals(first.why), "a failed connection is a sentence, not a success");
        Run.ok(lost.calls == 3 && !held.sent && held.why.indexOf("paused") >= 0, "a failed connection counts for the breaker");
        Net.Result other = net.call("chat", "github", "GET", "https://example.com/a", null, plain, true, false, false);
        Run.ok(!other.sent && plain.calls == 0 && other.why.indexOf("another app") >= 0, "Core away opens nothing for another app");
        db.close();
        file.delete();
    }
}
