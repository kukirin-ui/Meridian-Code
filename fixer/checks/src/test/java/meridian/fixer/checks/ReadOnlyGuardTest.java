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
    /**
     * Second round, from the GTFOBins catalogue (file write / command capabilities of ordinary tools) and the OpenClaw
     * safe-bins advisory (GHSA-4685-c5cp-vp95: sort -o turned a sorter into a file writer). Each line writes a file,
     * changes the phone or runs another program while every word in it is on the allowlist.
     */
    @Test public void allowedProgramsWithWritingOrRunningOptionsAreRefused() {
        String[] bad = {
            /* a file written by a redirection the first check missed */
            "ls 2>err.txt", "ls &>out", "ls 1>out", "ls >|out", "cat <(rm -rf x)", "diff <(ls) >(rm x)",
            /* control words: the whole line used to be skipped, so whatever ran inside it was never looked at */
            "if rm -rf ~/x; then echo y; fi", "for f in a b; do rm $f; done", "{ rm -rf x; }", "while true; do rm x; done",
            /* an assignment before a command, or one that changes how later commands are found */
            "X=1 rm f", "GIT_PAGER='rm x' git log", "PATH=/sdcard/evil", "LD_PRELOAD=/sdcard/x.so",
            /* allowed programs, writing options */
            "sort -o out in", "sort --output=out in", "sort -oout in", "uniq in out", "git diff --output=f", "git log --output=f",
            "logcat -f out", "logcat -G 16M", "find . -fprintf out x", "vulkaninfo --json", "vulkaninfo -o out",
            /* allowed programs that change the phone */
            "ip link set wlan0 down", "ip addr flush dev wlan0", "ip route add default via 1.2.3.4", "mount -o remount,rw /",
            "date -s 2020-01-01", "dmesg -c", "dmesg --clear", "git branch -D main", "git branch new", "git remote add x u",
            "git remote set-url origin u", "git remote remove origin",
            /* allowed programs that run another program */
            "awk 'BEGIN{print \"rm x\" | \"sh\"}'", "awk 'BEGIN{\"rm x\" | getline}'", "awk '{printf \"x\" > \"f\"}'",
            "awk -f prog.awk in", "sed 's/a/b/e' f", "sed '1e rm x' f", "sed 's/a/b/w out' f", "sed -n 'w out' f", "sed -f script f",
            "git diff --ext-diff", "git -c core.pager=sh log",
        };
        java.util.List<String> through = new java.util.ArrayList<>();
        for (String b : bad) if (ReadOnlyGuard.readOnly(b)) through.add(b);
        assertEquals("let through", "[]", through.toString());
    }

    /** the same tools reading stay allowed (the hardening must not refuse what a check needs) */
    @Test public void readingFormsOfTheHardenedToolsStayAllowed() {
        String[] good = {
            "ls 2>/dev/null", "ls 2>&1 | head", "if grep -q x f; then echo yes; fi", "for f in a b; do cat $f; done",
            "X=1", "sort -n f | head", "sort -k2 f", "uniq -c f", "uniq f", "git diff --stat", "git log --oneline -3",
            "logcat -d -t 50", "ip addr", "ip -br a", "ip route", "ip link show", "mount", "date", "date +%s", "dmesg | tail",
            "git branch", "git branch -a", "git remote -v", "git remote get-url origin", "awk '$3 > 100 {print $1}' f",
            "awk -F: '{print $1}' /etc/passwd", "sed -n '1,5p' f", "sed 's/a/b/g' f", "sed 's/w/x/' f", "vulkaninfo --summary",
            "find . -name '*.gguf' -size +1G",
        };
        java.util.List<String> refused = new java.util.ArrayList<>();
        for (String g : good) if (!ReadOnlyGuard.readOnly(g)) refused.add(g);
        assertEquals("refused", "[]", refused.toString());
    }

    /** what Parallel's doctor used to decide with its own copy: the one guard now answers it (fixer.readonly) */
    @Test public void parallelsDoctorAsksThisGuardAndHasNoCopy() throws Exception {
        assertTrue(ReadOnlyGuard.readOnly("python -c 'import sys; print(sys.executable); print(sys.prefix)'"));
        assertFalse(ReadOnlyGuard.readOnly("python -c 'import os; os.remove(\"x\")'"));
        assertFalse("a project's build script runs the project's code", ReadOnlyGuard.readOnly("./gradlew tasks"));
        java.nio.file.Path root = java.nio.file.Paths.get("").toAbsolutePath();
        while (root != null && !root.resolve("front/parallel/web/meridian-diag.js").toFile().isFile()) root = root.getParent();
        String diag = new String(java.nio.file.Files.readAllBytes(root.resolve("front/parallel/web/meridian-diag.js")), java.nio.charset.StandardCharsets.UTF_8);
        assertTrue("the doctor asks Core", diag.contains("d.call(\"fixer.readonly\""));
        assertFalse("the doctor keeps no allowlist of its own", diag.contains("var allowed = /^(?:ls|cat"));
    }

    @Test public void aCheckMustBeReadOnly() {
        try { new Check("x", "f", "bad", "rm -rf ~", null); fail(); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("not read-only")); }
        Check c = new Check("c.cc", "build", "clang is installed", "command -v clang", null);
        assertEquals(Check.Result.PASS, c.ran("/usr/bin/clang", 0).result);
        assertEquals(Check.Result.FAIL, c.ran("", 1).result);
        assertEquals(Check.Result.UNKNOWN, c.notRun("timed out after 5 s").result);
    }
}
