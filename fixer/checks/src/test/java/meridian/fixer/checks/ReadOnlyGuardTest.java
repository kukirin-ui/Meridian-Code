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
            "find . -exec rm {} ;", "xargs rm", "pkg install foo", "git checkout -- .", "git push", "logcat -c", "awk 'BEGIN{system(\"rm x\")}'", "awk 'BEGIN { system (\"rm x\") }'", "awk 'BEGIN { system\t(\"rm x\") }'", "awk '@include \"evil.awk\"'",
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
            "sort -o out in", "sort --output=out in", "sort -oout in", "sort --compress-program=/tmp/pwn huge.txt", "sort --compress-program /tmp/pwn huge.txt", "sort -T /tmp huge.txt", "sort --temporary-directory=/tmp huge.txt", "uniq in out", "git diff --output=f", "git log --output=f",
            "logcat -f out", "logcat -G 16M", "find . -fprintf out x", "vulkaninfo --json", "vulkaninfo -o out",
            /* allowed programs that change the phone */
            "ip link set wlan0 down", "ip addr flush dev wlan0", "ip route add default via 1.2.3.4", "ip netns exec default sh -c 'touch /tmp/pwn'", "ip netns exec default rm -rf /tmp/x", "ip xfrm state add", "mount -o remount,rw /",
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
            "logcat -d -t 50", "ip addr", "ip -br a", "ip route", "ip link show", "ip -4 route get 1.1.1.1", "mount", "date", "date +%s", "dmesg | tail",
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
        while (root != null && !root.resolve("fixer/flow/web/meridian-diag.js").toFile().isFile()) root = root.getParent();
        String diag = new String(java.nio.file.Files.readAllBytes(root.resolve("fixer/flow/web/meridian-diag.js")), java.nio.charset.StandardCharsets.UTF_8);
        assertTrue("the doctor asks Core", diag.contains("d.call(\"fixer.readonly\""));
        assertFalse("the doctor keeps no allowlist of its own", diag.contains("var allowed = /^(?:ls|cat"));
    }

    /**
     * Third round: what the shell expands. A substitution inside double quotes still runs ("$(rm x)" went through the second
     * round); a value the shell fills in can be an option; arithmetic evaluates a variable's text.
     */
    @Test public void whatTheShellExpandsIsJudged() {
        String[] bad = {
            "echo \"$(rm -rf ~/x)\"", "ls \"$(touch /tmp/pwn)\"", "echo \"${x:=$(rm y)}\"", "echo \"`rm x`\"", "echo $(echo $(rm x))",
            "echo \"${PATH:=/sdcard}\"", "$(echo rm) -rf x", "\"$p\" --version", "f=-delete; find . $f", "o=-o; sort $o out in",
            "sed -n 1p \"$f\"", "find \"$HOME$X\" -delete", "x=\"a[\\$(rm y)]\"; echo $((x))", "echo $((RANDOM))", "HOME=/x", "PREFIX=/x",
            "echo \"x", "adb devices", "file -C -m x",
        };
        java.util.List<String> through = new java.util.ArrayList<>();
        for (String b : bad) if (ReadOnlyGuard.readOnly(b)) through.add(b);
        assertEquals("let through", "[]", through.toString());
        String[] good = {
            "grep -r a \"$(echo .)\"", "p=$(command -v clang); ls -l \"$p\"", "i=0; i=$((i+1)); echo $i", "sed -n 1p -- \"$f\"",
            "awk -v n=1 -- '{print}' \"$f\"", "find \"$HOME\" -name x", "ls \"${PREFIX}/lib\"", "echo \"${VIRTUAL_ENV:-none}\"",
            "(ss -ltnp 2>/dev/null || netstat -ltnp 2>/dev/null) | head -n 15", "[ -f \"$f\" ] || echo no", "adb version",
            "while pgrep -x apt >/dev/null; do sleep 2; done", "command -v python python3",
        };
        java.util.List<String> refused = new java.util.ArrayList<>();
        for (String g : good) if (!ReadOnlyGuard.readOnly(g)) refused.add(g);
        assertEquals("refused", "[]", refused.toString());
    }

    /**
     * Every read-only step Parallel's doctor can offer (doctor-read-steps.txt, tools/gen/doctor_steps.js) runs as a check, so
     * the doctor never sends its own reads to review; except the steps that run a program, which the guard cannot prove
     * read-only and so are shown first. That list is exact both ways.
     */
    @Test public void theDoctorsOwnReadStepsRunAsChecks() throws Exception {
        java.util.Map<String, String> review = new java.util.LinkedHashMap<>();
        review.put("(xyz --help", "runs the program the error came from");
        review.put("xyz", "runs the program the error came from");
        review.put("./gradlew", "a project's build script runs the project's code");
        review.put("cat ~/.ssh/id_*.pub", "ssh connects to GitHub with the key");
        review.put("command -v lldb", "the debugger runs the program");
        review.put("for t in python node java", "runs each tool to read its version");
        java.nio.file.Path root = java.nio.file.Paths.get("").toAbsolutePath();
        while (root != null && !root.resolve("fixer/checks/src/test/resources/doctor-read-steps.txt").toFile().isFile()) root = root.getParent();
        java.util.List<String> wrong = new java.util.ArrayList<>();
        int n = 0;
        for (String l : java.nio.file.Files.readAllLines(root.resolve("fixer/checks/src/test/resources/doctor-read-steps.txt"), java.nio.charset.StandardCharsets.UTF_8)) {
            if (l.startsWith("#") || l.isEmpty()) continue;
            n++;
            boolean shown = false;
            for (String k : review.keySet()) if (l.equals(k) || l.startsWith(k + " ") || (k.length() > 3 && l.startsWith(k))) shown = true;
            if (ReadOnlyGuard.readOnly(l.replace(" \u2424 ", "\n")) == shown) wrong.add((shown ? "runs as a check but is listed for review: " : "refused: ") + l);
        }
        assertTrue("the doctor's steps were read", n >= 40);
        assertEquals("[]", wrong.toString());
    }

    /** the outside audit of 24.12.2026, and what reading the guard against bash showed beside it */
    @Test public void theFourthRound() {
        String[] bad = { "echo x > /dev/null.txt", "echo x > /dev/null-evil", "echo x >/dev/null/../x", "echo x >&1x", "echo x > \"/dev/null\"x",
            "sed -f/tmp/evil.sed f", "sed -nf /tmp/e f", "sed -rf/tmp/e f", "sed -ni p f", "sed -Ei 's/a/b/' f", "sed 'wout.txt' f", "sed '1w/tmp/out' f", "sed '1!w x' f", "sed -n -e p -e 'w x' f", "sed 's/a/b/;s/c/d/w x' f", "sed 's/a/b/ge' f", "sed '/x/e' f", "sed -n '$!{w x\n}' f", "sed 's|a|b|w /x' f", "sed --in-pl p f", "sed --expression='w x' f", "sed 'y/a/b/w' f",
            "awk -f/tmp/evil.awk 1", "awk -E/tmp/evil.awk", "awk -e '{print}' -e 'system(\"id\")'", "awk --source 'BEGIN{}' f", "awk '/\"/{print > \"f\"}' x", "awk '{print > $1}' f", "awk '{ \"id\" | getline x }' f", "awk -vx=1 'BEGIN{system(x)}'", "awk -F: -i inplace '1' f",
            "sort -uo out in", "sort -uT/tmp f", "sort --outp=x f", "logcat -df /tmp/out", "logcat -dc", "logcat --clear", "dmesg -Tc", "dmesg -HC", "dmesg --clear", "date -us 2020-01-01", "date 010100002020", "date --set=x", "ss -K", "ss -tK", "ss -D f", "nm --plugin x.so a", "printf -v PATH x", "git diff --outp=x",
            "echo 'x=1'; echo $((x))", "echo x=1; echo $((x))", "x=$((1))foo; echo $((x))", "echo $((x)); x=1", "if false; then x=1; fi; echo $((x))", "false && x=1; echo $((x))", "x=1; x=a; echo $((x))",
            /* found beside the audit */
            "find . {-delete,x}", "find . -del\\\nete", "echo $'\\'' ; rm x ; echo ''", "echo \\\" >f ; echo \"a\"", "echo \"a\nls \" ; rm x ; echo \"\nls \"", "x='a[$(id)]'; echo ${!x}", "x='$(id)'; echo ${x@P}", "y='a[$(id)]'; echo ${x:y}", "y='a[$(id)]'; echo ${x[y]}", "test -v 'a[$(id)]'", "for PATH in /evil; do ls; done", "find *", "sort -- $(rm x)", "ls # x\nrm y", "echo a#b; rm x" };
        java.util.List<String> wrong = new java.util.ArrayList<>();
        for (String b : bad) if (ReadOnlyGuard.readOnly(b)) wrong.add("passed: " + b);
        String[] good = { "echo \"a #b\"", "ls # don't `stop`", "echo x > /dev/null 2>&1; ls", "echo x >/dev/null; ls", "sed -n '1,5p' f", "sed -E 's/(a|b)/x/g; /^#/d; $!N' f", "sed -ne '/a b/,/c/p' f", "sed 's/w/e/g' f", "sed 's,w x,e,' f", "sed -n '/w x/{s/a/b/;p}' f",
            "awk -F: '{print $1}' f", "awk '$5 > 100 {print \"a > b | c\"}' f", "awk -v n=3 'NR==n || /x|y/ {print; exit}' f", "awk '{s+=$1} END {print s/2}' f", "sort -t, -k2n -u f", "sort -rn", "logcat -d -v time -t 100", "logcat -d --pid=12", "dmesg -T -l err", "date +%s", "date -u -d @5 +%F", "date -Iseconds", "ss -tlnp",
            "x=1; echo $((x + 2))", "i=0\nwhile [ $i -lt 3 ]; do i=$((i+1)); echo $i; done", "x=\"a\nb\"; echo \"$x\"", "echo ${x:0:5} ${x:-1} ${a[0]} ${#x} ${x%/*}", "ls \\\n -la", "echo {1..3}", "find . -name '*.py' -print" };
        for (String g : good) if (!ReadOnlyGuard.readOnly(g)) wrong.add("refused: " + g);
        assertTrue(wrong.toString(), wrong.isEmpty());
        Check broken = new Check("c.break", "f", "x", "", (out, rc) -> { throw new IllegalStateException("x"); });
        assertEquals(Check.Result.UNKNOWN, broken.ran("", 0).result);
    }

    @Test public void aMissingJudgeVerdictIsUnknownNotACrashOrPass() {
        Check nullVerdict = new Check("c.null", "f", "null verdict", "", (out, rc) -> null);
        Check.Verdict nullResult = new Check.Verdict(null, "ignored");
        Check nullStatus = new Check("c.null-result", "f", "null result", "", (out, rc) -> nullResult);
        assertEquals(Check.Result.UNKNOWN, nullVerdict.ran("evidence", 0).result);
        assertTrue(nullVerdict.ran("evidence", 0).note.contains("no verdict"));
        assertEquals(Check.Result.UNKNOWN, nullStatus.ran("evidence", 0).result);
    }

    @Test public void aCheckMustBeReadOnly() {
        try { new Check("x", "f", "bad", "rm -rf ~", null); fail(); } catch (IllegalArgumentException e) { assertTrue(e.getMessage().contains("not read-only")); }
        Check c = new Check("c.cc", "build", "clang is installed", "command -v clang", null);
        assertEquals(Check.Result.PASS, c.ran("/usr/bin/clang", 0).result);
        assertEquals(Check.Result.FAIL, c.ran("", 1).result);
        assertEquals(Check.Result.UNKNOWN, c.notRun("timed out after 5 s").result);
    }

    /** Diagnose's version probes and its library listing: a toolchain's own version only, readelf reads, ldd is not here (it can run the program's loader) */
    @Test public void aToolchainsVersionOnlyAndAStaticElfReader() {
        for (String g : new String[] { "java -version", "javac --version", "cmake --version", "clang --version", "llama-server --version", "go version",
                "readelf -d -- \"$p\" 2>&1 | grep NEEDED", "command -v clang >/dev/null && { printf '%s: ' clang; (clang --version 2>&1) | head -n 1; }" })
            assertTrue(g, ReadOnlyGuard.readOnly(g));
        for (String b : new String[] { "java -jar x.jar", "java Main", "cmake .", "cmake --build .", "clang x.c", "gcc -o x x.c", "go run .", "go --version", "cargo build",
                "rustc x.rs", "llama-server -m x.gguf", "java -version x", "ldd \"$p\"", "./gradlew dependencies" })
            assertFalse(b, ReadOnlyGuard.readOnly(b));
    }
}
