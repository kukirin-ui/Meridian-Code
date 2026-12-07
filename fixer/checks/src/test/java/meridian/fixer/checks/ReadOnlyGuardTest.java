package meridian.fixer.checks;

import static org.junit.Assert.*;
import org.junit.Test;

public class ReadOnlyGuardTest {
    @Test public void readsPass() {
        assertTrue(ReadOnlyGuard.readOnly("command -v clang || echo 'not on PATH'"));
        assertTrue(ReadOnlyGuard.readOnly("dpkg --audit | head -n 5\ndf -h \"$HOME\" | tail -n 1"));
        assertTrue(ReadOnlyGuard.readOnly("ls -la ~/models 2>&1 | grep -c gguf"));
        assertTrue(ReadOnlyGuard.readOnly("git status && git log -1"));
        assertTrue(ReadOnlyGuard.readOnly("find . -name '*.h' | head"));
        assertTrue(ReadOnlyGuard.readOnly("echo hi > /dev/null"));
    }
    @Test public void writesAndHiddenProgramsAreRefused() {
        String[] bad = { "rm -rf ~/x", "\\rm -rf ~/x", "/system/bin/rm -rf x", "env rm -rf x", "command rm x", "busybox rm x",
            "sed -i 's/a/b/' f", "echo x > ~/.bashrc", "cat a >> b", "ls | tee out", "echo $(rm x)", "echo `rm x`", "find . -delete",
            "find . -exec rm {} ;", "xargs rm", "pkg install foo", "git checkout -- .", "git push", "logcat -c", "awk 'BEGIN{system(\"rm x\")}'",
            "python -c 'import shutil'", "npm install x", "sleep 100 &", "cp /dev/null f", "dd if=/dev/zero of=f" };
        for (String b : bad) assertFalse(b, ReadOnlyGuard.readOnly(b));
    }
    @Test public void aCheckMustBeReadOnly() {
        try { new Check("x", "f", "bad", "rm -rf ~", null); fail(); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("not read-only")); }
        Check c = new Check("c.cc", "build", "clang is installed", "command -v clang", null);
        assertEquals(Check.Result.PASS, c.ran("/usr/bin/clang", 0).result);
        assertEquals(Check.Result.FAIL, c.ran("", 1).result);
        assertEquals(Check.Result.UNKNOWN, c.notRun("timed out after 5 s").result);
    }
}
