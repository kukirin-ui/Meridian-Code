package meridian.fixer.evidence;

import static org.junit.Assert.*;
import org.junit.Test;

public class EvidenceTest {
    /** the audit of 24.12.: what got past the old list of its own, and what it hid for nothing */
    @Test public void theFamilysListIsAsked() {
        String[] in = { "AKIAIOSFODNN7EXAMPLE", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abcdefghijklmnop", "Authorization: Basic dXNlcjpwYXNzd29yZA==",
            "-----BEGIN PGP PRIVATE KEY BLOCK-----\nxyz\n-----END PGP PRIVATE KEY BLOCK-----", "PASS=\"abc\\\"defghi\"", "DB_PWD=abc", "PASS='a b c'", "AWS_SECRET_ACCESS_KEY=abc/def+ghi",
            "aws_secret_access_key: abcdefghij", "password: \"two words here\"", "PASS=ab\\ cd" };
        String[] gone = { "AKIAIOSFODNN7EXAMPLE", "abcdefghijklmnop", "dXNlcjpwYXNzd29yZA", "xyz", "defghi", "=abc", "b c", "def+ghi", "abcdefghij", "words here", "cd" };
        for (int i = 0; i < in.length; i++) assertFalse(in[i] + " -> " + Redactor.redact(in[i]), Redactor.redact(in[i]).contains(gone[i]));
        for (String kept : new String[] { "KEYBOARD=hr", "AUTHOR=alen", "BYPASS=1", "COMPASS=north", "PWD=/home/x", "OLDPWD=/tmp", "TOKENIZERS_PARALLELISM=false", "MAX_TOKENS=512", "n_tokens=4096" })
            assertEquals(kept, Redactor.redact(kept));
        assertEquals("", Redactor.redact("API_KEY", ""));
    }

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
        assertEquals("<SECRET>", Redactor.redact("SESSION_ID", "session-value-123"));
        Snapshot snapshot = Snapshot.builder("PH-SECRET", "t")
            .cmd("env MY_SESSION_ID=session-value-123 command")
            .cwd("/tmp/COOKIE=private-cookie-value")
            .fact("API_TOKEN", "plain-token-value")
            .build();
        assertFalse(snapshot.cmd().contains("session-value-123"));
        assertFalse(snapshot.cwd().contains("private-cookie-value"));
        assertEquals("<SECRET>", snapshot.facts().get("API_TOKEN"));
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

    /** the audit of 24.12. */
    @Test public void whatTheAuditFound() {
        Snapshot s = Snapshot.builder("a", "t").cmd("sudo env FOO=1 nice -n 5 timeout 30 /usr/bin/python x.py").out("x\nexit 999999999999").build();
        assertNull("no status is that long, and nothing throws", s.exit()); assertEquals("python", s.tool());
        Snapshot own = Snapshot.builder("a", "t").exitKnown(false).out("my script says\nexit 1").build();
        assertNull(own.exit()); assertTrue("pasted text stays whole", own.body().endsWith("exit 1"));
        assertEquals("SIGFPE", ErrorReader.signalOf(136, "")); assertEquals("SIGSYS", ErrorReader.signalOf(159, ""));
        assertEquals("SIGSEGV", ErrorReader.signalOf(null, "bash: line 3:  1234 Segmentation fault      (core dumped) ./app")); assertEquals("SIGSEGV", ErrorReader.signalOf(1, "Segmentation fault"));
        assertNull(ErrorReader.signalOf(1, "how to fix a Segmentation fault in C")); assertNull(ErrorReader.signalOf(0, "Segmentation fault"));
        assertEquals("main.c:3: error: x", ErrorReader.read("[INFO] error handling on\nBuild: 0 errors\nmain.c:3: error: x").firstLine);
        assertEquals("0 passed, 2 failed", ErrorReader.read("0 passed, 2 failed").firstLine);
        StringBuilder b = new StringBuilder(); for (int i = 0; i < 4000; i++) b.append("line ").append(i).append("\n");
        assertTrue(Snapshot.builder("a", "t").out(b.toString()).build().body().startsWith("line "));
    }
}
