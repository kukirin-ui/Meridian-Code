package meridian.fixer.evidence;

import static org.junit.Assert.*;
import org.junit.Test;

public class EvidenceTest {
    @Test public void secretsNeverStay() {
        String t = Redactor.redact("export GROQ_API_KEY=gsk_abcdefghijklmnop1234\nPATH=/usr/bin\ncurl -H 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz'\nhttps://user:hunter2pass@host/x\ntoken: \"supersecret99\"");
        assertFalse(t.contains("gsk_abcdefghijklmnop1234"));
        assertTrue(t.contains("PATH=/usr/bin"));
        assertFalse(t.contains("abcdefghijklmnopqrstuvwxyz"));
        assertFalse(t.contains("hunter2pass"));
        assertFalse(t.contains("supersecret99"));
        String inline = Redactor.redact("env MY_SESSION_ID=session-value-123 command");
        assertFalse(inline.contains("session-value-123"));
        assertTrue(inline.contains("command"));
        assertEquals("[redacted]", Redactor.redact("SESSION_ID", "session-value-123"));
        Snapshot snapshot = Snapshot.builder("PH-SECRET", "t")
            .cmd("env MY_SESSION_ID=session-value-123 command")
            .cwd("/tmp/COOKIE=private-cookie-value")
            .fact("API_TOKEN", "plain-token-value")
            .build();
        assertFalse(snapshot.cmd().contains("session-value-123"));
        assertFalse(snapshot.cwd().contains("private-cookie-value"));
        assertEquals("[redacted]", snapshot.facts().get("API_TOKEN"));
        Snapshot prose = Snapshot.builder("PH-PROSE", "t").out("the process reported exit 2").missing("API_TOKEN=plain-token-value").build();
        assertNull(prose.exit());
        assertEquals("the process reported exit 2", prose.body());
        assertFalse(prose.missing().toString().contains("plain-token-value"));
    }
    @Test public void theFirstRealErrorIsTheKey() {
        ErrorReader.Reading r = ErrorReader.read("warning: unused x\nfoo.c:3:10: fatal error: 'zlib.h' file not found\nmake: *** [all] Error 1");
        assertEquals("foo.c:3:10: fatal error: 'zlib.h' file not found", r.keyLine);
        assertEquals(1, r.cascade);
    }
    @Test public void aTracebackIsReadAtItsException() {
        ErrorReader.Reading r = ErrorReader.read("Traceback (most recent call last):\n  File \"a.py\", line 1, in <module>\n    import numpy\nModuleNotFoundError: No module named 'numpy'");
        assertEquals("ModuleNotFoundError: No module named 'numpy'", r.keyLine);
    }
    @Test public void nodeIsReadAtItsErrorLine() {
        ErrorReader.Reading r = ErrorReader.read("/x/a.js:2\n  foo(\n     ^\nSyntaxError: Unexpected end of input\n    at wrap\nNode.js v26.1.0");
        assertEquals("SyntaxError: Unexpected end of input", r.keyLine);
    }
    @Test public void signals() {
        assertEquals("SIGKILL", ErrorReader.signalOf(137, ""));
        assertEquals("SIGSEGV", ErrorReader.signalOf(null, "x\nSegmentation fault"));
        assertNull(ErrorReader.signalOf(1, "plain error"));
    }
    @Test public void aSnapshotListsWhatItLacks() {
        Snapshot s = Snapshot.builder("PH-0001", "2026-12-07T10:00:00Z").cmd("sudo make -j8").out("bash: eval: line 3: make: command not found\nexit 127").build();
        assertEquals(Integer.valueOf(127), s.exit());
        assertEquals("bash: make: command not found", s.keyLine());
        assertEquals("make", s.tool());
        assertTrue(s.missing().get(0).startsWith("working folder"));
        Snapshot p = Snapshot.builder("PH-0002", "t").out("error: x\nexit 1").exitKnown(false).build();
        assertNull(p.exit());
        assertTrue(p.missing().stream().anyMatch(m -> m.startsWith("exit status")));
        assertTrue(p.missing().stream().anyMatch(m -> m.startsWith("command")));
    }
}
