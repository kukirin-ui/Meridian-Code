package meridian.update.setup;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Self-Test: Meridian checks its own apps on the phone, the way a person would, without a PC (docs/audit/SELFTEST-RECON.md).
 * A scenario is a fixed list of steps. Each step does one thing (open an app, find a control, tap it, type, read a port,
 * wait for an answer) and states what must be true after it. The result of each step is PASS, FAIL or BLOCKED, with its
 * time. The model never drives: only after a step has FAILED may an Advisor (Core's model) be asked why, and its answer is
 * kept as a suggestion, never as the verdict.
 * <p>
 * This class is the logic only, with no Android: the Device does the work on the phone (SelfTestRun, through Core's helper
 * and its Core-only qa.* entries); the Sink keeps each step as it ends (Core's files and journal), so a run that Core's
 * death cuts short still has its steps. Tested on the JVM against a stand-in device with recorded dumps (SelfTestTest).
 * <p>
 * The run stops safely on anything unexpected: a FAIL ends the run (its evidence first: the screen's dump, a screenshot,
 * the app's log lines), a BLOCKED precondition (Core's helper, the screen) ends it too, and a BLOCKED part (no chat model)
 * skips only that part. At the end the phone is sent HOME when the helper still answers.
 */
public final class SelfTest {
    public enum Verdict { PASS, FAIL, BLOCKED, SKIPPED }

    /** One catalog call's answer. */
    public static final class Answer {
        public final int exit; public final String out, err;
        public Answer(int exit, String out, String err) { this.exit = exit; this.out = out == null ? "" : out; this.err = err == null ? "" : err; }
        public boolean ok() { return exit == 0; }
    }

    /** The phone, as Self-Test may touch it. */
    public interface Device {
        /** Core's helper (phone/elevation) is running and answers */
        boolean helper();
        /** one catalog entry through Core's helper: a qa.* entry, or app.launch */
        Answer op(String name, String... args);
        /** Core's own state of a model port: UP, BUSY, LOADING or DOWN ("" when Core does not know the port) */
        String port(int port);
        /** the chat model Core would start on 8080, "" when none is installed */
        String chatModel();
        long now();
        void sleep(long ms);
    }

    /** Where each step goes as it ends. */
    public interface Sink {
        void step(long t, String step, Verdict v, String detail);
        void evidence(long t, String step, String what, String text);
    }

    /** Core's model, asked only after a FAIL; its answer is a suggestion. May be absent. */
    public interface Advisor { String why(String step, String expected, String dump, String log); }

    /* ------------------------------------------------------------------ the screen, from a uiautomator dump */

    /** One node of a dump: its text, its resource id (the part after the last /), its content description, its centre. */
    public static final class Node {
        public final String text, id, desc, cls; public final int x1, y1, x2, y2;
        Node(String text, String id, String desc, String cls, int x1, int y1, int x2, int y2) {
            this.text = text; this.id = id; this.desc = desc; this.cls = cls; this.x1 = x1; this.y1 = y1; this.x2 = x2; this.y2 = y2;
        }
        public int cx() { return (x1 + x2) / 2; }
        public int cy() { return (y1 + y2) / 2; }
        String words() { return (text + " " + desc).trim(); }
    }

    private static final Pattern NODE = Pattern.compile("<node\\b([^>]*?)/?>");
    private static final Pattern ATTR = Pattern.compile("([a-z-]+)=\"([^\"]*)\"");
    private static final Pattern BOUNDS = Pattern.compile("\\[(-?\\d+),(-?\\d+)\\]\\[(-?\\d+),(-?\\d+)\\]");

    /** the nodes of a uiautomator dump, in document order; a node with no bounds is left out */
    public static List<Node> nodes(String xml) {
        List<Node> out = new ArrayList<>();
        if (xml == null) return out;
        Matcher m = NODE.matcher(xml);
        while (m.find()) {
            String text = "", id = "", desc = "", cls = "", b = "";
            Matcher a = ATTR.matcher(m.group(1));
            while (a.find()) {
                String v = unxml(a.group(2));
                switch (a.group(1)) {
                    case "text": text = v; break;
                    case "resource-id": id = v.substring(v.lastIndexOf('/') + 1); break;
                    case "content-desc": desc = v; break;
                    case "class": cls = v; break;
                    case "bounds": b = v; break;
                    default: break;
                }
            }
            Matcher bm = BOUNDS.matcher(b);
            if (!bm.find()) continue;
            out.add(new Node(text, id, desc, cls, Integer.parseInt(bm.group(1)), Integer.parseInt(bm.group(2)), Integer.parseInt(bm.group(3)), Integer.parseInt(bm.group(4))));
        }
        return out;
    }
    static String unxml(String s) {
        return s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&#10;", "\n").replace("&amp;", "&");
    }

    /**
     * The first node that matches one of the wanted forms, tried in order: "id:draft" (resource id), "desc:Send" (content
     * description, whole, any case), "text:Diagnose" (text, whole, any case), "has:error text" (text or description
     * containing it, any case). A node with no size is never a match: it cannot be tapped.
     */
    public static Node find(List<Node> nodes, String... wanted) {
        for (String w : wanted) {
            int c = w.indexOf(':'); String how = w.substring(0, c), v = w.substring(c + 1), lv = v.toLowerCase(Locale.ROOT);
            for (Node n : nodes) {
                if (n.x2 <= n.x1 || n.y2 <= n.y1) continue;
                boolean hit = "id".equals(how) ? n.id.equals(v)
                    : "desc".equals(how) ? n.desc.equalsIgnoreCase(v)
                    : "text".equals(how) ? n.text.equalsIgnoreCase(v)
                    : "has".equals(how) && n.words().toLowerCase(Locale.ROOT).contains(lv);
                if (hit) return n;
            }
        }
        return null;
    }

    /** true when a dump shows a page (a WebView) but nothing inside it: the page's controls cannot be found by a dump */
    public static boolean emptyPage(List<Node> nodes) {
        boolean web = false; int inside = 0;
        for (Node n : nodes) {
            if (n.cls.endsWith("WebView")) { web = true; continue; }
            if (web && !n.words().isEmpty()) inside++;
        }
        return web && inside == 0;
    }

    /* ------------------------------------------------------------------ the scenario */

    /** One step: what it does (kind and its values), what must be true after it, how long it may wait. */
    public static final class Step {
        public final String name, kind, expect; public final String[] values; public final long waitMs;
        Step(String name, String kind, String expect, long waitMs, String... values) { this.name = name; this.kind = kind; this.expect = expect; this.waitMs = waitMs; this.values = values; }
    }
    /** A part of a scenario: its app (for its log lines) and its steps; a BLOCKED part is skipped, the run goes on. */
    public static final class Part {
        public final String name, pkg; public final List<Step> steps;
        Part(String name, String pkg, Step... steps) { this.name = name; this.pkg = pkg; this.steps = Arrays.asList(steps); }
    }

    public static final String CHAT = "com.meridian.chat", PARALLEL = "com.meridian.parallel";
    /** the Fixer's fixed broken input: one line, the error a Python file printed */
    public static final String BROKEN = "NameError: name undefined_total is not defined";
    public static final int[] PORTS = { 8080, 8081, 8082, 8083, 8084, 8085 };

    /** The first scenario: Core and its ports; Chat answers 2+2; Parallel's Fixer diagnoses a fixed error. */
    public static List<Part> first() {
        return Arrays.asList(
            new Part("Core", "com.meridian.core",
                new Step("core.helper", "helper", "Core's helper is running", 0),
                new Step("core.screen", "screen", "the screen is on and unlocked", 0),
                new Step("core.ports", "ports", "Core knows the state of each model port", 0)),
            new Part("Chat", CHAT,
                new Step("chat.model", "model", "a chat model is installed for 8080", 0),
                new Step("chat.open", "launch", "Chat opens", 0, CHAT),
                new Step("chat.box", "tap", "the message box is on screen and takes a tap", 20000, "id:draft", "desc:Message", "has:Ask anything"),
                new Step("chat.type", "type", "2+2 is typed", 0, "2+2"),
                new Step("chat.send", "send", "Send is tapped", 10000, "id:send", "desc:Send", "text:Send"),
                new Step("chat.answer", "answer", "an answer that contains 4 appears", 180000, "(^|[^0-9])4([^0-9]|$)")),
            new Part("Fixer", PARALLEL,
                new Step("fixer.open", "launch", "Parallel opens", 0, PARALLEL),
                new Step("fixer.tab", "tapIf", "the Fixer is open (tapped when its tab is on screen)", 20000, "text:Fixer", "desc:Fixer"),
                new Step("fixer.box", "tap", "Diagnose's input box is on screen and takes a tap", 20000, "id:dgin", "has:the error text it printed"),
                new Step("fixer.type", "type", "the broken line is typed", 0, BROKEN),
                new Step("fixer.go", "tap", "Diagnose is tapped", 10000, "id:dggo", "text:Diagnose"),
                new Step("fixer.report", "wait", "Diagnose shows its report", 90000, "PARALLEL (DIAGNOSTIC|CODE CHECK) #")));
    }

    /* ------------------------------------------------------------------ one run */

    /** What one step ended with. */
    public static final class Result {
        public final String step, expect; public final Verdict verdict; public final String detail; public final long tookMs;
        Result(String step, String expect, Verdict verdict, String detail, long tookMs) { this.step = step; this.expect = expect; this.verdict = verdict; this.detail = detail; this.tookMs = tookMs; }
    }

    private final Device d; private final Sink sink; private final Advisor advisor;
    private final List<Result> results = new ArrayList<>();
    private final List<String> evidence = new ArrayList<>();
    private Set<String> before = Collections.emptySet();
    private long started;
    static final long POLL_MS = 1500;
    static final int DUMP_KEEP = 4000, LOG_KEEP = 3000;

    public SelfTest(Device d, Sink sink, Advisor advisor) { this.d = d; this.sink = sink; this.advisor = advisor; }

    public List<Result> results() { return Collections.unmodifiableList(results); }

    /** Runs the parts in order and returns the report. */
    public String run(List<Part> parts, String header) {
        started = d.now();
        boolean stop = false;
        try {
            for (Part p : parts) {
                if (stop) { for (Step s : p.steps) keep(s, Verdict.SKIPPED, "not run: the run stopped earlier", 0); continue; }
                boolean skipRest = false;
                for (Step s : p.steps) {
                    if (stop || skipRest) { keep(s, Verdict.SKIPPED, stop ? "not run: the run stopped earlier" : "not run: this part is blocked", 0); continue; }
                    long t0 = d.now();
                    String[] o;
                    try { o = act(s); } catch (RuntimeException e) { o = new String[] { "FAIL", "the step threw " + e.getClass().getSimpleName() + ": " + e.getMessage() }; }
                    Verdict v = Verdict.valueOf(o[0]);
                    keep(s, v, o[1], d.now() - t0);
                    if (v == Verdict.FAIL) { collect(s, p, true); stop = true; }
                    else if (v == Verdict.BLOCKED) {
                        /* a page step blocked because the dump shows nothing inside the page: its dump, screenshot and log
                           are kept too, so the report proves what uiautomator saw (no model is asked: nothing failed) */
                        if (PAGE_STEPS.contains(s.kind)) collect(s, p, false);
                        if (p.name.equals("Core")) stop = true; else skipRest = true;
                    }
                }
            }
        } finally {
            if (d.helper()) d.op("qa.key", "KEYCODE_HOME");   /* the safe end: the phone is left on its home screen */
        }
        return report(header);
    }

    private void keep(Step s, Verdict v, String detail, long took) {
        results.add(new Result(s.name, s.expect, v, detail, took));
        sink.step(d.now(), s.name, v, detail);
    }

    /** one step: {verdict, detail} */
    private String[] act(Step s) {
        switch (s.kind) {
            case "helper":
                return d.helper() ? ok("Core's helper answers")
                    : blocked("Core's helper is not running. Pair it once in Core (Settings, Developer options, Wireless debugging, Pair with code; the code goes into Core's notification), then run Self-Test again.");
            case "screen": {
                d.op("qa.key", "KEYCODE_WAKEUP");
                Answer a = d.op("qa.screen");
                if (!a.ok()) return fail("the screen's state could not be read: " + tail(a.err, 200));
                String awake = field(a.out, "AWAKE"), lock = field(a.out, "LOCK");
                if (!awake.isEmpty() && !"Awake".equalsIgnoreCase(awake)) return blocked("the screen is off (" + awake + "). Turn it on and run again.");
                if (lock.endsWith("=true")) return blocked("the phone is locked. Unlock it, keep it on, and run again.");
                return ok("awake, unlocked");
            }
            case "ports": {
                StringBuilder b = new StringBuilder(); int unknown = 0;
                for (int port : PORTS) {
                    String st = d.port(port);
                    if (st == null || st.isEmpty()) { unknown++; st = "unknown"; }
                    b.append(b.length() == 0 ? "" : ", ").append(port).append(' ').append(st).append("DOWN".equals(st) ? " (asleep; Core starts it for a job)" : "");
                }
                return unknown == PORTS.length ? fail("Core gave no port state: " + b) : ok(b.toString());
            }
            case "model": {
                String m = d.chatModel();
                return m == null || m.isEmpty() ? blocked("no chat model is installed for 8080. Add one in Core (Models), then run again.") : ok(m);
            }
            case "launch": {
                Answer a = d.op("app.launch", s.values[0]);
                if (!a.ok()) return fail("it did not open: " + tail(a.err + " " + a.out, 200));
                d.sleep(2000);
                return ok("opened " + s.values[0]);
            }
            case "tap": case "tapIf": case "send": {
                Look l = look(s.waitMs, s.values);
                if (l.blocked != null) return blocked(l.blocked);
                if (l.node == null) return "tapIf".equals(s.kind) ? ok("its tab is not on screen; the page that is open is used") : fail("not on screen after " + s.waitMs / 1000 + " s: " + String.join(" or ", s.values));
                if ("send".equals(s.kind)) before = texts(l.nodes);   /* what was on screen before the answer */
                Answer a = d.op("qa.tap", String.valueOf(Math.max(0, l.node.cx())), String.valueOf(Math.max(0, l.node.cy())));
                if (!a.ok()) return fail("the tap did not go through: " + tail(a.err, 200));
                d.sleep(800);
                return ok("tapped " + label(l.node) + " at " + l.node.cx() + "," + l.node.cy());
            }
            case "type": {
                Answer a = d.op("qa.text", s.values[0]);
                return a.ok() ? ok("typed " + s.values[0]) : fail("typing did not go through: " + tail(a.err, 200));
            }
            case "answer": case "wait": {
                Pattern want = Pattern.compile(s.values[0]);
                long end = d.now() + s.waitMs;
                while (true) {
                    List<Node> ns = nodes(dump());
                    if (emptyPage(ns)) return blocked("the dump shows nothing inside the page, so its text cannot be read here");
                    for (Node n : ns) {
                        String w = n.words();
                        if (w.isEmpty() || ("answer".equals(s.kind) && before.contains(w))) continue;
                        if (want.matcher(w).find()) return ok("on screen: " + tail(w.replace('\n', ' '), 200));
                    }
                    if (d.now() >= end) return fail("not on screen after " + s.waitMs / 1000 + " s");
                    d.sleep(POLL_MS);
                }
            }
            default: return fail("unknown step kind " + s.kind);
        }
    }

    private static final class Look { List<Node> nodes = Collections.emptyList(); Node node; String blocked; }
    private Look look(long waitMs, String... wanted) {
        Look l = new Look(); long end = d.now() + waitMs;
        while (true) {
            l.nodes = nodes(dump());
            if (emptyPage(l.nodes)) { l.blocked = "the dump shows nothing inside the page, so its controls cannot be found here"; return l; }
            l.node = find(l.nodes, wanted);
            if (l.node != null || d.now() >= end) return l;
            d.sleep(POLL_MS);
        }
    }

    private String dump() { Answer a = d.op("qa.dump"); return a.ok() ? a.out : ""; }

    static final Set<String> PAGE_STEPS = new LinkedHashSet<>(Arrays.asList("tap", "tapIf", "send", "answer", "wait"));

    /** a step's evidence, before anything else changes the screen: the dump, a screenshot, the app's log, then (after a
        FAIL only) a suggestion */
    private void collect(Step s, Part p, boolean failed) {
        String dump = dump(), log = d.op("qa.log", p.pkg).out;
        Answer shot = d.op("qa.shot", "selftest-" + stamp(started) + "-" + s.name.replace('.', '-'));
        note(s.name, "screen dump", tail(dump, DUMP_KEEP));
        note(s.name, "screenshot", shot.ok() ? shot.out.trim() : "not taken: " + tail(shot.err, 200));
        note(s.name, "log of " + p.pkg, tail(log, LOG_KEEP));
        if (failed && advisor != null) {
            String why;
            try { why = advisor.why(s.name, s.expect, tail(dump, DUMP_KEEP), tail(log, LOG_KEEP)); } catch (RuntimeException e) { why = ""; }
            if (why != null && !why.trim().isEmpty()) note(s.name, "suggestion from Core's model (not a verdict)", why.trim());
        }
    }
    private void note(String step, String what, String text) { evidence.add(step + ": " + what + "\n" + indent(text)); sink.evidence(d.now(), step, what, text); }

    /* ------------------------------------------------------------------ the report */

    public String report(String header) {
        Result stopAt = null;   /* the first FAIL, else the first BLOCKED */
        for (Result r : results) if (r.verdict == Verdict.FAIL) { stopAt = r; break; }
        if (stopAt == null) for (Result r : results) if (r.verdict == Verdict.BLOCKED) { stopAt = r; break; }
        StringBuilder b = new StringBuilder("Meridian self-test report\n");
        if (header != null && !header.isEmpty()) b.append(header).append('\n');
        b.append("Started ").append(Instant.ofEpochMilli(started)).append(", took ").append(secs(d.now() - started)).append('\n');
        b.append("Result: ").append(stopAt == null ? "PASS" : stopAt.verdict + " at " + stopAt.step + ": " + stopAt.detail).append("\n\nSteps\n");
        for (Result r : results)
            b.append(String.format(Locale.ROOT, "  %-8s %-13s %7s  %s: %s%n", r.verdict, r.step, secs(r.tookMs), r.expect, r.detail));
        b.append("\nEvidence\n");
        if (evidence.isEmpty()) b.append("  none (nothing failed)\n"); else for (String e : evidence) b.append("  ").append(e).append('\n');
        return b.toString();
    }

    /** true when the record's last run has a start and no end: Core died in the middle of it */
    public static boolean interrupted(List<String> recordLines) {
        int run = -1;
        for (int i = recordLines.size() - 1; i >= 0; i--) if ("RUN".equals(SetupRecord.kind(recordLines.get(i)))) { run = i; break; }
        if (run < 0) return false;
        for (String l : recordLines.subList(run, recordLines.size())) {
            String[] p = l.split("\t", -1);
            if (p.length > 2 && "STEP".equals(p[1]) && END.equals(p[2])) return false;
        }
        return true;
    }
    /** the step name the run's last line is written under */
    public static final String END = "selftest.end";

    /* ------------------------------------------------------------------ small helpers */

    private static String[] ok(String d) { return new String[] { "PASS", d }; }
    private static String[] fail(String d) { return new String[] { "FAIL", d }; }
    private static String[] blocked(String d) { return new String[] { "BLOCKED", d }; }
    static String field(String out, String key) {
        for (String l : out.split("\n")) if (l.startsWith(key + "=")) return l.substring(key.length() + 1).trim();
        return "";
    }
    static Set<String> texts(List<Node> ns) { Set<String> s = new LinkedHashSet<>(); for (Node n : ns) if (!n.words().isEmpty()) s.add(n.words()); return s; }
    static String label(Node n) { return !n.id.isEmpty() ? "#" + n.id : !n.desc.isEmpty() ? "\"" + n.desc + "\"" : "\"" + tail(n.text, 40) + "\""; }
    static String tail(String s, int n) { s = s == null ? "" : s.trim(); return s.length() <= n ? s : "…" + s.substring(s.length() - n); }
    static String indent(String s) { return "    " + (s == null || s.isEmpty() ? "(empty)" : s.replace("\n", "\n    ")); }
    static String secs(long ms) { return String.format(Locale.ROOT, "%.1f s", ms / 1000.0); }
    /** yyyyMMdd-HHmmss in UTC, for file names */
    static String stamp(long t) {
        String i = Instant.ofEpochMilli(t).toString();   /* 2026-12-20T04:12:33.120Z */
        return i.substring(0, 4) + i.substring(5, 7) + i.substring(8, 10) + "-" + i.substring(11, 13) + i.substring(14, 16) + i.substring(17, 19);
    }
}
