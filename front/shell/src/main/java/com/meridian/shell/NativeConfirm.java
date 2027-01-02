package com.meridian.shell;

import java.io.File;
import java.io.IOException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

import meridian.kernel.json.Json;

/**
 * The family's one native confirm (docs/history/reviews/APPS-REVIEW.md): the only place that decides ALLOW, DENY or CONFIRM for
 * what a page asks the native layer to do, and the only place that keeps what the owner allowed.
 * <p>
 * Plain Java, so the JVM tests run this class itself. Android shows the question through an {@link Asker} (ConfirmDialog
 * in src/android: a dialog and nothing else, no rules of its own). Every app's bridge asks this class before it acts:
 * Core's dispatcher ({@link #coreBridge}), Parallel's and Chat's Termux jobs ({@link #job}), NullCloud's writes and Termux
 * calls ({@link #write}, {@link #job}).
 * <ul>
 *   <li>ALLOW: the rules allow it here and now. DENY: the method, an argument, the identity or the scope is not allowed.
 *   CONFIRM: known and allowed, but only once the owner taps Allow in a native dialog.</li>
 *   <li>A tap may also open a 10-minute window, for that scope only (core.ports, termux.job ...): a confirm for one
 *   privileged operation never allows an unrelated one. {@link #clear} closes every window (the app went to the
 *   background); {@link #revoke} closes one.</li>
 *   <li>Parallel's run grant ({@link #beginRun}): one tap lets the Auto feed that the owner just started run its fixed
 *   Sandbox job shapes, without asking, for at most 10 hours or until it stops ({@link #endRun}). It lives only in this
 *   object (a restart forgets it), its id is made here, and no page argument can create, extend or claim it.</li>
 * </ul>
 * A page can never pass an identity: Core's own work (Self-Test's qa.* through Elevation.runOp, WorkService's jobs, the
 * Caretaker) never goes through a bridge, so it needs no exception here, and a bridge argument that is not in the
 * method's schema (such as "caller") is refused.
 */
public final class NativeConfirm {
    public enum Decision { ALLOW, DENY, CONFIRM }
    /** what the owner answered: no (or no answer in time), yes once, yes and keep it open for 10 minutes, yes but wait for Wi-Fi */
    public enum Answer { NO, YES, YES_WINDOW, WAIT }

    /** A decision, the scope a confirm and its window belong to, and why. */
    public static final class Verdict {
        public final Decision decision; public final String scope, why;
        Verdict(Decision d, String scope, String why) { this.decision = d; this.scope = scope; this.why = why; }
        @Override public String toString() { return decision + (scope.isEmpty() ? "" : " " + scope) + (why.isEmpty() ? "" : ": " + why); }
    }
    public static final String CONNECTION_CHECK = "echo MERIDIAN_TERMUX_OK";
    static Verdict allow(String why) { return new Verdict(Decision.ALLOW, "", why); }
    static Verdict deny(String why) { return new Verdict(Decision.DENY, "", why); }
    static Verdict confirm(String scope, String why) { return new Verdict(Decision.CONFIRM, scope, why); }

    /** Shows one question and waits for the owner. offerWindow: the dialog offers "for 10 minutes". No answer in time: NO. */
    public interface Asker {
        Answer ask(String title, String message, boolean offerWindow);
        /** a download on mobile data: YES (use it), WAIT (for Wi-Fi) or NO. An Asker without that question never says yes to the data */
        default Answer askMobile(String title, String message) { return ask(title, message, false) == Answer.NO ? Answer.NO : Answer.WAIT; }
    }
    public interface Clock { long now(); }

    public static final long WINDOW_MS = 10 * 60_000L, RUN_MAX_MS = 10 * 3_600_000L;

    private final Asker asker; private final Clock clock;
    private final Map<String, Long> windows = new HashMap<>();
    private final ReentrantLock dialog = new ReentrantLock(true);   /* one question at a time, in the order they came */
    private final SecureRandom random = new SecureRandom();
    private String runId = ""; private long runUntil = 0;

    public NativeConfirm(Asker asker, Clock clock) { this.asker = asker; this.clock = clock; }

    /* ------------------------------------------------------------------ the gate */

    /**
     * true when the action may go on: ALLOW goes on, DENY never does, CONFIRM goes on when its scope's window is open or
     * the owner taps Allow now. Requests that arrive together wait for one another: the second sees the window the first
     * opened instead of asking again.
     */
    public boolean pass(Verdict v, String title, String message) { return pass(v, title, message, true); }
    /** window false: each call is asked about, and the question offers no 10 minutes */
    private boolean pass(Verdict v, String title, String message, boolean window) {
        if (v == null || v.decision == Decision.DENY) return false;
        if (v.decision == Decision.ALLOW) return true;
        if (window && windowOpen(v.scope)) return true;
        dialog.lock();
        try {
            if (window && windowOpen(v.scope)) return true;
            Answer a = asker.ask(title, message, window);
            if (window && a == Answer.YES_WINDOW) synchronized (this) { windows.put(v.scope, clock.now() + WINDOW_MS); }
            return a == Answer.YES || a == Answer.YES_WINDOW;
        } finally { dialog.unlock(); }
    }
    /**
     * Core's bridge gate: validates method and arguments through {@link #coreBridge} before any window check (DENY
     * never uses or opens a window), then asks with a title and message that name the user's action. Every tap on
     * Core's page is one bridge call (Install everything missing is one setup.run), so one Allow covers exactly that
     * call; only the owner's ticked 10-minute box ({@link #WINDOW_MS}) lets later calls in the same scope pass without
     * asking. A plain Allow opens no window: page script cannot ride on a tap to make other calls in the scope.
     */
    public boolean passCore(String method, String argsJson) { return passCore(method, argsJson, ""); }
    /** what: the words of the thing itself, which only Core knows (what an outside agent wants); "" when the method says it all.
     *  Online access never opens a window: ten minutes would let page script allow whatever the agent sends next */
    public boolean passCore(String method, String argsJson, String what) {
        Verdict v = coreBridge(method, argsJson);
        String m = coreMessage(v.scope, method);
        if (what == null || what.isEmpty()) what = values(argsJson);
        return pass(v, coreTitle(v.scope), what == null || what.isEmpty() ? m : m + "\n\n" + what, !"core.online".equals(v.scope));
    }
    /** the same gate for a call that would download on mobile data: one question asks both, whether and on which network. It is
     *  asked each time (an open 10-minute window is not a yes to the data) and opens no window */
    public Answer passCoreOnMobile(String method, String argsJson, String cost) {
        Verdict v = coreBridge(method, argsJson);
        if (v == null || v.decision == Decision.DENY) return Answer.NO;
        dialog.lock();
        try { return asker.askMobile(coreTitle(v.scope), coreMessage(v.scope, method) + "\n\n" + cost); }
        finally { dialog.unlock(); }
    }
    /** what the call was given (a path, a link, a value), so that the owner allows this one and not any of its kind */
    public static String values(String json) {
        if (json == null || json.trim().isEmpty()) return "";
        try {
            Object o = Json.parse(json); if (!(o instanceof Map)) return "";
            StringBuilder b = new StringBuilder();
            for (Map.Entry<?, ?> e : ((Map<?, ?>) o).entrySet()) {
                if (e.getValue() == null || "".equals(e.getValue())) continue;
                String s = e.getValue() instanceof String ? (String) e.getValue() : Json.json(e.getValue());
                if (b.length() > 0) b.append('\n');
                b.append(e.getKey()).append(": ").append(plain(s.length() > 600 ? s.substring(0, 600) + "…" : s));
            }
            return b.toString();
        } catch (RuntimeException e) { return ""; }
    }
    /** a sign that does not show, or turns the line around, as its number */
    public static String plain(String s) {
        StringBuilder b = new StringBuilder();
        s.codePoints().forEach(c -> { int t = Character.getType(c); if (c != '\n' && c != '\t' && (t == Character.CONTROL || t == Character.FORMAT)) b.append(String.format("[U+%04X]", c)); else b.appendCodePoint(c); });
        return b.toString();
    }
    public static String coreTitle(String scope) {
        if ("core.setup".equals(scope)) return "Allow Core setup?";
        if ("core.ports".equals(scope)) return "Allow model port changes?";
        if ("core.elevation".equals(scope)) return "Allow Core elevation?";
        if ("core.care".equals(scope)) return "Allow Core care changes?";
        if ("core.data".equals(scope)) return "Allow theme publish?";
        if ("core.voice".equals(scope)) return "Allow Aurora's change?";
        if ("core.selftest".equals(scope)) return "Allow Core self-test?";
        if ("core.google".equals(scope)) return "Google";
        if ("core.online".equals(scope)) return "Online access";
        return "Allow Core action?";
    }
    public static String coreMessage(String scope, String method) {
        String m = method == null ? "" : method;
        if ("core.setup".equals(scope)) return "Run setup and install or manage packages/tools (" + m + ").";
        if ("core.ports".equals(scope)) return "Start, stop, download or configure model ports (" + m + ").";
        if ("core.elevation".equals(scope)) return "Connect the helper or change Workstation mode (" + m + ").";
        if ("core.care".equals(scope)) return "Run maintenance, repairs or care/network settings (" + m + ").";
        if ("core.data".equals(scope)) return "Publish the suite theme to Meridian apps (" + m + ").";
        if ("core.voice".equals(scope)) return m.endsWith("op=switch") ? "Switch a part of Meridian on or off, as you told Aurora." : "Download, remove, approve or reset Aurora voice models (" + m + ").";
        if ("core.selftest".equals(scope)) return "Run Core self-test diagnostics (" + m + ").";
        if ("google.rule".equals(m)) return "Change what Google may do on this phone?";
        if ("online.on".equals(m)) return "Open the gate, so that an agent outside this phone can sign in and use Meridian's tools?";
        if ("online.allow".equals(m)) return "Allow what an agent outside this phone asks for?";
        return m;
    }
    /** a confirm in one scope (the older call: Deck's and the apps' own) */
    public boolean ask(String scope, String title, String message) { return pass(confirm(scope, ""), title, message); }

    public synchronized boolean windowOpen(String scope) { Long u = windows.get(scope); return u != null && clock.now() < u; }
    /** every window closes (the app went to the background); the run grant stays until its job stops or it runs out */
    public synchronized void clear() { windows.clear(); }
    public synchronized void revoke(String scope) { windows.remove(scope); }

    /* ------------------------------------------------------------------ Parallel's run grant */

    /**
     * The owner starts the Auto feed while Core is absent: one native question, and on Allow its fixed Sandbox job shapes
     * run without asking until {@link #endRun} or for RUN_MAX_MS. Returns the run's id ("" when not allowed). A second
     * call while a run is granted asks again and replaces it; nothing a page passes can make or extend a grant.
     */
    public String beginRun(String title, String message) {
        dialog.lock();
        try {
            Answer a = asker.ask(title, message, false);
            if (a != Answer.YES && a != Answer.YES_WINDOW) return "";
            byte[] b = new byte[12]; random.nextBytes(b);
            StringBuilder id = new StringBuilder("run-");
            for (byte x : b) id.append(String.format("%02x", x & 0xff));
            synchronized (this) { runId = id.toString(); runUntil = clock.now() + RUN_MAX_MS; }
            return runId;
        } finally { dialog.unlock(); }
    }
    public synchronized void endRun() { runId = ""; runUntil = 0; }
    public synchronized boolean runOn() { return !runId.isEmpty() && clock.now() < runUntil; }

    /* ------------------------------------------------------------------ Termux jobs (Parallel, Chat, NullCloud) */

    static final String H = "(?:\\$HOME|/data/data/com\\.termux/files/home)";
    static final String B64 = "[A-Za-z0-9+/=]*", ID = "[A-Za-z0-9_-]{1,64}";
    /** the Sandbox's and the overnight Coder's own job shapes (fixer/sandbox meridian-sandbox.js, agent/coder,
     *  fixer/autofeed coderFix): every line must be one of these, nothing else */
    /** one file of a Coder project: the folder made is the file's own, and the path is relative, so it stays under the folder of
     *  the cd before it (job() asks for that line); an absolute path wrote over run.sh or ~/.bashrc without a question */
    private static final Pattern PUT = Pattern.compile("mkdir -p \"\\$\\(dirname \"([A-Za-z0-9_.-][A-Za-z0-9_./-]{0,199})\"\\)\" && printf %s '" + B64 + "' \\| base64 -d > \"\\1\"");
    private static final Pattern CODER_CD = Pattern.compile("mkdir -p \"(" + H + "/meridian-sandbox/coder/" + ID + ")\" && cd \"\\1\" \\|\\| exit 3");
    static final List<Pattern> RUN_LINES = Arrays.asList(
        Pattern.compile("d=\"" + H + "/meridian-sandbox/gen/run-" + ID + "/in\""),
        Pattern.compile("mkdir -p \"\\$d\" \\|\\| exit 3"),
        Pattern.compile("(?:printf %s '" + B64 + "' > \"\\$d/\\d{1,4}\\.path\" && : > \"\\$d/\\d{1,4}\\.data\"(?: && )?)?(?:printf %s '" + B64 + "' >> \"\\$d/\\d{1,4}\\.data\")?(?: \\|\\| exit 3)?"),
        Pattern.compile("echo __MSB[A-Za-z0-9]{1,40}_UP\\d{1,4}__"),
        Pattern.compile("sh \"" + H + "/\\.meridian/sandbox/run\\.sh\"(?: [A-Za-z0-9_.=-]{1,80}){0,12}(?: 2>/dev/null)?(?:; rm -rf \"" + H + "/meridian-sandbox/gen/run-" + ID + "\")?"),
        CODER_CD,
        PUT,
        Pattern.compile("rm -rf \"" + H + "/meridian-sandbox/coder/" + ID + "\""),
        Pattern.compile("cat ~/\\.meridian/cache/agent-coder/version 2>/dev/null; test -f ~/\\.meridian/cache/agent-coder/coder\\.py && echo HAVE"),
        Pattern.compile("python3 ~/\\.meridian/cache/agent-coder/coder\\.py [a-z]{2,12} '" + B64 + "' 2>&1"));

    /**
     * A Termux job a page asks for. ALLOW only inside a granted run and only when every line is one of the run's fixed
     * shapes (a coder.py call only on a project under ~/meridian-sandbox/coder); anything else, or no run, is CONFIRM
     * in scope termux.job. An empty or oversized command is DENY.
     */
    public Verdict job(String cmd) {
        if (cmd == null || cmd.trim().isEmpty() || cmd.length() > 200_000 || cmd.indexOf('\0') >= 0) return deny("an empty or oversized command");
        /* the connection check every app sends (mshell.js): one fixed echo that reads and changes nothing. Asking for it put
           "Run in Termux? echo MERIDIAN_TERMUX_OK" in front of the owner and left the status on "checking" until he
           answered (2026-12-21). Only this exact line passes; anything around it is judged as below. */
        if (CONNECTION_CHECK.equals(cmd.trim())) return allow("the connection check");
        if (!runOn()) return confirm("termux.job", "no granted run");
        boolean inProject = false;
        for (String line : cmd.split("\n")) {
            String l = line.trim();
            if (l.isEmpty()) continue;
            boolean known = false;
            for (Pattern p : RUN_LINES) if (p.matcher(l).matches()) { known = true; break; }
            if (!known) return confirm("termux.job", "a line outside the run's shapes");
            if (l.startsWith("python3 ~/.meridian/cache/agent-coder/coder.py ") && !coderOwnProject(l)) return confirm("termux.job", "a Coder call outside ~/meridian-sandbox/coder");
            if (l.contains("..")) return confirm("termux.job", "a path with ..");
            if (CODER_CD.matcher(l).matches()) inProject = true;
            if (!inProject && PUT.matcher(l).matches()) return confirm("termux.job", "a file outside a Coder project");
        }
        return allow("inside the granted run's shapes");
    }
    /** the coder.py call's JSON argument names a project root under ~/meridian-sandbox/coder/<id> */
    static boolean coderOwnProject(String line) {
        int a = line.indexOf('\''), b = line.lastIndexOf('\'');
        if (a < 0 || b <= a) return false;
        try {
            Object o = Json.parse(new String(java.util.Base64.getDecoder().decode(line.substring(a + 1, b)), java.nio.charset.StandardCharsets.UTF_8));
            Object root = o instanceof Map ? ((Map<?, ?>) o).get("root") : null;
            return root instanceof String && ((String) root).matches("~/meridian-sandbox/coder/" + ID);
        } catch (RuntimeException e) { return false; }
    }

    /* ------------------------------------------------------------------ file writes (NullCloud) */

    /**
     * Writing target from a page: ALLOW when its canonical path (symbolic links, "..", "." and repeated separators
     * resolved by the file system) lies inside one of ownRoots; CONFIRM (scope file.write) when it lies outside them;
     * DENY when the name itself tries to leave its folder or the path cannot be resolved. The writer then opens the very
     * path this decided on ({@link #canonical}), never the one the page sent.
     */
    public static Verdict write(List<File> ownRoots, File target) {
        if (target == null) return deny("no target");
        String raw = target.getPath();
        if (raw.isEmpty() || raw.indexOf('\0') >= 0) return deny("an empty path");
        for (String part : raw.split("[/\\\\]+")) if (part.equals("..")) return deny("a path that climbs out with ..");
        File real = canonical(target);
        if (real == null) return deny("the path cannot be resolved");
        for (File r : ownRoots) {
            File root = canonical(r);
            if (root != null && (real.getPath().equals(root.getPath()) || real.getPath().startsWith(root.getPath() + File.separator)))
                return allow("inside " + root.getPath());
        }
        return confirm("file.write", "outside the app's own folders");
    }
    /** the real path a write goes to; null when it cannot be resolved */
    public static File canonical(File f) {
        try { return f.getCanonicalFile(); } catch (IOException | SecurityException e) { return null; }
    }

    /** the text-only check kept for Chat's Deck (a Termux path it cannot resolve from here): Meridian's own folders */
    public static boolean ownPath(String p) {
        if (p == null) return false;
        p = p.trim();
        if (p.isEmpty() || p.indexOf('\n') >= 0 || p.indexOf(0) >= 0) return false;
        for (String part : p.split("/")) if (part.equals("..") || part.equals(".")) return false;
        if (p.contains("//") || !p.matches("(?:\\$HOME)?[^\\p{Cntrl}$`\\\\;&|<>'\"*?(){}]*")) return false;   /* a sign the shell reads is no plain path */
        String abs = p.startsWith("/") ? p : p.replace("$HOME", "/data/data/com.termux/files/home");
        return abs.equals("/data/data/com.termux/files/home/meridian-library")
            || abs.startsWith("/data/data/com.termux/files/home/meridian-library/")
            || abs.equals("/data/data/com.termux/files/home/.meridian")
            || abs.startsWith("/data/data/com.termux/files/home/.meridian/")
            || abs.equals("/data/data/com.termux/files/home/meridian-sandbox")
            || abs.startsWith("/data/data/com.termux/files/home/meridian-sandbox/")
            || abs.equals("/data/data/com.termux/files/home/meridian-vpn.conf");
    }

    /* ------------------------------------------------------------------ Core's dispatcher */

    enum T { STR, INT, BOOL, OBJ }
    static final class Arg {
        final String name; final T type; final boolean required; final long min, max; final Pattern ok; final Set<String> oneOf;
        Arg(String name, T type, boolean required, long min, long max, Pattern ok, Set<String> oneOf) {
            this.name = name; this.type = type; this.required = required; this.min = min; this.max = max; this.ok = ok; this.oneOf = oneOf;
        }
    }
    static final class Method {
        final String name, scope; final Decision decision; final Map<String, Arg> args = new LinkedHashMap<>();
        /** an argument value that makes an otherwise allowed call a confirm: arg -> values */
        final Map<String, Set<String>> confirmWhen = new HashMap<>();
        /** an argument whose value, unless it is one of these, makes the call a confirm: arg -> values */
        final Map<String, Set<String>> confirmUnless = new HashMap<>();
        String confirmScope = "";
        Method(String name, Decision d, String scope) { this.name = name; this.decision = d; this.scope = scope; }
    }
    static Arg str(String n, int min, int max, String regex) { return new Arg(n, T.STR, false, min, max, regex == null ? null : Pattern.compile(regex), null); }
    static Arg oneOf(String n, String... v) { return new Arg(n, T.STR, false, 0, 40, null, new LinkedHashSet<>(Arrays.asList(v))); }
    static Arg num(String n, long min, long max) { return new Arg(n, T.INT, false, min, max, null, null); }
    static Arg bool(String n) { return new Arg(n, T.BOOL, false, 0, 0, null, null); }
    static Arg obj(String n) { return new Arg(n, T.OBJ, false, 0, 0, null, null); }
    static Arg need(Arg a) { return new Arg(a.name, a.type, true, a.min, a.max, a.ok, a.oneOf); }

    static final Map<String, Method> CORE = new LinkedHashMap<>();
    static final int MAX_ARGS_CHARS = 131_072;
    static final String IDS = "[A-Za-z0-9_.:-]{1,80}";
    private static Method m(String name, Arg... args) { return m(name, Decision.ALLOW, "", args); }
    private static Method c(String name, String scope, Arg... args) { return m(name, Decision.CONFIRM, scope, args); }
    private static Method m(String name, Decision d, String scope, Arg... args) {
        Method x = new Method(name, d, scope);
        for (Arg a : args) x.args.put(a.name, a);
        CORE.put(name, x);
        return x;
    }
    static {
        Arg port = need(num("port", 1024, 65535));
        /* reading: state Core already has, or a fixed read-only check whose command is Core's, never the page's */
        for (String r : new String[] { "health.state", "gov.state", "heat.state", "roster", "setup.state", "setup.check", "termux.connect", "selftest.state", "selftest.stop",
                "setup.permit", "termux.install.state", "diagnostics.run", "care.last", "learn.state", "survival", "net.probe",
                "net.hard.state", "platform.profile", "platform.ensure", "playbooks.state", "knowledge.state", "knowledge.pack",
                "ports.state", "ports.models", "ports.catalog", "ports.progress", "search.state", "ports.deep", "mode.list",
                "mode.state", "tlm.phone", "elev.state", "aurora.state", "core.info", "mirror.index", "theme.current", "wallpaper.colour" })
            m(r);
        m("board.state", bool("force"), str("owner", 0, 80, "[A-Za-z0-9_./-]*"));
        /* an engine's ask from Core's own page, and its stop: Core's desk judges it, and whatever it leads to asks the owner itself */
        m("ask.run", need(str("id", 1, 80, IDS)), need(str("body", 2, 120_000, null))); m("ask.stop", need(str("id", 1, 80, IDS)));
        m("ports.result", need(str("id", 1, 80, IDS)));
        /* Aurora on Core's own page: the few shared values she needs, and a model's answer by the name of a job (no address, no port) */
        m("kv.get", need(oneOf("ns", "auralis", "aurora", "chat", "port.tlm.work.core")), need(str("k", 1, 80, IDS)));
        m("kv.put", need(oneOf("ns", "auralis", "aurora")), need(oneOf("k", "name", "talk", "asked")), need(str("v", 0, 20_000, null)));
        m("model.start", need(str("id", 1, 80, IDS)), need(oneOf("job", "aurora", "chat")), oneOf("path", "", "/v1/chat/completions"), str("body", 0, 200_000, null), str("pick", 0, 5, "[0-9]*"), bool("route"), str("text", 0, 8_000, null));
        m("model.stop", need(str("id", 1, 80, IDS)));
        m("selftest.page", str("id", 0, 80, "[A-Za-z0-9_.:-]*"), bool("ok"), str("said", 0, 4000, null));   /* Self-Test's question to Core's own page, and its answer */
        m("knowledge.learned", oneOf("kind", "", "card", "skill", "ctx", "doc"), num("offset", 0, 100000000), num("limit", 1, 200));
        m("knowledge.export");   /* writes only Download/Meridian/meridian-learned.md, Core's own file */
        m("ports.browse", need(str("url", 1, 2000, "https://huggingface\\.co/\\S*")));
        /* changing Core: a confirm, each group its own window */
        /* a finding of the Board is named by its station ("board:care/supervisor:port-8086"): without the slash its Repair and
           its Hide were refused here and nothing happened on the screen */
        String FOUND = "[A-Za-z0-9_./:-]{1,120}";
        c("health.repair", "core.care", need(str("id", 1, 120, FOUND)));
        c("health.leave", "core.care", need(str("id", 1, 120, FOUND)));
        m("health.evidence", need(str("id", 1, 120, FOUND)));
        c("health.mode", "core.care", need(str("mode", 1, 40, "[a-z-]{1,40}")));
        /* Heat Guard's own limits, kept inside its ranges by core/settings: the same change Chat's page may make */
        m("heat.set", bool("on"), num("limit", 30, 60), num("cool", 25, 58), num("wait", 0, 15), oneOf("work", "models", "coder", "fixer", "media", "tests", "jobs"), num("own", 0, 60));
        c("care.run", "core.care"); c("learn.run", "core.care"); c("playbooks.check", "core.care");
        c("net.hard.enable", "core.care"); c("net.hard.disable", "core.care");
        /* what Google may do: a rule is changed with a yes of the owner, each time */
        m("google.state"); c("google.rule", "core.google", need(oneOf("service", "gemini", "colab", "drive", "gmail", "calendar", "docs", "sheets", "slides", "tasks", "chat", "people", "workspace", "maps", "home", "devknow", "design", "stitch", "mapscode", "healthdev", "homedev", "paydev", "androidmgmt", "cloud", "meridian")), need(oneOf("rule", "off", "ask", "read")));
        /* the gate for an agent outside the phone (peer/online): opening it and letting something through is confirmed; closing and refusing never wait */
        c("online.on", "core.online", need(num("hours", 1, 12))); c("online.allow", "core.online", need(str("id", 1, 80, IDS)));
        m("online.status"); m("online.trip"); m("online.answer", need(str("id", 1, 80, IDS)), need(str("text", 1, 2000, null))); m("online.off"); m("online.refuse", need(str("id", 1, 80, IDS))); m("online.revoke", need(str("grant", 1, 80, IDS)));
        /* Termux install: these only open Android's own screens, which ask the owner themselves (like setup.permit): the waiting
           install screen again, and Android's uninstall screen for a Termux add-on from another source */
        m("termux.install.reopen");
        /* Connect Termux: copies the family's one line and opens Termux; the owner pastes it there himself */
        m("termux.link");
        m("termux.install.remove", need(oneOf("pkg", "com.termux", "com.termux.api", "com.termux.boot", "com.termux.widget", "com.termux.styling",
            "com.termux.tasker", "com.termux.window", "com.termux.x11")));
        c("setup.run", "core.setup"); c("setup.mobile", "core.setup"); c("setup.tools", "core.setup"); c("setup.all", "core.setup"); c("termux.install", "core.setup"); c("platform.rebuild", "core.setup");
        c("setup.removeOld", "core.setup", need(str("path", 1, 500, "[^\\n\\x00]*")));
        c("setup.answer", "core.setup", need(bool("yes")), str("id", 0, 80, "[A-Za-z0-9_.:-]*"));
        c("selftest.start", "core.selftest", need(oneOf("size", "quick", "full")), str("scope", 0, 120, "[a-zA-Z0-9_, -]*"));
        c("ports.start", "core.ports", port); c("ports.stop", "core.ports", port); c("ports.fetch", "core.ports", port);
        c("ports.undo", "core.ports", port); c("ports.shipped", "core.ports", port); c("ports.cores", "core.ports", port); c("ports.compare", "core.ports", port);
        c("ports.change", "core.ports", port, need(str("key", 1, 40, "[A-Za-z0-9_.-]{1,40}")), str("value", 0, 2000, "[^\\n\\x00]*"));
        c("ports.get", "core.ports", port, str("id", 0, 200, "[A-Za-z0-9_./:-]*"), str("link", 0, 2000, "(https://huggingface\\.co/\\S*)?"));
        c("ports.files", "core.ports", need(oneOf("op", "trash", "restore", "empty", "cancel")), str("name", 0, 180, "[A-Za-z0-9._-]*"));
        m("ports.fit", oneOf("op", "", "read", "on", "off")).confirmWhen.put("op", set("on", "off"));
        CORE.get("ports.fit").confirmScope = "core.ports";
        m("turbo", bool("on"), str("job", 0, 40, "[a-z.-]*"));
        CORE.get("turbo").confirmUnless.put("job", set("state")); CORE.get("turbo").confirmScope = "core.ports";
        c("elev.pairStart", "core.elevation"); c("elev.reconnect", "core.elevation"); c("elev.usb", "core.elevation");
        m("family.look", str("lights", 0, 3, "[a-z]*"));
        m("mode.auto", bool("on"), str("messaging", 0, 2000, "[A-Za-z0-9._,]*")).confirmWhen.put("on", set("true"));
        CORE.get("mode.auto").confirmScope = "core.elevation";
        c("mode.apply", "core.elevation", str("messaging", 0, 2000, "[A-Za-z0-9._,]*")); c("mode.restore", "core.elevation");
        c("data.pub", "core.data", need(oneOf("port", "prm.theme")), need(str("v", 2, 65536, null)));
        m("aurora", need(oneOf("op", "permit", "power", "state", "start", "stop", "resume", "models", "say", "hush", "preview", "learn", "learnstop",
            "learnplay", "keep", "soundsof", "wake", "bargein", "voicechanged", "download", "unmodel", "learning", "ptt", "profile", "proposals",
            "approve", "rollback", "reset", "ledger", "switches", "switch")), obj("args")).confirmWhen.put("op", set("download", "unmodel", "approve", "rollback", "reset", "switch"));
        CORE.get("aurora").confirmScope = "core.voice";
    }
    static Set<String> set(String... v) { return new LinkedHashSet<>(Arrays.asList(v)); }

    /** Core's bridge: the method must be listed, every argument must be in its schema with the right type and within its
     *  bounds, required ones present; then the method's own decision (or CONFIRM when an argument value asks for it). */
    public static Verdict coreBridge(String method, String argsJson) {
        Method m = method == null ? null : CORE.get(method);
        if (m == null) return deny("unknown method " + (method == null ? "" : method.length() > 40 ? method.substring(0, 40) : method));
        if (argsJson != null && argsJson.length() > MAX_ARGS_CHARS) return deny("arguments over " + MAX_ARGS_CHARS + " characters");
        Map<String, Object> args;
        try {
            Object o = argsJson == null || argsJson.trim().isEmpty() ? Collections.emptyMap() : Json.parse(argsJson);
            if (!(o instanceof Map)) return deny("arguments are not a JSON object");
            @SuppressWarnings("unchecked") Map<String, Object> a = (Map<String, Object>) o; args = a;
        } catch (RuntimeException e) { return deny("arguments are not JSON"); }
        for (Map.Entry<String, Object> e : args.entrySet()) {
            Arg a = m.args.get(e.getKey());
            if (a == null) return deny("unknown argument " + (e.getKey().length() > 40 ? e.getKey().substring(0, 40) : e.getKey()) + " for " + m.name);
            String why = check(a, e.getValue());
            if (why != null) return deny(m.name + "." + a.name + " " + why);
        }
        for (Arg a : m.args.values()) if (a.required && !args.containsKey(a.name)) return deny(m.name + " needs " + a.name);
        if (m.decision == Decision.CONFIRM) return confirm(m.scope, m.name);
        for (Map.Entry<String, Set<String>> w : m.confirmWhen.entrySet())
            if (w.getValue().contains(String.valueOf(args.getOrDefault(w.getKey(), "")))) return confirm(m.confirmScope, m.name + " " + w.getKey() + "=" + args.get(w.getKey()));
        for (Map.Entry<String, Set<String>> w : m.confirmUnless.entrySet())
            if (!w.getValue().contains(String.valueOf(args.getOrDefault(w.getKey(), "")))) return confirm(m.confirmScope, m.name);
        return allow(m.name);
    }
    static String check(Arg a, Object v) {
        switch (a.type) {
            case BOOL: return v instanceof Boolean ? null : "must be true or false";
            case OBJ: return v instanceof Map ? null : "must be an object";
            case INT: {
                if (!(v instanceof Number)) return "must be a number";
                double d = ((Number) v).doubleValue();
                if (d != Math.rint(d)) return "must be a whole number";
                return d < a.min || d > a.max ? "must be " + a.min + " to " + a.max : null;
            }
            default: {
                if (!(v instanceof String)) return "must be text";
                String s = (String) v;
                if (a.oneOf != null) return a.oneOf.contains(s) ? null : "must be one of " + a.oneOf;
                if (s.length() < a.min || s.length() > a.max) return "must be " + a.min + " to " + a.max + " characters";
                return a.ok == null || a.ok.matcher(s).matches() ? null : "has characters it may not have";
            }
        }
    }
}
