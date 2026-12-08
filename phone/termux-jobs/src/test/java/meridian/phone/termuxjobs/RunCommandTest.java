package meridian.phone.termuxjobs;

import static org.junit.Assert.*;

import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class RunCommandTest {
    @Test public void theExtrasAreTheOldCoresExactly() {
        Map<String, Object> e = RunCommand.extras("echo hi");
        assertEquals("/data/data/com.termux/files/usr/bin/bash", e.get("com.termux.RUN_COMMAND_PATH"));
        assertArrayEquals(new String[] { "-c", "echo hi" }, (String[]) e.get("com.termux.RUN_COMMAND_ARGUMENTS"));
        assertEquals("/data/data/com.termux/files/home", e.get("com.termux.RUN_COMMAND_WORKDIR"));
        assertEquals(Boolean.TRUE, e.get("com.termux.RUN_COMMAND_BACKGROUND"));
        assertEquals(4, e.size());
    }

    static Map<String, Object> bundle(String out, String err, Integer code, Integer terr, String msg) {
        Map<String, Object> m = new HashMap<>();
        if (out != null) m.put("stdout", out); if (err != null) m.put("stderr", err); if (code != null) m.put("exitCode", code);
        if (terr != null) m.put("err", terr); if (msg != null) m.put("errmsg", msg);
        return m;
    }

    @Test public void theResultIsReadAsTheOldTermuxDoneDid() {
        RunCommand.Answer a = RunCommand.read(bundle("ok\n", "warn", 0, -1, null));
        assertEquals("ok\n", a.out); assertEquals("warn", a.err); assertEquals(0, a.code); assertEquals("", a.termuxError);
        assertEquals("no err field: the command ran", "", RunCommand.read(bundle("x", null, 2, null, null)).termuxError);
        assertEquals("Termux's message first", "Allow External Apps is off", RunCommand.read(bundle("", "e", -1, 2, "Allow External Apps is off")).termuxError);
        assertEquals("then stderr", "e", RunCommand.read(bundle("", "e", -1, 2, "")).termuxError);
        assertEquals("Termux error 3", RunCommand.read(bundle("", "", -1, 3, null)).termuxError);
        assertEquals(-1, RunCommand.read(bundle(null, null, null, null, null)).code);
        assertEquals("Termux sent no result", RunCommand.read(null).termuxError);
    }

    @Test public void anAnswerReachesOnlyItsJob() {
        long[] now = { 0 };
        TermuxJobs t = new TermuxJobs(new TermuxJobs.Termux() { public String start(long id, String s) { return null; } public void stop(long id) { } }, () -> now[0], 2, 5);
        long a = t.submit("chat", "", "a", 9_000, 0, false), b = t.submit("chat", "", "b", 9_000, 0, false);
        assertTrue(RunCommand.deliver(t, b, bundle("B", "", 0, -1, null)));
        assertEquals(TermuxJobs.State.RUNNING, t.get(a).state());
        assertTrue(RunCommand.deliver(t, a, bundle("", "", -1, 2, "denied")));
        assertEquals(TermuxJobs.State.FAILED, t.get(a).state());
        assertEquals("B", t.get(b).out());
        assertFalse("a second result for b is dropped", RunCommand.deliver(t, b, bundle("again", "", 0, -1, null)));
    }
}
