package meridian.os.folderguard;

import static org.junit.Assert.*;

import java.io.File;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.Test;

public class FolderGuardTest {
    /** a tree in memory: every path with its names; a path not listed is a file */
    static FolderGuard.Tree tree(String... lines) {
        Map<String, List<String>> m = new HashMap<>();
        for (String l : lines) {
            String[] parts = l.split("/"); String path = "";
            m.putIfAbsent("", new ArrayList<>());
            for (int i = 0; i < parts.length; i++) {
                List<String> here = m.computeIfAbsent(path, k -> new ArrayList<>());
                if (!here.contains(parts[i])) here.add(parts[i]);
                path = path.isEmpty() ? parts[i] : path + "/" + parts[i];
                if (i < parts.length - 1 || l.endsWith("/")) m.computeIfAbsent(path, k -> new ArrayList<>());
            }
        }
        return m::get;
    }

    static List<String> show(List<FolderGuard.Finding> f) { List<String> o = new ArrayList<>(); for (FolderGuard.Finding x : f) o.add(x.toString()); return o; }

    static final Set<String> STATIONS = Set.of("core-ledger", "engine-router");

    @Test public void aTidyPhoneHasNothingToReport() {
        FolderGuard.Tree t = tree("config/core-ledger/limits.json", "data/core-ledger/trust.db", "state/engine-router/router.log",
            "cache/engine-router/", "run/engine-router/pid", "keys/core.key", "releases/12/apk", "releases/current");
        assertEquals(List.of(), show(FolderGuard.phone(STATIONS).check(t)));
    }

    @Test public void theOldLooseFilesAreFound() {
        /* the old apps kept everything straight in ~/.meridian */
        FolderGuard.Tree t = tree("config/", "data/", "state/", "cache/", "run/", "keys/keys.env", "releases/",
            "live.log", "ports/8080/start.sh", "data/core-ledger/trust.db", "data/stranger/x", "keys/notes.txt");
        assertEquals(List.of(
            "NOT_ALLOWED data/stranger (data)",
            "NOT_ALLOWED keys/notes.txt (keys)",
            "NOT_ALLOWED live.log (root)",
            "NOT_ALLOWED ports (root)"), show(FolderGuard.phone(STATIONS).check(t)));
    }

    @Test public void whatIsMissingIsFound() {
        FolderGuard.Tree t = tree("config/", "data/", "keys/");
        assertEquals(List.of("MISSING cache (root)", "MISSING releases (root)", "MISSING run (root)", "MISSING state (root)"),
            show(FolderGuard.phone(STATIONS).check(t)));
    }

    @Test public void aStationsOwnFolderIsItsOwnBusiness() {
        FolderGuard.Tree t = tree("config/", "data/core-ledger/anything/deep/at/all.bin", "state/", "cache/", "run/", "keys/", "releases/");
        assertEquals(List.of(), show(FolderGuard.phone(STATIONS).check(t)));
    }

    @Test public void onDiskToo() throws Exception {
        File root = Files.createTempDirectory("guard").toFile();
        for (String d : new String[] { "config", "data", "state", "cache", "run", "keys", "releases", "data/core-ledger" }) assertTrue(new File(root, d).mkdirs());
        assertTrue(new File(root, "live.log").createNewFile());
        assertEquals(List.of("NOT_ALLOWED live.log (root)"), show(FolderGuard.phone(STATIONS).check(FolderGuard.disk(root))));
        assertTrue("the guard never deletes", new File(root, "live.log").exists());
    }

    @Test public void globs() {
        assertTrue("a.log".matches(FolderGuard.glob("*.log")));
        assertFalse("x/a.log".matches(FolderGuard.glob("*.log")));
        assertTrue("12".matches(FolderGuard.glob("[0-9]*")));
        assertTrue("cache/x".matches(FolderGuard.glob("{config,cache}/*")));
        assertFalse("pool/x".matches(FolderGuard.glob("{config,cache}/*")));
    }
}
