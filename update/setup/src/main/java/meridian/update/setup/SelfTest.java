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
 * Self-Test: Meridian checks its own apps on the phone, the way a person would, without a PC (docs/history/reviews/SELFTEST-RECON.md).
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
    public enum Verdict { PASS, FAIL, BLOCKED, SKIPPED, STOPPED }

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
        /** the phone's home screen (its launcher's package), "" when unknown: where the run itself goes, so not a sign that the owner left */
        default String homeApp() { return ""; }
        long now();
        void sleep(long ms);
        /**
         * One of Core's own answers, no screen: key=value lines in out, exit 0 when Core could answer.
         * - guard: BATTERY (percent, -1 unknown), THERMAL (PowerManager's status, -1 unknown), TEMP (battery degrees C)
         * - services: one line per Core service, "UP name" or "DOWN name"; governor: Governor's state in one line (STATE)
         * - mem: AVAIL_MB, Core's own reading of the phone's free memory
         * - port.info PORT: MODEL (empty: no model set), FILE (1 when the model file is in Termux), KIND (chat, embed or
         *   rerank), HEALTH (UP, LOADING, BUSY, DOWN)
         * - port.start PORT: started the normal way (Core's wake job: residency, Fit, the Governor), waited for:
         *   STATE up, refused (WHY: Fit's or the Governor's verdict) or failed (WHY); MS the load time; EVICTED the ports
         *   residency stopped to make room (comma-separated; wakeLines reads them from the job's output)
         * - port.rerank PORT QUERY DOC1 DOC2: SCORES, the two documents' scores
         * - port.ask PORT TEXT: TEXT the answer, TOKENS, MS; port.embed PORT TEXT: DIM and VEC (comma-separated)
         * - port.stop PORT: stopped the normal way (engine/stop-port)
         * - embed.expect: EXPECT, the vector size Core's search index holds (0: not known)
         * - find.exam: the search's question set asked through this phone's search (minutes), its bars set: RIGHT of ASKED exam
         *   questions (WORDS: by the words alone), FALSE cards where none fits, READ by the reranker, MEANING 0 when the
         *   search servers did not answer, the bars NEAR and YES, REPORT in one line
         * - ns.put NS KEY VALUE, ns.get NS KEY (VALUE, empty when missing), ns.del NS KEY: Core's data namespaces
         * - inventory: one line per part setup installs, "id TAB state TAB words" (state ok when it is in place)
         * - installed PKG: INSTALLED 1 or 0
         * - project.make, project.check, project.remove: the test project PROJECT in Termux (its files PROJECT_FILES),
         *   made, its check run (EXIT, OUT), removed with its folder; GONE 1 once it is gone
         */
        default Answer core(String what, String... args) { return new Answer(127, "", "Core does not answer " + what + " here"); }
        /**
         * Self-Test's page hook (front/shell meridian-qa.js): Core sends {kind qa, id, check, arg} to cmd.APP and waits up to
         * waitMs for the page's answer on evr.qa written by that app. out: OK (1 or 0), BLOCKED (1 or 0), SAID, MS; exit 1
         * when no answer came.
         */
        default Answer hook(String app, String check, String arg, long waitMs) { return new Answer(127, "", "this phone has no page hook"); }
        /** true when the owner pressed Stop (or cancelled the run); checked before and during steps */
        default boolean stopped() { return false; }
    }

    /** Where each step goes as it ends. */
    public interface Sink {
        void step(long t, String step, Verdict v, String detail);
        void evidence(long t, String step, String what, String text);
        /** called right before a step starts so a live progress notification can name the active step */
        default void starting(long t, String step, int index, int total) { }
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
        /** true: part of the Quick run too (the area's most important check and the steps it needs) */
        public boolean quick;
        Step(String name, String kind, String expect, long waitMs, String... values) { this.name = name; this.kind = kind; this.expect = expect; this.waitMs = waitMs; this.values = values; }
        Step quick() { quick = true; return this; }
    }
    /** A part of a scenario: its app (for its log lines) and its steps; a BLOCKED part is skipped, the run goes on. */
    public static final class Part {
        public final String name, pkg; public final List<Step> steps;
        Part(String name, String pkg, Step... steps) { this.name = name; this.pkg = pkg; this.steps = Arrays.asList(steps); }
    }

    public static final String CHAT = "com.meridian.chat", PARALLEL = "com.meridian.parallel", GAMING = "com.meridian.shell.gaming", NULLCLOUD = "com.meridian.nullcloud";
    /** the apps Self-Test opens, by their bus name, with their package */
    public static final String[][] APPS = { { "chat", CHAT }, { "parallel", PARALLEL }, { "gaming", GAMING }, { "nullcloud", NULLCLOUD } };
    static final long HOOK_MS = 30_000;
    /** the Fixer's fixed broken input: one line, the error a Python file printed */
    public static final String BROKEN = "NameError: name undefined_total is not defined";
    public static final int[] PORTS = { 8080, 8081, 8082, 8083, 8084, 8085 };

    /* ------------------------------------------------------------------ the whole family */

    /** Quick: every area's one most important check (about 5 minutes). Full: every check (about 50 minutes). */
    public enum Size { QUICK, FULL;
        public static Size of(String s) { return "full".equalsIgnoreCase(s == null ? "" : s.trim()) ? FULL : QUICK; }
    }
    /** the tiny fixed prompt every chat port answers, and what its answer must contain */
    public static final String PROMPT = "Reply with the single word OK.", PROMPT_OK = "(?i)\\bok\\b";
    /** the embedding checks: one known sentence; two near ones and a far one */
    public static final String NEAR_A = "How do I restart the Wi-Fi on my phone?", NEAR_B = "How can I turn my phone's Wi-Fi off and on again?",
        FAR = "Tomatoes need full sun and regular watering.";
    /** the test namespace: everything the run writes to Core's data goes here and is deleted again */
    public static final String TEST_NS = "selftest.lib";
    public static final int EMBED_PORT = 8084;
    /** Self-Test's own project for the Coder and Aurora: made by the run in Termux, removed after (made and removed) */
    public static final String PROJECT = "~/selftest/calc", PROJECT_CHECK = "python3 test_calc.py";
    /** its files: a parser with one wrong name, the check that fails because of it, the notes that name the check */
    public static final String[][] PROJECT_FILES = {
        { "calc.py", "def parse(text):\n    \"\"\"The sum of the numbers in a text like '1 + 2 + 3'.\"\"\"\n    parts = [p.strip() for p in text.split(\"+\")]\n    return sum(int(p) for p in partz)\n" },
        { "test_calc.py", "from calc import parse\n\n\ndef test_parse():\n    assert parse(\"1 + 2 + 3\") == 6\n\n\nif __name__ == \"__main__\":\n    test_parse()\n    print(\"ok\")\n" },
        { "MERIDIAN.md", "# calc\nSelf-Test's fixed project: parse adds the numbers in a text. Made and removed by Self-Test.\nCheck: " + "python3 test_calc.py" + "\n" } };
    /** the Fixer's fixed broken snippet: one wrong name; a template repairs it, the Sandbox proves it */
    public static final String SNIPPET = "def total(xs):\n    s = 0\n    for x in xs:\n        s += x\n    return s\n\nprint(totl([1, 2, 3]))\n";
    static final long CODER_MS = 180_000, FIXER_MS = 120_000;
    /** the Library check: words of a known built-in card | its id | the same words with Croatian letters around them */
    public static final String LIBRARY_FIND = "Exact reading of code and files|L-01|točno čitanje, exact reading of code and files";
    /** Aurora's front door: a fixed request for the Coder */
    public static final String DOOR_ASK = "fix the parser in " + PROJECT;
    /** NullCloud's fixed pasted text; a summary must say what it is about */
    public static final String READ_TEXT = "Meridian Self-Test text. The lighthouse on Palagruza island in the Adriatic was built in 1875. "
        + "It stands about 90 metres above the sea and is the most remote lighthouse in Croatia. Ships use its light to find the island at night.";

    /** the run pauses below this battery level, or when Core reads the phone as hot */
    public static final int LOW_BATTERY = 20, HOT_THERMAL = 3;   /* PowerManager.THERMAL_STATUS_SEVERE */
    public static final double HOT_C = 45.0;
    static final long PAUSE_POLL_MS = 30_000, PAUSE_MAX_MS = 10 * 60_000;

    /** The run for one size. A step marked quick runs in both; the rest only in Full. */
    public static List<Part> scenario(Size size) {
        List<Part> all = new ArrayList<>(Arrays.asList(
            new Part("Core", "com.meridian.core",
                new Step("core.helper", "helper", "Core's helper is running", 0).quick(),
                new Step("core.screen", "screen", "the screen is on and unlocked", 0).quick(),
                new Step("core.services", "services", "Core's services are up", 0).quick(),
                new Step("core.line", "line", "Core's open line to Termux carries commands; how long one takes on it and how long without it is measured", 0).quick(),
                new Step("core.gate", "gate", "a stranger from the internet does not get through the gate for online agents (a gate of its own, with no tunnel)", 0).quick(),
                new Step("core.governor", "governor", "the Governor's state reads", 0),
                new Step("core.bus", "bus", "the bus answers a round trip to each installed app (a ping on cmd.<app>, its answer on evr.qa)", 0).quick(),
                new Step("core.ports", "ports", "Core knows the state of each model port", 0)),
            new Part("Startup", "com.meridian.core",
                new Step("start.chat", "startup", "Chat shows its page after a cold start", 0, "Chat", CHAT).quick(),
                new Step("start.parallel", "startup", "Parallel shows its page after a cold start", 0, "Parallel", PARALLEL).quick(),
                new Step("start.nullcloud", "startup", "NullCloud shows its page after a cold start", 0, "NullCloud", NULLCLOUD).quick(),
                new Step("start.gaming", "startup", "Gaming shows its page after a cold start", 0, "Gaming", GAMING).quick()),
            new Part("Ports", "com.meridian.core",
                new Step("port.8080", "port", "8080's model answers a tiny prompt (started and stopped again the normal way)", 0, "8080").quick(),
                new Step("port.8081", "port", "8081's model answers (or Fit says it does not fit)", 0, "8081"),
                new Step("port.8082", "port", "8082's model answers (or Fit says it does not fit)", 0, "8082"),
                new Step("port.8083", "port", "8083's model answers (or Fit says it does not fit)", 0, "8083"),
                new Step("port.8084", "port", "8084's model gives a vector (or Fit says it does not fit)", 0, "8084"),
                new Step("port.8085", "port", "8085's model answers (or Fit says it does not fit)", 0, "8085")),
            new Part("Embedding", "com.meridian.core",
                new Step("embed.size", "embedSize", "one known sentence gives a vector of the size Core's index holds", 0, String.valueOf(EMBED_PORT)).quick(),
                new Step("embed.near", "embedNear", "two near sentences are nearer than a far one", 0, String.valueOf(EMBED_PORT))),
            new Part("Knowledge", CHAT,
                new Step("know.open", "launch", "Chat opens", 0, CHAT).quick(),
                new Step("know.find", "hook", "the Library's search finds a known built-in card by its words and with Croatian letters", 0, "chat", "library.find", LIBRARY_FIND).quick(),
                new Step("know.exam", "findExam", "the search gives the right card for questions asked in a person's own words, and sets its bars for this phone's models", 0),
                new Step("know.card", "nsCard", "a test card is written to " + TEST_NS + ", read back and deleted", 0)),
            new Part("Chat", CHAT,
                new Step("chat.model", "model", "a chat model is installed for 8080", 0).quick(),
                new Step("chat.open", "launch", "Chat opens", 0, CHAT).quick(),
                new Step("chat.ask", "hook", "\"2+2\" is answered with 4 (Chat's local path, 8080)", 180_000, "chat", "chat.ask", "2+2|(^|[^0-9])4([^0-9]|$)").quick(),
                new Step("chat.second", "hook", "one more fixed question gets its known short answer", 180_000, "chat", "chat.ask", "What is the capital of France? One word.|paris"))));
        /* the engines through their asks (kernel/page MeridianEngines): each is asked something harmless and real, and the form of
           its answer is checked, so an engine nobody is connected to is found here and not by the owner */
        all.add(new Part("Engines", CHAT,
            new Step("engines.list", "asks", "every ask of every engine is answered by at least one app's page", 0).quick(),
            new Step("engines.open", "launch", "Chat opens", 0, CHAT).quick(),
            ask("chat", "knowledge.find").quick(), ask("chat", "run.job").quick(), ask("chat", "run.script").quick(), ask("chat", "run.model"), ask("chat", "models.choose").quick(), ask("chat", "phone.read").quick(), ask("chat", "assurance.health").quick(),
            ask("chat", "knowledge.choose"), ask("chat", "models.state"), ask("chat", "phone.do"), ask("chat", "assurance.selftest"),
            ask("chat", "models.serve"), ask("chat", "media.make"), ask("chat", "media.diagram"), ask("chat", "research.read"),
            ask("chat", "knowledge.brief").quick(), ask("chat", "knowledge.reply"), ask("chat", "knowledge.translate"), ask("chat", "repair.doctor").quick(), ask("chat", "research.web").quick(), ask("chat", "research.keep"),
            ask("chat", "models.ready").quick(), ask("chat", "models.answer"), ask("chat", "models.better"), ask("chat", "models.adapter"),
            new Step("engines.parallel", "launch", "Parallel opens", 0, PARALLEL).quick(),   /* asked in the background Android has it asleep: 70 s a question and no answer */
            ask("parallel", "run.tools"), ask("parallel", "run.code"), ask("parallel", "build.look").quick(), ask("parallel", "aurora.tools").quick(), ask("parallel", "aurora.tool").quick(), ask("parallel", "repair.diagnose"), ask("parallel", "repair.fix")));
        all.add(new Part("Fixer", PARALLEL,
            new Step("fixer.open", "launch", "Parallel opens", 0, PARALLEL).quick(),
            new Step("fixer.diagnose", "hook", "Diagnose writes its report for a fixed error", 90_000, "parallel", "fixer.diagnose", BROKEN).quick(),
            new Step("fixer.template", "hook", "a fixed broken snippet is repaired by a template and the Sandbox proves it (no model)", FIXER_MS, "parallel", "fixer.template", SNIPPET)));
        all.add(new Part("Coder", PARALLEL,
            new Step("coder.project", "projectMake", "a small project with a failing check is made in " + PROJECT, 0).quick(),
            new Step("coder.open", "launch", "Parallel opens", 0, PARALLEL).quick(),
            new Step("coder.fix", "hook", "the Coder fixes it (learned fixes or the model) and the check passes; Undo puts it back", CODER_MS, "parallel", "coder.fix", PROJECT).quick(),
            new Step("coder.undone", "projectCheck", "after Undo the project's check fails again, as it did before", 0).quick(),
            new Step("coder.clean", "projectRemove", "the project is removed", 0).quick()));
        all.add(new Part("Labs", PARALLEL,
            new Step("labs.open", "launch", "Parallel opens", 0, PARALLEL).quick(),
            new Step("labs.phone", "hook", "the Test tab's read-only phone checks run", 90_000, "parallel", "labs.phone", "").quick(),
            new Step("labs.selfcheck", "hook", "the Android Lab's own self-check (MeridianAndroidLab.selfCheck) passes", 0, "parallel", "labs.selfcheck", "").quick(),
            new Step("labs.avf", "hook", "the Android VM tab reads this phone's AVF support", 0, "parallel", "labs.avf", "")));
        all.add(new Part("Media", PARALLEL,
            new Step("media.open", "launch", "Parallel opens", 0, PARALLEL).quick(),
            new Step("media.disc", "hook", "the ready picture Disc renders and the model-free picture check passes for it", 0, "parallel", "media.disc", "").quick(),
            new Step("media.colour", "hook", "a scene with a named colour passes the check and one missing that colour fails it (both expected)", 0, "parallel", "media.colour", "")));
        all.add(new Part("Aurora", PARALLEL,
            new Step("aurora.open", "launch", "Parallel opens (Aurora's front door is on its page)", 0, PARALLEL).quick(),
            new Step("aurora.route", "hook", "\"" + DOOR_ASK + "\" goes to the Coder and arrives filled in; small talk stays Chat's", 0, "parallel", "door.route", DOOR_ASK).quick()));
        all.add(new Part("NullCloud", NULLCLOUD,
            new Step("nullcloud.open", "launch", "NullCloud opens", 0, NULLCLOUD).quick(),
            new Step("nullcloud.read", "hook", "a fixed pasted text is summarised without the internet", 180_000, "nullcloud", "nullcloud.read", READ_TEXT).quick()));
        all.add(new Part("Gaming", GAMING,
            new Step("gaming.open", "launch", "Gaming opens", 0, GAMING).quick(),
            new Step("gaming.telemetry", "hook", "its telemetry shows live readings that change between two looks", 0, "gaming", "gaming.telemetry", "").quick()));
        all.add(new Part("Recovery", GAMING,
            new Step("recovery.gaming", "recover", "Gaming is force-stopped (qa.stop) and reopened; its saved state comes back and the bus answers again", 0, "gaming", GAMING).quick()));
        /* a finger reaches the controls (SELFTEST-RECON outcome A or B): the first scenario's taps, Full only */
        for (Part p : first()) if (!p.name.equals("Core")) {
            List<Step> touch = new ArrayList<>();
            for (Step s : p.steps) if (!"model".equals(s.kind)) touch.add(new Step("touch." + s.name, s.kind, s.expect, s.waitMs, s.values));
            all.add(new Part("Touch", p.pkg, touch.toArray(new Step[0])));
        }
        /* every button, box and list of every app, once, in practice (care/walk): last, because each app is loaded again for it */
        all.add(new Part("Buttons", "com.meridian.core",
            walk("chat", CHAT), walk("parallel", PARALLEL), walk("nullcloud", NULLCLOUD), walk("gaming", GAMING), walk("core", "com.meridian.core")));
        all.add(new Part("Setup", "com.meridian.core",
            new Step("setup.inventory", "inventory", "every part setup installs is in place in Termux", 0).quick()));
        if (size == Size.FULL) return all;
        List<Part> out = new ArrayList<>();
        for (Part p : all) {
            List<Step> q = new ArrayList<>(); for (Step s : p.steps) if (s.quick) q.add(s);
            if (!q.isEmpty()) out.add(new Part(p.name, p.pkg, q.toArray(new Step[0])));
        }
        return out;
    }

    /** one engine asked something harmless on an app's page (update/setup meridian-selftest.js has what is asked and what a good answer is) */
    private static Step ask(String app, String ask) {
        return new Step("engines." + ask, "ask", "the " + ask.substring(0, ask.indexOf('.')) + " engine answers " + ask + " as it should", 70_000, app, "engine.ask", ask);
    }

    /** how long one app's walk may take, minutes */
    static final int WALK_MIN = 10;
    private static Step walk(String app, String pkg) {
        return new Step("buttons." + app, "walk", "every control of " + app + " is tapped once in practice: each does something, none breaks, none is covered", WALK_MIN * 60_000L, app, pkg);
    }

    /** Canonical ordered lowercase names of every Part in the whole-family scenario. */
    public static List<String> partNames() {
        List<String> out = new ArrayList<>();
        for (Part p : scenario(Size.FULL)) {
            String n = p.name.toLowerCase(Locale.ROOT);
            if (!out.contains(n)) out.add(n);
        }
        return Collections.unmodifiableList(out);
    }

    /** True when scope is null/blank/all/quick/full or a comma/space-separated list of known Part names. */
    public static boolean isValidScope(String scope) {
        if (scope == null) return true;
        String t = scope.trim().toLowerCase(Locale.ROOT);
        if (t.isEmpty() || "all".equals(t) || "quick".equals(t) || "full".equals(t)) return true;
        Set<String> known = new LinkedHashSet<>(partNames());
        String[] toks = t.split("[,\\s]+");
        int count = 0;
        for (String tok : toks) {
            if (tok.isEmpty()) continue;
            count++;
            if (!known.contains(tok)) return false;
        }
        return count > 0;
    }

    /** Scoped scenario: null/blank/all/quick/full returns scenario(size); otherwise only the requested Parts in canonical order. */
    public static List<Part> scenario(Size size, String scope) {
        Size actual = size == null ? Size.QUICK : size;
        if (scope == null) return scenario(actual);
        String t = scope.trim().toLowerCase(Locale.ROOT);
        if (t.isEmpty() || "all".equals(t) || "quick".equals(t) || "full".equals(t)) return scenario(actual);
        Set<String> known = new LinkedHashSet<>(partNames());
        Set<String> want = new LinkedHashSet<>();
        List<String> unknown = new ArrayList<>();
        for (String tok : t.split("[,\\s]+")) {
            if (tok.isEmpty()) continue;
            if (!known.contains(tok)) unknown.add(tok);
            else want.add(tok);
        }
        if (!unknown.isEmpty() || want.isEmpty()) {
            throw new IllegalArgumentException("unknown self-test scope: " + (unknown.isEmpty() ? scope : String.join(", ", unknown)));
        }
        List<Part> base = scenario(actual);
        List<Part> out = new ArrayList<>();
        Set<String> matched = new LinkedHashSet<>();
        for (Part p : base) {
            String low = p.name.toLowerCase(Locale.ROOT);
            if (want.contains(low)) { out.add(p); matched.add(low); }
        }
        if (matched.size() < want.size() && actual != Size.FULL) {
            for (Part p : scenario(Size.FULL)) {
                String low = p.name.toLowerCase(Locale.ROOT);
                if (want.contains(low) && !matched.contains(low)) out.add(p);
            }
        }
        return out;
    }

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
                new Step("fixer.report", "wait", "Diagnose shows its report", 90000, "PARALLEL (DIAGNOSIS|DIAGNOSTIC|CODE CHECK) #")));
    }

    /* ------------------------------------------------------------------ one run */

    /** What one step ended with. */
    public static final class Result {
        public final String area, step, expect; public final Verdict verdict; public final String detail; public final long tookMs;
        Result(String area, String step, String expect, Verdict verdict, String detail, long tookMs) { this.area = area; this.step = step; this.expect = expect; this.verdict = verdict; this.detail = detail; this.tookMs = tookMs; }
    }

    private final Device d; private final Sink sink; private final Advisor advisor;
    private final List<Result> results = new ArrayList<>();
    private final List<String> evidence = new ArrayList<>();
    /** what the run made (a started model, a test card) and what it removed again; the report says both */
    private final List<String> made = new ArrayList<>(), removed = new ArrayList<>(), pauses = new ArrayList<>();
    private String size = "";
    private Set<String> before = Collections.emptySet();
    private long started;
    private String stoppedReason = null;
    private boolean userTookOver = false, afterSelfHome = false, projectCreated = false;
    private final List<String> activeCards = new ArrayList<>();
    private final List<Integer> activePorts = new ArrayList<>();
    static final long POLL_MS = 1500;
    static final int DUMP_KEEP = 4000, LOG_KEEP = 3000, START_LOG_KEEP = 60_000;
    /** when a cold start is looked at, ms after the launch */
    static final long[] START_LOOKS = { 2_000, 5_000, 10_000, 15_000 };

    public SelfTest(Device d, Sink sink, Advisor advisor) { this.d = d; this.sink = sink; this.advisor = advisor; }

    public List<Result> results() { return Collections.unmodifiableList(results); }

    /** Runs one size of the whole-family scenario and returns the report. */
    public String run(Size sz, String header) { size = sz == Size.FULL ? "Full" : "Quick"; return run(scenario(sz), header); }

    /** Runs a scoped subset (or all parts when scope is blank/all) of one size and returns the report. */
    public String run(Size sz, String scope, String header) {
        Size actual = sz == null ? Size.QUICK : sz;
        List<Part> parts = scenario(actual, scope);
        String t = scope == null ? "" : scope.trim().toLowerCase(Locale.ROOT);
        boolean scoped = !t.isEmpty() && !"all".equals(t) && !"quick".equals(t) && !"full".equals(t);
        if (scoped) {
            List<String> names = new ArrayList<>();
            for (Part p : parts) { String n = p.name.toLowerCase(Locale.ROOT); if (!names.contains(n)) names.add(n); }
            size = (actual == Size.FULL ? "Full" : "Quick") + " (" + String.join(",", names) + ")";
        } else {
            size = actual == Size.FULL ? "Full" : "Quick";
        }
        return run(parts, header);
    }

    /**
     * Runs the parts in order and returns the report.
     * - A FAIL keeps its evidence and ends its own part; the phone goes HOME and the next part runs.
     * - A BLOCKED part is skipped; Core's part blocked or failed (no helper, the screen locked) ends the run.
     * - Before each step the guard reads the battery and the heat: the run pauses while either is out of bounds, and stops
     *   when that lasts longer than PAUSE_MAX_MS.
     */
    public String run(List<Part> parts, String header) {
        started = d.now();
        String stop = null;
        int totalSteps = 0, stepIdx = 0;
        for (Part p : parts) totalSteps += p.steps.size();
        try {
            for (Part p : parts) {
                if (stoppedReason != null) {
                    for (Step s : p.steps) keep(p, s, Verdict.SKIPPED, "not run: " + stoppedReason, 0);
                    continue;
                }
                if (stop != null) { for (Step s : p.steps) keep(p, s, Verdict.SKIPPED, stop, 0); continue; }
                String skipRest = null;
                for (Step s : p.steps) {
                    if (stoppedReason != null) { keep(p, s, Verdict.SKIPPED, "not run: " + stoppedReason, 0); continue; }
                    String sw = stopWhy(s.kind);
                    if (sw != null) { keep(p, s, Verdict.STOPPED, sw, 0); continue; }
                    if (stop == null && skipRest == null && !"helper".equals(s.kind) && !ALWAYS.contains(s.kind)) {
                        String why = guard();
                        if (stoppedReason != null) { keep(p, s, Verdict.STOPPED, stoppedReason, 0); continue; }
                        if (why != null) stop = "not run: the run stopped while paused (" + why + ")";
                    }
                    if ((stop != null || skipRest != null) && !ALWAYS.contains(s.kind)) { keep(p, s, Verdict.SKIPPED, stop != null ? stop : skipRest, 0); continue; }
                    sink.starting(d.now(), s.name, ++stepIdx, totalSteps);
                    long t0 = d.now();
                    String[] o;
                    try { o = act(s); } catch (RuntimeException e) { o = new String[] { "FAIL", "the step threw " + e.getClass().getSimpleName() + ": " + e.getMessage() }; }
                    Verdict v = Verdict.valueOf(o[0]);
                    keep(p, s, v, o[1], d.now() - t0);
                    if (v == Verdict.STOPPED) { if (stoppedReason == null) stoppedReason = o[1]; continue; }
                    if (v == Verdict.FAIL && ALONE.contains(s.kind)) { if (!"startup".equals(s.kind)) collect(s, p, true); }   /* startup keeps its own, fuller evidence */   /* a check that stands alone: the next one still runs */
                    else if (v == Verdict.FAIL) {
                        collect(s, p, true);
                        if (p.name.equals("Core")) stop = "not run: the run stopped earlier"; else { skipRest = "not run: an earlier step of " + p.name + " failed"; home(); }
                    } else if (v == Verdict.BLOCKED && !ALONE.contains(s.kind)) {
                        /* a page step blocked because the dump shows nothing inside the page: its dump, screenshot and log
                           are kept too, so the report proves what uiautomator saw (no model is asked: nothing failed) */
                        if (PAGE_STEPS.contains(s.kind)) collect(s, p, false);
                        if (p.name.equals("Core")) stop = "not run: the run stopped earlier"; else skipRest = "not run: this part is blocked";
                    }
                }
            }
        } finally {
            /* Stop interrupts this thread to end a wait at once. The undo below waits too (a port until it is down, a job until
               it answered): with the interrupt still set each of those waits would throw and the undo would not be confirmed. */
            Thread.interrupted();
            undoActive();
            if (!userTookOver) home();   /* the safe end: leave on home unless the user switched to another app */
        }
        return report(header);
    }

    private void home() { if (d.helper()) { afterSelfHome = true; d.op("qa.key", "KEYCODE_HOME"); } }

    /** null when the run may continue; otherwise sets stoppedReason (user pressed Stop or switched to a non-Meridian app) */
    private String stopWhy(String upcomingKind) {
        if (stoppedReason != null) return stoppedReason;
        if (d.stopped()) { stoppedReason = "stopped by user"; return stoppedReason; }
        if (d.helper() && !"helper".equals(upcomingKind)) {
            Answer top = d.op("qa.top");
            if (top != null && top.ok()) {
                String pkg = field(top.out, "PKG");
                if (!pkg.isEmpty()) {
                    if (pkg.startsWith("com.meridian.")) afterSelfHome = false;
                    else if (!(afterSelfHome && ("launch".equals(upcomingKind) || pkg.equals(d.homeApp())))) {   /* the home screen it went to itself */
                        userTookOver = true;
                        stoppedReason = "user switched to " + pkg;
                        return stoppedReason;
                    }
                }
            }
        }
        return null;
    }

    /** interruptible sleep: checks Stop frequently so a mid-step Stop halts immediately */
    private boolean pauseMs(long ms) {
        long rem = ms;
        while (rem > 0) {
            if (stoppedReason != null || d.stopped()) {
                if (stoppedReason == null) stoppedReason = "stopped by user";
                return true;
            }
            long chunk = Math.min(rem, 250L);
            d.sleep(chunk);
            rem -= chunk;
        }
        return stopWhy(null) != null;
    }

    /** undoes any in-progress mutations (test card, started model port, temp Coder project) left active when stopped */
    private void undoActive() {
        for (String key : new ArrayList<>(activeCards)) {
            Answer del = d.core("ns.del", TEST_NS, key);
            if (del.ok() && field(d.core("ns.get", TEST_NS, key).out, "VALUE").isEmpty()) {
                activeCards.remove(key);
                removed("the test card " + TEST_NS + "/" + key + " (deleted, checked gone)");
            }
        }
        for (Integer port : new ArrayList<>(activePorts)) {
            Answer a = d.core("port.stop", String.valueOf(port));
            if (a.ok()) {
                activePorts.remove(port);
                removed("the model on " + port + " (stopped again)");
            }
        }
        if (projectCreated) projectRemove();
    }

    /** null when the phone may go on; else waits (pausing, said in the record) and gives the reason once the wait ran out */
    private String guard() {
        String why = tooLowOrHot(), first = why;
        if (why == null) return null;
        long t0 = d.now();
        pauses.add(stampTime(t0) + " paused: " + why);
        sink.evidence(t0, "selftest.pause", "paused", why);
        while (why != null && d.now() - t0 < PAUSE_MAX_MS) { if (pauseMs(PAUSE_POLL_MS)) return stoppedReason; why = tooLowOrHot(); }
        if (why != null) { pauses.add(stampTime(d.now()) + " stopped: still " + why + " after " + secs(d.now() - t0)); return why; }
        pauses.add(stampTime(d.now()) + " went on after " + secs(d.now() - t0) + " (was: " + first + ")");
        return null;
    }
    /** the battery under LOW_BATTERY %, or the phone hot by Core's own reading (thermal status, battery temperature) */
    String tooLowOrHot() {
        Answer g = d.core("guard");
        if (!g.ok()) return null;   /* Core gave no reading: the run goes on, the report has no pause */
        int bat = num(field(g.out, "BATTERY"), -1), th = num(field(g.out, "THERMAL"), -1);
        double t = dec(field(g.out, "TEMP"), 0);
        if (bat >= 0 && bat < LOW_BATTERY) return "battery " + bat + " % (under " + LOW_BATTERY + " %)";
        if (th >= HOT_THERMAL) return "the phone is hot (thermal status " + th + ")";
        if (t >= HOT_C) return "the phone is hot (battery " + t + " °C)";
        return null;
    }

    private void keep(Part p, Step s, Verdict v, String detail, long took) {
        results.add(new Result(p.name, s.name, s.expect, v, detail, took));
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
                if ("0".equals(field(d.core("installed", s.values[0]).out, "INSTALLED"))) return blocked(s.values[0] + " is not installed on this phone. To unblock: install it from the family's release, then run again.");
                afterSelfHome = false;
                Answer a = d.op("app.launch", s.values[0]);
                if (!a.ok()) return fail("it did not open: " + tail(a.err + " " + a.out, 200));
                if (pauseMs(2000)) return stopped(stoppedReason);
                return ok("opened " + s.values[0]);
            }
            case "tap": case "tapIf": case "send": {
                Look l = look(s.waitMs, s.values);
                if (stoppedReason != null) return stopped(stoppedReason);
                if (l.blocked != null) return blocked(l.blocked);
                if (l.node == null) return "tapIf".equals(s.kind) ? ok("its tab is not on screen; the page that is open is used") : fail("not on screen after " + s.waitMs / 1000 + " s: " + String.join(" or ", s.values));
                if ("send".equals(s.kind)) before = texts(l.nodes);   /* what was on screen before the answer */
                Answer a = d.op("qa.tap", String.valueOf(Math.max(0, l.node.cx())), String.valueOf(Math.max(0, l.node.cy())));
                if (!a.ok()) return fail("the tap did not go through: " + tail(a.err, 200));
                if (pauseMs(800)) return stopped(stoppedReason);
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
                    if (stopWhy(null) != null) return stopped(stoppedReason);
                    List<Node> ns = nodes(dump());
                    if (emptyPage(ns)) return blocked("the dump shows nothing inside the page, so its text cannot be read here");
                    for (Node n : ns) {
                        String w = n.words();
                        if (w.isEmpty() || ("answer".equals(s.kind) && before.contains(w))) continue;
                        if (want.matcher(w).find()) return ok("on screen: " + tail(w.replace('\n', ' '), 200));
                    }
                    if (d.now() >= end) return fail("not on screen after " + s.waitMs / 1000 + " s");
                    if (pauseMs(POLL_MS)) return stopped(stoppedReason);
                }
            }
            case "services": {
                Answer a = d.core("services");
                if (!a.ok()) return fail("Core could not list its services: " + tail(a.err, 200));
                List<String> up = new ArrayList<>(), down = new ArrayList<>();
                for (String l : a.out.split("\n")) { l = l.trim(); if (l.startsWith("UP ")) up.add(l.substring(3)); else if (l.startsWith("DOWN ")) down.add(l.substring(5)); }
                if (up.isEmpty() && down.isEmpty()) return fail("Core listed no services");
                return down.isEmpty() ? ok("up: " + String.join(", ", up)) : fail("down: " + String.join(", ", down) + (up.isEmpty() ? "" : "; up: " + String.join(", ", up)));
            }
            case "governor": {
                Answer a = d.core("governor");
                String st = field(a.out, "STATE");
                return a.ok() && !st.isEmpty() ? ok(tail(st, 300)) : fail("the Governor's state did not read: " + tail(a.err.isEmpty() ? a.out : a.err, 200));
            }
            case "line": {
                Answer a = d.core("line");
                String why = field(a.out, "WHY"); long on = num(field(a.out, "LINE_US"), 0), alone = num(field(a.out, "ALONE_US"), 0);
                if (on <= 0) return fail("commands do not go over the open line: " + tail(why.isEmpty() ? a.err : why, 200) + (alone > 0 ? ". Each goes to Termux by itself, " + alone / 1000 + " ms a command" : ""));
                return ok("a command takes " + String.format(java.util.Locale.ROOT, "%.1f", on / 1000.0) + " ms on the line" + (alone > 0 ? ", " + alone / 1000 + " ms by itself" : ""));
            }
            case "gate": {
                Answer a = d.core("gate"); long held = num(field(a.out, "RULES"), 0); String lost = field(a.out, "WHY");
                return a.ok() && held > 0 && lost.isEmpty() ? ok(held + " of " + held + " rules of the gate held") : fail(lost.isEmpty() ? "the gate did not open: " + tail(a.err, 200) : "this rule of the gate did not hold: " + lost);
            }
            case "port": return port(Integer.parseInt(s.values[0]));
            case "bus": return bus();
            case "asks": return asks();
            case "ask": {
                String[] v = hook(s.values[0], s.values[1], s.values[2], s.waitMs);
                return v[0].equals("PASS") && v[1].contains(NOT_IN_BUILD) ? skipped(s.values[2] + " is not in this build") : v;
            }
            case "walk": return walkOf(s.values[0], s.values[1], s.waitMs);
            case "hook": return hook(s.values[0], s.values[1], s.values.length > 2 ? s.values[2] : "", s.waitMs > 0 ? s.waitMs : HOOK_MS);
            case "embedSize": return embedSize(Integer.parseInt(s.values[0]));
            case "embedNear": return embedNear(Integer.parseInt(s.values[0]));
            case "nsCard": return nsCard();
            case "findExam": return findExam();
            case "projectMake": return projectMake();
            case "recover": return recover(s.values[0], s.values[1]);
            case "startup": return startup(s, s.values[0], s.values[1]);
            case "projectCheck": return projectCheck();
            case "projectRemove": return projectRemove();
            case "inventory": return inventory();
            default: return fail("unknown step kind " + s.kind);
        }
    }

    /* ------------------------------------------------------------------ the page hook */

    /** one of a page's own checks, asked through the bus; a hook proves the page's logic, not that a finger reaches it */
    private String[] hook(String app, String check, String arg, long waitMs) {
        Answer a = d.hook(app, check, arg, waitMs);
        if (!a.ok()) return fail(app + " did not answer its " + check + " check within " + waitMs / 1000 + " s" + (a.err.isEmpty() ? "" : ": " + tail(a.err, 200))
            + ". If " + app + " is older than this Core, update the family and run again.");
        String said = field(a.out, "SAID"), took = secs(num(field(a.out, "MS"), 0L));
        if ("1".equals(field(a.out, "BLOCKED"))) return blocked(said);
        return "1".equals(field(a.out, "OK")) ? ok("by the page's hook, not by touch (" + took + "): " + said) : fail("by the page's hook (" + took + "): " + said);
    }

    static final String NOT_IN_BUILD = "not in this build";
    private static final Pattern HERE = Pattern.compile("here: ([a-z. -]*)\\| all: ([a-z. -]*)");

    /** every installed app is opened and says which asks its page answers; an ask that no app answers is a disconnected engine */
    private String[] asks() {
        Set<String> all = new java.util.TreeSet<>(), here = new java.util.TreeSet<>(); List<String> bad = new ArrayList<>(), seen = new ArrayList<>(), absent = new ArrayList<>();
        for (String[] app : APPS) {
            if (stopWhy(null) != null) return stopped(stoppedReason);
            if ("0".equals(field(d.core("installed", app[1]).out, "INSTALLED"))) { absent.add(app[0]); continue; }
            afterSelfHome = false;
            Answer open = d.op("app.launch", app[1]);
            if (!open.ok()) { bad.add(app[0] + " did not open"); continue; }
            if (pauseMs(2000)) return stopped(stoppedReason);
            Answer a = d.hook(app[0], "engine.list", "", HOOK_MS);
            Matcher m = HERE.matcher(field(a.out, "SAID"));
            if (!a.ok() || !m.find()) { bad.add(app[0] + " did not say which engines it has"); continue; }
            for (String x : m.group(1).trim().split("\\s+")) if (!x.isEmpty()) here.add(x);
            for (String x : m.group(2).trim().split("\\s+")) if (!x.isEmpty()) all.add(x);
            seen.add(app[0]);
        }
        home();
        String more = absent.isEmpty() ? "" : "; not installed: " + String.join(", ", absent);
        if (seen.isEmpty() && bad.isEmpty()) return skipped("no family app is installed besides Core" + more);
        if (!bad.isEmpty()) return fail(String.join("; ", bad) + more + ". An app older than this Core has no such check yet: update the family and run again.");
        all.removeAll(here);
        if (all.isEmpty()) return ok(here.size() + " asks, each answered on a page of " + String.join(", ", seen) + more);
        if (!absent.isEmpty()) return blocked("nobody here answers " + String.join(", ", all) + more + ". To unblock: install the missing app, then run again.");
        return fail("disconnected, no app answers: " + String.join(", ", all));
    }

    /** one app's button walk (care/walk): opened, started, and asked for its result until it has one. The page is away while it
     *  walks (it was loaded again in practice, where it answers nobody), so its answer comes when it is itself again */
    private String[] walkOf(String app, String pkg, long maxMs) {
        if (!"com.meridian.core".equals(pkg) && "0".equals(field(d.core("installed", pkg).out, "INSTALLED"))) return skipped(app + " is not installed");
        afterSelfHome = false;
        Answer open = d.op("app.launch", pkg);
        if (!open.ok()) return fail(app + " did not open: " + tail(open.err, 200));
        if (pauseMs(3000)) return stopped(stoppedReason);
        Answer on = d.hook(app, "walk.start", String.valueOf(maxMs / 60_000L), HOOK_MS);
        if (!on.ok() || !"1".equals(field(on.out, "OK"))) return fail(app + " did not start its walk: " + tail(on.ok() ? field(on.out, "SAID") : on.err, 200) + ". An app older than this Core has none yet: update the family and run again.");
        long end = d.now() + maxMs + 90_000L;
        if (pauseMs(4000)) return stopped(stoppedReason);
        while (d.now() < end) {
            if (stopWhy(null) != null) return stopped(stoppedReason);
            Answer a = d.hook(app, "walk.result", "", Math.min(20_000L, Math.max(1_000L, end - d.now())));
            String said = field(a.out, "SAID");
            if (a.ok() && !said.startsWith("still walking")) return "1".equals(field(a.out, "OK")) ? ok(said) : fail(said);
            if (pauseMs(2000)) return stopped(stoppedReason);
        }
        return fail(app + " did not come back from its walk within " + (maxMs / 60_000L) + " minutes: its page closed or hangs");
    }

    /** one cold start, recorded whole: the app is force-stopped and launched; at each look a screenshot and what is on
     *  the screen; then the app's log, kept long whether it passed or not. Looking takes time itself, so each line says when
     *  the look really began. */
    private String[] startup(Step s, String app, String pkg) {
        if ("0".equals(field(d.core("installed", pkg).out, "INSTALLED"))) return skipped(app + " is not installed");
        Answer stop = d.op("qa.stop", pkg);
        if (!stop.ok()) return fail("the force-stop did not go through: " + tail(stop.err + " " + stop.out, 200));
        if (pauseMs(1500)) return stopped(stoppedReason);
        afterSelfHome = false;
        long t0 = d.now();
        Answer open = d.op("app.launch", pkg);
        if (!open.ok()) return fail(app + " did not open: " + tail(open.err, 200));
        StringBuilder looks = new StringBuilder();
        long shown = -1;
        for (long at : START_LOOKS) {
            long wait = t0 + at - d.now();
            if (wait > 0 && pauseMs(wait)) return stopped(stoppedReason);
            long began = d.now() - t0;
            Answer shot = d.op("qa.shot", "selftest-" + stamp(started) + "-" + s.name.replace('.', '-') + "-" + at / 1000 + "s");
            boolean web = false; int items = 0;
            for (Node n : nodes(dump())) { if (n.cls.endsWith("WebView")) web = true; else if (web && !n.words().isEmpty()) items++; }
            if (items > 0 && shown < 0) shown = began;
            looks.append("at ").append(secs(began)).append(": ").append(!web ? "no page on the screen" : items + " items with text inside the page")
                 .append(shot.ok() ? ", " + shot.out.trim() : ", no screenshot").append('\n');
        }
        note(s.name, "cold start", looks.toString());
        note(s.name, "full log of " + pkg, tail(d.op("qa.log", pkg).out, START_LOG_KEEP));
        return shown < 0 ? fail(app + " showed no page text within 15 s") : ok("page text first seen at the look " + secs(shown) + " after launch");
    }

    /** Recovery: the app's saved state before, a force-stop (qa.stop), the app opened again, the bus answers, the state is back */
    private String[] recover(String app, String pkg) {
        if ("0".equals(field(d.core("installed", pkg).out, "INSTALLED"))) return skipped(app + " is not installed");
        Answer before = d.hook(app, "state", "", HOOK_MS);
        if (!before.ok()) return fail(app + " did not say its state before the stop: " + tail(before.err, 120));
        if (stopWhy(null) != null) return stopped(stoppedReason);
        Answer stop = d.op("qa.stop", pkg);
        if (!stop.ok()) return fail("the force-stop did not go through: " + tail(stop.err + " " + stop.out, 200));
        if (pauseMs(1500)) return stopped(stoppedReason);
        afterSelfHome = false;
        Answer open = d.op("app.launch", pkg);
        if (!open.ok()) return fail(app + " did not open again after the stop: " + tail(open.err, 200));
        if (pauseMs(3000)) return stopped(stoppedReason);
        Answer ping = d.hook(app, "ping", "", HOOK_MS);
        if (!ping.ok() || !"1".equals(field(ping.out, "OK"))) return fail(app + " opened again, but the bus did not reconnect: no answer to a ping");
        Answer after = d.hook(app, "state", "", HOOK_MS);
        String a = field(before.out, "SAID"), b = field(after.out, "SAID");
        return a.equals(b) ? ok("stopped, opened again, the bus answered (" + secs(num(field(ping.out, "MS"), 0L)) + "), its saved state came back (" + a + ")")
            : fail("opened again and the bus answered, but its saved state changed: before " + a + ", after " + b);
    }

    /** Core's round trip over the bus: each installed app is opened and answers a ping on evr.qa */
    private String[] bus() {
        List<String> ok = new ArrayList<>(), bad = new ArrayList<>(), absent = new ArrayList<>();
        for (String[] app : APPS) {
            if (stopWhy(null) != null) return stopped(stoppedReason);
            if ("0".equals(field(d.core("installed", app[1]).out, "INSTALLED"))) { absent.add(app[0]); continue; }
            afterSelfHome = false;
            Answer open = d.op("app.launch", app[1]);
            if (!open.ok()) { bad.add(app[0] + " did not open"); continue; }
            if (pauseMs(2000)) return stopped(stoppedReason);
            Answer a = d.hook(app[0], "ping", "", HOOK_MS);
            if (a.ok() && "1".equals(field(a.out, "OK"))) ok.add(app[0] + " " + secs(num(field(a.out, "MS"), 0L)));
            else bad.add(app[0] + " did not answer" + (a.err.isEmpty() ? "" : " (" + tail(a.err, 80) + ")"));
        }
        home();
        String more = (absent.isEmpty() ? "" : "; not installed: " + String.join(", ", absent));
        if (ok.isEmpty() && bad.isEmpty()) return skipped("no family app is installed besides Core" + more);
        return bad.isEmpty() ? ok("answered: " + String.join(", ", ok) + more) : fail(String.join("; ", bad) + (ok.isEmpty() ? "" : "; answered: " + String.join(", ", ok)) + more
            + ". An app older than this Core has no hook yet: update the family and run again.");
    }

    /* ------------------------------------------------------------------ Core's own checks (no screen) */

    /** one model port: health, or started the normal way; a tiny fixed prompt (a vector on an embedding port); load time,
        tokens per second, free RAM before and after; stopped again when the run started it */
    private String[] port(int port) {
        Answer info = d.core("port.info", String.valueOf(port));
        if (!info.ok()) return fail("Core could not read port " + port + ": " + tail(info.err, 200));
        String model = field(info.out, "MODEL"), kind = field(info.out, "KIND"); boolean embed = "embed".equals(kind);
        if (model.isEmpty()) return skipped("no model is set for " + port + ", so there is nothing to test");
        if ("0".equals(field(info.out, "FILE"))) return blocked(model + " is not in Termux's models folder. To unblock: download it in Core › Models, then run again.");
        long before = num(field(d.core("mem").out, "AVAIL_MB"), -1);
        Up up = up(port, field(info.out, "HEALTH"));
        if (up.verdict != null) { down(port, up); return up.verdict; }
        String[] v;
        try {
            if ("rerank".equals(kind)) {
                double[] sc = vec("VEC=" + field(d.core("port.rerank", String.valueOf(port), NEAR_A, NEAR_B, FAR).out, "SCORES"));
                v = sc.length == 2 && sc[0] > sc[1] ? ok(model + String.format(Locale.ROOT, ": ranks the near text first (%.3f over %.3f)", sc[0], sc[1]))
                    : fail(model + " did not rank the near text first: " + Arrays.toString(sc));
            } else if (embed) {
                Answer e = d.core("port.embed", String.valueOf(port), NEAR_A);
                int dim = vec(e.out).length;
                v = e.ok() && dim > 0 ? ok(model + ": a vector of " + dim) : fail(model + " gave no vector: " + tail(e.err.isEmpty() ? e.out : e.err, 200));
            } else {
                Answer a = d.core("port.ask", String.valueOf(port), PROMPT);
                String text = field(a.out, "TEXT"); long toks = num(field(a.out, "TOKENS"), 0), ms = num(field(a.out, "MS"), 0);
                String speed = toks > 0 && ms > 0 ? String.format(Locale.ROOT, ", %.1f tokens/s", toks * 1000.0 / ms) : "";
                v = !a.ok() ? fail(model + " did not answer: " + tail(a.err, 200))
                    : Pattern.compile(PROMPT_OK).matcher(text).find() ? ok(model + " answered \"" + tail(text, 60) + "\"" + speed)
                    : fail(model + " answered without OK: \"" + tail(text, 120) + "\"");
            }
            long after = num(field(d.core("mem").out, "AVAIL_MB"), -1);
            String extra = (up.loadMs > 0 ? ", loaded in " + secs(up.loadMs) : ", it was already running") + (before >= 0 && after >= 0 ? ", free RAM " + before + " → " + after + " MB" : "");
            v = new String[] { v[0], v[1] + extra };
        } finally { down(port, up); }
        return up.started && v[0].equals("PASS") ? new String[] { v[0], v[1] + ", stopped again" } : v;
    }

    /** a port the step needs: up already, or started now (and then stopped again by down) */
    private static final class Up { String[] verdict; boolean started; long loadMs; final List<String> evicted = new ArrayList<>(); }
    private Up up(int port, String health) {
        Up u = new Up();
        if ("UP".equals(health) || "BUSY".equals(health)) return u;
        long t0 = d.now();
        Answer st = d.core("port.start", String.valueOf(port));
        String state = field(st.out, "STATE"), why = field(st.out, "WHY");
        for (String e : field(st.out, "EVICTED").split(",")) if (!e.trim().isEmpty()) {
            u.evicted.add(e.trim()); made(e.trim() + " stopped by Core's residency to make room for " + port);
        }
        if ("refused".equals(state)) {
            u.verdict = blocked("it does not fit now: " + (why.isEmpty() ? "Fit said no" : why) + ". To unblock: close other apps, or choose a smaller model for " + port + " in Core › Models.");
            return u;
        }
        if (!"up".equals(state)) {
            d.core("port.stop", String.valueOf(port));   /* whatever it left half-started is stopped the normal way */
            u.verdict = fail("it did not start: " + tail(why.isEmpty() ? st.err + " " + st.out : why, 200));
            return u;
        }
        u.started = true; u.loadMs = num(field(st.out, "MS"), d.now() - t0);
        activePorts.add(port);
        made("the model on " + port + " (started by the run)");
        return u;
    }
    private void down(int port, Up u) {
        if (u.started) { Answer a = d.core("port.stop", String.valueOf(port)); if (a.ok()) { activePorts.remove(Integer.valueOf(port)); removed("the model on " + port + " (stopped again)"); } }
        for (String e : u.evicted) {   /* what residency stopped for this port is started again: the phone is left as it was */
            Answer a = d.core("port.start", e);
            if ("up".equals(field(a.out, "STATE"))) removed(e + " stopped by Core's residency to make room for " + port + " (started again)");
        }
    }

    /**
     * The wake job's output (engine/residency-manager wakeScript, WorkService.wakeScript): {why it did not start, or "";
     * the ports residency stopped to make room, comma-separated}.
     */
    public static String[] wakeLines(String text) {
        String why = ""; List<String> stopped = new ArrayList<>();
        for (String l : (text == null ? "" : text).split("\n")) {
            String[] f = l.trim().split("\\s+");
            if (f.length == 0) continue;
            if (l.trim().startsWith("NOFIT the Governor:")) why = "the Governor: " + l.trim().substring("NOFIT the Governor:".length()).trim();
            else if ("NOFIT".equals(f[0]) && f.length >= 3) why = "Fit: the model needs about " + f[1] + " MB and " + f[2] + " MB are free";
            else if ("TIGHT".equals(f[0]) && f.length >= 3) why = "Fit: it would be tight (needs about " + f[1] + " MB, " + f[2] + " MB free) and tight starts are off";
            else if ("UNKNOWN".equals(f[0])) why = "Fit could not read the free memory";
            else if ("STOPPED".equals(f[0]) && f.length >= 2 && f[1].matches("\\d{4,5}")) stopped.add(f[1]);
        }
        return new String[] { why, String.join(",", stopped) };
    }

    private String[] embedSize(int port) {
        Answer info = d.core("port.info", String.valueOf(port));
        if (field(info.out, "MODEL").isEmpty()) return blocked("no embedding model is set for " + port + ". Add one in Core › Models, then run again.");
        Up up = up(port, field(info.out, "HEALTH"));
        if (up.verdict != null) { down(port, up); return up.verdict; }
        try {
            if (stopWhy(null) != null) return stopped(stoppedReason);
            int a = vec(d.core("port.embed", String.valueOf(port), NEAR_A).out).length, b = vec(d.core("port.embed", String.valueOf(port), FAR).out).length;
            int want = num(field(d.core("embed.expect").out, "EXPECT"), 0);
            if (a == 0) return fail("the known sentence gave no vector");
            if (a != b) return fail("two sentences gave vectors of different sizes: " + a + " and " + b);
            if (want > 0 && a != want) return fail("a vector of " + a + ", but Core's index holds vectors of " + want + ": the index and the model do not match");
            return ok("a vector of " + a + (want > 0 ? ", the size Core's index holds" : "; Core's index gave no size, so only checked that every sentence gives the same size"));
        } finally { down(port, up); }
    }

    private String[] embedNear(int port) {
        Answer info = d.core("port.info", String.valueOf(port));
        if (field(info.out, "MODEL").isEmpty()) return blocked("no embedding model is set for " + port + ". Add one in Core › Models, then run again.");
        Up up = up(port, field(info.out, "HEALTH"));
        if (up.verdict != null) { down(port, up); return up.verdict; }
        try {
            double[] a = vec(d.core("port.embed", String.valueOf(port), NEAR_A).out), b = vec(d.core("port.embed", String.valueOf(port), NEAR_B).out), c = vec(d.core("port.embed", String.valueOf(port), FAR).out);
            if (a.length == 0 || a.length != b.length || a.length != c.length) return fail("the three sentences did not all give vectors of one size");
            double near = cosine(a, b), far = cosine(a, c);
            String nums = String.format(Locale.ROOT, "near %.3f, far %.3f", near, far);
            return near > far ? ok(nums) : fail("the far sentence is as near or nearer: " + nums);
        } finally { down(port, up); }
    }

    /** the search's own question set, through the search as this phone runs it; its bars are set by the way */
    private String[] findExam() {
        Answer a = d.core("find.exam");
        if (!a.ok()) return fail("the search could not be measured: " + tail(a.err, 200));
        long right = num(field(a.out, "RIGHT"), -1), words = num(field(a.out, "WORDS"), -1), asked = num(field(a.out, "ASKED"), 0), none = num(field(a.out, "FALSE"), 0);
        if ("0".equals(field(a.out, "MEANING"))) return blocked("the words alone gave the right card for " + words + " of " + asked + " questions; the search by meaning did not answer. To unblock: Core › Models › Search by meaning, start it, then run again.");
        String said = "the right card for " + right + " of " + asked + " questions (the words alone " + words + "), a card for " + none + " questions no card answers; the reranker read " + field(a.out, "READ")
            + "; bars near " + field(a.out, "NEAR") + ", yes " + field(a.out, "YES") + ". " + tail(field(a.out, "REPORT"), 900);
        return right >= words && none <= 2 ? ok(said) : fail(said);
    }

    /** a test card through Core's data API: written, read back, deleted, and checked gone */
    private String[] nsCard() {
        String key = "card-" + stamp(started), value = "{\"title\":\"Self-Test card\",\"body\":\"Written by Self-Test at " + stamp(started) + "; deleted at once.\"}";
        Answer w = d.core("ns.put", TEST_NS, key, value);
        if (!w.ok()) return fail("the test card was not written: " + tail(w.err, 200));
        activeCards.add(key);
        made("a test card " + TEST_NS + "/" + key);
        try {
            if (stopWhy(null) != null) return stopped(stoppedReason);
            String back = field(d.core("ns.get", TEST_NS, key).out, "VALUE");
            if (!value.equals(back)) return fail("the card read back differs: " + tail(back, 200));
        } finally {
            Answer del = d.core("ns.del", TEST_NS, key);
            if (del.ok() && field(d.core("ns.get", TEST_NS, key).out, "VALUE").isEmpty()) { activeCards.remove(key); removed("the test card " + TEST_NS + "/" + key + " (deleted, checked gone)"); }
        }
        return removed.contains("the test card " + TEST_NS + "/" + key + " (deleted, checked gone)") ? ok("written, read back the same, deleted and checked gone")
            : fail("the test card was read back but could not be deleted: " + TEST_NS + "/" + key + " is left");
    }

    /** setup's inventory, read by Core in Termux (the check changes nothing) */
    private String[] inventory() {
        Answer a = d.core("inventory");
        if (!a.ok()) return blocked("Termux did not answer setup's check: " + tail(a.err, 200) + ". To unblock: open Termux once and allow Core to run commands in it (Core › Setup).");
        List<String> ok = new ArrayList<>(), bad = new ArrayList<>();
        for (String l : a.out.split("\n")) {
            String[] f = l.split("\t", -1);
            if (f.length < 2 || f[0].trim().isEmpty()) continue;
            if ("ok".equals(f[1].trim())) ok.add(f[0].trim()); else bad.add(f[0].trim() + " " + f[1].trim() + (f.length > 2 && !f[2].trim().isEmpty() ? " (" + f[2].trim() + ")" : ""));
        }
        whatIsOn = ok.size() + " in place: " + String.join(", ", ok) + (bad.isEmpty() ? "" : "\n  not in place: " + String.join("; ", bad));
        if (ok.isEmpty() && bad.isEmpty()) return fail("setup's check listed nothing");
        return bad.isEmpty() ? ok(ok.size() + " parts in place") : fail(bad.size() + " not in place: " + String.join("; ", bad));
    }
    private String whatIsOn = "";

    /** the test project, made in Termux by Core; its check fails before the Coder runs */
    private String[] projectMake() {
        Answer a = d.core("project.make");
        if (!a.ok()) return blocked("Termux did not make the test project: " + tail(a.err, 200) + ". To unblock: open Termux once and allow Core to run commands in it (Core › Setup).");
        projectCreated = true;
        made("the test project " + PROJECT);
        if (stopWhy(null) != null) return stopped(stoppedReason);
        Answer c = d.core("project.check");
        String exit = field(c.out, "EXIT");
        if ("0".equals(exit)) return fail("the project's check already passes before any change, so it proves nothing: " + tail(field(c.out, "OUT"), 200));
        if (exit.isEmpty() || "127".equals(exit)) return blocked("its check could not run (" + tail(field(c.out, "OUT"), 160) + "). To unblock: install Python in Termux (pkg install python), then run again.");
        return ok("made; its check fails as it should (exit " + exit + ")");
    }
    private String[] projectCheck() {
        Answer c = d.core("project.check");
        String exit = field(c.out, "EXIT");
        return !exit.isEmpty() && !"0".equals(exit) ? ok("the check fails again (exit " + exit + "): Undo put the code back") : fail("the check " + (exit.isEmpty() ? "did not run" : "passes") + " after Undo: " + tail(field(c.out, "OUT"), 200));
    }
    private String[] projectRemove() {
        if (!projectCreated) return skipped("there is no test project to remove");
        Answer a = d.core("project.remove");
        if (a.ok() && "1".equals(field(a.out, "GONE"))) { projectCreated = false; removed("the test project " + PROJECT + " (removed with its folder)"); return ok("removed, checked gone"); }
        return fail("the test project could not be removed: " + tail(a.err.isEmpty() ? a.out : a.err, 200));
    }

    private void made(String what) { made.add(what); }
    private void removed(String what) { removed.add(what); }

    private static final class Look { List<Node> nodes = Collections.emptyList(); Node node; String blocked; }
    private Look look(long waitMs, String... wanted) {
        Look l = new Look(); long end = d.now() + waitMs;
        while (true) {
            if (stopWhy(null) != null) return l;
            l.nodes = nodes(dump());
            if (emptyPage(l.nodes)) { l.blocked = "the dump shows nothing inside the page, so its controls cannot be found here"; return l; }
            l.node = find(l.nodes, wanted);
            if (l.node != null || d.now() >= end) return l;
            if (pauseMs(POLL_MS)) return l;
        }
    }

    private String dump() { Answer a = d.op("qa.dump"); return a.ok() ? a.out : ""; }

    /** clean-up steps: they run even when their part failed, was blocked or the run stopped, so nothing is left behind */
    static final Set<String> ALWAYS = new LinkedHashSet<>(Arrays.asList("projectRemove"));
    /** checks that stand alone: one blocked or failed does not skip the others of its part (each port, each embedding check) */
    static final Set<String> ALONE = new LinkedHashSet<>(Arrays.asList("startup", "services", "line", "gate", "governor", "bus", "ports", "port", "embedSize", "embedNear", "nsCard", "findExam", "inventory", "projectRemove", "recover", "asks", "ask", "walk"));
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
    /** evidence leaves Core in a file a person can share: every secret the family's rules know is masked first
        (docs/history/reviews/SELFTEST-SECURITY.md finding 3) */
    private void note(String step, String what, String text) {
        String t = meridian.core.secrets.SecretScan.mask(text);
        evidence.add(step + ": " + what + "\n" + indent(t)); sink.evidence(d.now(), step, what, t);
    }

    /* ------------------------------------------------------------------ the report */

    /** the overall verdict a report's "Result:" line gives (PASS, FAIL or BLOCKED), or "" when the text has none; the
     *  one place that reads it, for the run's end event and for Core's page */
    public static String verdictOf(String report) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?m)^Result: (PASS|FAIL|BLOCKED|STOPPED)\\b").matcher(report == null ? "" : report);
        return m.find() ? m.group(1) : "";
    }

    /** the result in one or two plain sentences, as Aurora says it: the verdict, the counts and what failed first */
    public String words() {
        int[] n = new int[Verdict.values().length]; List<String> bad = new ArrayList<>(), held = new ArrayList<>();
        for (Result r : results) { n[r.verdict.ordinal()]++; if (r.verdict == Verdict.FAIL) bad.add(r.step); else if (r.verdict == Verdict.BLOCKED) held.add(r.step); }
        boolean cut = n[Verdict.STOPPED.ordinal()] > 0;
        StringBuilder b = new StringBuilder("Self-Test" + (size.isEmpty() ? "" : " " + size)).append(cut ? " was stopped: " : bad.isEmpty() && held.isEmpty() ? " passed: " : bad.isEmpty() ? " could not check everything: " : " found something: ");
        b.append(n[0]).append(n[0] == 1 ? " check passed" : " checks passed").append(", ").append(n[1]).append(" failed, ").append(n[2]).append(" could not run.");
        if (!bad.isEmpty()) b.append(" Failed: ").append(first(bad)).append('.');
        else if (!held.isEmpty()) b.append(" Could not run: ").append(first(held)).append('.');
        return b.toString();
    }
    private static String first(List<String> l) { return String.join(", ", l.subList(0, Math.min(4, l.size()))) + (l.size() > 4 ? " and " + (l.size() - 4) + " more" : ""); }

    public String report(String header) {
        Result stopAt = null;   /* STOPPED first, else the first FAIL, else the first BLOCKED */
        for (Result r : results) if (r.verdict == Verdict.STOPPED) { stopAt = r; break; }
        if (stopAt == null) for (Result r : results) if (r.verdict == Verdict.FAIL) { stopAt = r; break; }
        if (stopAt == null) for (Result r : results) if (r.verdict == Verdict.BLOCKED) { stopAt = r; break; }
        StringBuilder b = new StringBuilder("Meridian self-test report" + (size.isEmpty() ? "" : " (" + size + ")") + "\n");
        if (header != null && !header.isEmpty()) b.append(header).append('\n');
        b.append("Started ").append(Instant.ofEpochMilli(started)).append(", took ").append(secs(d.now() - started)).append('\n');
        b.append("Result: ").append(stopAt == null ? "PASS" : stopAt.verdict + " at " + stopAt.step + ": " + stopAt.detail).append("\n\n");
        b.append(summary());
        if (!pauses.isEmpty()) { b.append("\nPauses\n"); for (String p : pauses) b.append("  ").append(p).append('\n'); }
        b.append("\nSteps\n");
        String area = null;
        for (Result r : results) {
            if (!r.area.equals(area)) { area = r.area; b.append("  ").append(area).append('\n'); }
            b.append(String.format(Locale.ROOT, "    %-8s %-16s %7s  %s: %s%n", r.verdict, r.step, secs(r.tookMs), r.expect, r.detail));
        }
        if (!whatIsOn.isEmpty()) b.append("\nWhat is on the phone (setup's inventory)\n  ").append(whatIsOn).append('\n');
        b.append("\nMade and removed by the run\n");
        if (made.isEmpty()) b.append("  nothing was made\n");
        for (String m : made) b.append("  made: ").append(m).append('\n');
        for (String r : removed) b.append("  removed: ").append(r).append('\n');
        for (String l : left()) b.append("  LEFT BEHIND: ").append(l).append('\n');
        b.append("\nEvidence\n");
        if (evidence.isEmpty()) b.append("  none (nothing failed)\n"); else for (String e : evidence) b.append("  ").append(e).append('\n');
        return b.toString();
    }

    /** the one-screen summary: per area its counts, then the slowest steps; the same lines go to Core's journal */
    public String summary() {
        StringBuilder b = new StringBuilder("Summary\n");
        java.util.Map<String, int[]> per = new java.util.LinkedHashMap<>();
        for (Result r : results) per.computeIfAbsent(r.area, k -> new int[Verdict.values().length])[r.verdict.ordinal()]++;
        for (java.util.Map.Entry<String, int[]> e : per.entrySet()) {
            int[] n = e.getValue();
            String st = n[4] > 0 ? "STOPPED" : n[1] > 0 ? "FAIL   " : n[2] > 0 ? "BLOCKED" : n[0] > 0 ? "PASS   " : "SKIPPED";
            b.append(String.format(Locale.ROOT, "  %-10s %s  pass %d, fail %d, blocked %d%s%s%n", e.getKey(), st,
                n[0], n[1], n[2], n[3] > 0 ? ", not run " + n[3] : "", n[4] > 0 ? ", stopped " + n[4] : ""));
        }
        List<Result> slow = new ArrayList<>(results);
        slow.removeIf(r -> r.tookMs <= 0);
        slow.sort((x, y) -> Long.compare(y.tookMs, x.tookMs));
        if (!slow.isEmpty()) {
            b.append("Slowest steps\n");
            for (Result r : slow.subList(0, Math.min(5, slow.size()))) b.append(String.format(Locale.ROOT, "  %-16s %7s  %s%n", r.step, secs(r.tookMs), r.verdict));
        }
        List<String> left = left();
        b.append(left.isEmpty() ? (made.isEmpty() ? "Nothing was made, nothing is left behind.\n" : "Everything the run made was removed again.\n") : "LEFT BEHIND: " + String.join("; ", left) + "\n");
        return b.toString();
    }

    /** made and not removed: each removed line names what it removed the same way it was made, up to the bracket */
    List<String> left() {
        List<String> out = new ArrayList<>();
        for (String m : made) {
            String what = m.replaceAll(" \\(.*\\)$", "").replace("a test card ", "the test card ");
            boolean gone = false;
            for (String r : removed) if (r.replaceAll(" \\(.*\\)$", "").equals(what)) { gone = true; break; }
            if (!gone) out.add(m);
        }
        return out;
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
    private static String[] skipped(String d) { return new String[] { "SKIPPED", d }; }
    private static String[] stopped(String d) { return new String[] { "STOPPED", d == null ? "stopped by user" : d }; }
    static int num(String s, int dflt) { try { return Integer.parseInt(s.trim()); } catch (RuntimeException e) { return dflt; } }
    static long num(String s, long dflt) { try { return Long.parseLong(s.trim()); } catch (RuntimeException e) { return dflt; } }
    static double dec(String s, double dflt) { try { return Double.parseDouble(s.trim()); } catch (RuntimeException e) { return dflt; } }
    /** VEC=0.1,0.2,... from an answer; empty when there is none */
    static double[] vec(String out) {
        String v = field(out, "VEC");
        if (v.isEmpty()) return new double[0];
        String[] p = v.split(",");
        double[] r = new double[p.length];
        try { for (int i = 0; i < p.length; i++) r[i] = Double.parseDouble(p[i].trim()); } catch (RuntimeException e) { return new double[0]; }
        return r;
    }
    static double cosine(double[] a, double[] b) {
        double ab = 0, aa = 0, bb = 0;
        for (int i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
        return aa == 0 || bb == 0 ? 0 : ab / Math.sqrt(aa * bb);
    }
    /** HH:mm:ss UTC, for the pause lines */
    static String stampTime(long t) { return Instant.ofEpochMilli(t).toString().substring(11, 19); }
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
