package meridian.os.folderguard;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * Every folder holds only what its rules allow. Walks a tree (the phone's ~/.meridian, or any other) and reports what is
 * missing and what does not belong. It reports; it never moves or deletes anything.
 *
 * A rule is for every folder whose path (relative to the root, "" for the root itself) matches its pattern:
 *   required   names that must be there
 *   allowed    names that may be there (a name may be a pattern: "*" one name, "*.log" any name ending in .log)
 *   open       anything may be there (the folder belongs to one station, which keeps its own order)
 * A folder no rule matches is not looked into.
 *
 * Where the files live is a port (Tree): the disk on the phone, a map in tests.
 */
public final class FolderGuard {
    /** what the guard can see of a tree */
    public interface Tree {
        /** the names in a folder, or null when the path is not a folder */
        List<String> list(String path);
    }

    public enum Problem { MISSING, NOT_ALLOWED }
    public static final class Finding {
        public final String path, name; public final Problem problem; public final String rule;
        Finding(String path, String name, Problem problem, String rule) { this.path = path; this.name = name; this.problem = problem; this.rule = rule; }
        @Override public String toString() { return problem + " " + (path.isEmpty() ? "" : path + "/") + name + " (" + rule + ")"; }
    }

    public static final class Rule {
        final String id; final Pattern where; final Set<String> required; final List<Pattern> allowed; final boolean open;
        Rule(String id, String where, Set<String> required, List<String> allowed, boolean open) {
            this.id = id; this.where = Pattern.compile(glob(where)); this.required = new TreeSet<>(required); this.open = open;
            List<Pattern> a = new ArrayList<>(); for (String s : allowed) a.add(Pattern.compile(glob(s))); for (String s : required) a.add(Pattern.compile(glob(s)));
            this.allowed = a;
        }
        boolean allows(String name) { for (Pattern p : allowed) if (p.matcher(name).matches()) return true; return false; }
    }

    private final Map<String, Rule> rules = new LinkedHashMap<>();

    /** a folder that may hold only these names, and must hold the required ones */
    public FolderGuard rule(String id, String where, List<String> required, List<String> allowed) {
        rules.put(id, new Rule(id, where, new TreeSet<>(required), allowed, false)); return this;
    }
    /** a folder that must hold the required names and may hold anything else */
    public FolderGuard open(String id, String where, List<String> required) {
        rules.put(id, new Rule(id, where, new TreeSet<>(required), List.of(), true)); return this;
    }

    /** walks the tree from its root; findings in path order */
    public List<Finding> check(Tree tree) {
        List<Finding> out = new ArrayList<>();
        walk(tree, "", out);
        return Collections.unmodifiableList(out);
    }

    private void walk(Tree tree, String path, List<Finding> out) {
        List<String> names = tree.list(path);
        if (names == null) return;
        Rule r = null;
        for (Rule x : rules.values()) if (x.where.matcher(path).matches()) { r = x; break; }
        if (r == null) return;
        List<String> sorted = new ArrayList<>(names); Collections.sort(sorted);
        for (String need : r.required) if (!sorted.contains(need)) out.add(new Finding(path, need, Problem.MISSING, r.id));
        for (String n : sorted) {
            if (!r.open && !r.allows(n)) { out.add(new Finding(path, n, Problem.NOT_ALLOWED, r.id)); continue; }
            if (!r.open) walk(tree, path.isEmpty() ? n : path + "/" + n, out);
        }
    }

    /**
     * The phone's ~/.meridian as the new build lays it out: config, data, state, cache, run and releases each hold one
     * folder per station (area-id), keys holds the keys only Core reads; a station's own folder is its own business.
     */
    public static FolderGuard phone(Set<String> stations) {
        List<String> st = new ArrayList<>(stations);
        FolderGuard g = new FolderGuard()
            .rule("root", "", List.of("config", "data", "state", "cache", "run", "keys", "releases"), List.of())
            .rule("keys", "keys", List.of(), List.of("*.key", "*.env"))
            .rule("releases", "releases", List.of(), List.of("[0-9]*", "current"));
        for (String place : Arrays.asList("config", "data", "state", "cache", "run")) g.rule(place, place, List.of(), st);
        g.open("station", "{config,data,state,cache,run}/*", List.of());
        g.open("release", "releases/*", List.of());
        return g;
    }

    /** the disk */
    public static Tree disk(File root) {
        return path -> {
            File f = path.isEmpty() ? root : new File(root, path);
            String[] n = f.isDirectory() ? f.list() : null;
            return n == null ? null : Arrays.asList(n);
        };
    }

    /** * one name, ? one character, [..] a class, {a,b} either; nothing crosses a "/" */
    static String glob(String g) {
        StringBuilder o = new StringBuilder();
        for (int i = 0; i < g.length(); i++) {
            char c = g.charAt(i);
            if (c == '*') o.append("[^/]*");
            else if (c == '?') o.append("[^/]");
            else if (c == '[') { int j = g.indexOf(']', i); o.append(g, i, j + 1); i = j; }
            else if (c == '{') {
                int j = g.indexOf('}', i); List<String> alts = new ArrayList<>();
                for (String a : g.substring(i + 1, j).split(",")) alts.add(glob(a));
                o.append("(?:").append(String.join("|", alts)).append(')'); i = j;
            }
            else o.append(Pattern.quote(String.valueOf(c)));
        }
        return o.toString();
    }
}
