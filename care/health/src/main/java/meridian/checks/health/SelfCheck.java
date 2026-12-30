package meridian.checks.health;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.bus.ports.Ports;
import meridian.checks.pulse.Pulse;
import meridian.kernel.health.State;

/**
 * Everything that is wrong, in one list. look(Facts) turns what Core knows into findings: each problem in one sentence,
 * why it matters, its repair (or where the owner taps), whether Core may run that repair by itself.
 *
 * From the old Core (Maintenance 3.0.32, same words and order): Survival Mode, the deep check's age, the Caretaker's last
 * run, setup, search by meaning, Termux's permission, apps that stopped, the day's errors through the catalogue, the
 * roster, the pulse. New, what nothing checked before: every model port that should answer and does not, a round trip
 * through the Termux bridge, the phone's folder (os/folder-guard's findings).
 *
 * Pure: the facts are read by whoever calls it (on the phone: Core's stores, an HTTP look at each port, a Termux job).
 */
public final class SelfCheck {
    private SelfCheck() { }

    public static final String READ = "read", WRITE = "write";
    public static final int MAX_AUTO_PER_DAY = 3;
    public static final long DAY = 24L * 3600_000L, DEEP_EVERY = 7 * DAY, CRASH_DAYS = 7 * DAY;
    public static final String STILL_LOADING = "still loading", OFF = "off by you";
    public static final String[] FAMILY = { "chat", "gaming", "parallel", "nullcloud" };
    /** search by meaning: the embedding server and the search index, read from the port table (not typed here) */
    public static final int[] SEARCH_PORTS = { Ports.model("embedding"), Ports.model("search") };

    /** one problem; level 2 needs the owner, 1 is worth a look; fix null: only the owner can, see where */
    public static final class Finding {
        public final String id, title, why, fix, where; public final boolean auto; public final int level;
        public Finding(String id, int level, String title, String why, String fix, boolean auto, String where) {
            this.id = id; this.level = level; this.title = title; this.why = why; this.fix = fix; this.auto = auto; this.where = where;
        }
        @Override public String toString() { return id + " [" + level + "] " + title; }
    }

    public static final Map<String, String> FIX_TEXT;
    static {
        Map<String, String> m = new HashMap<>();
        m.put("storage", "Run the Caretaker's upkeep: it compacts the knowledge and gives space back (your files are never touched)");
        m.put("deepcheck", "Check the knowledge database and the Trust Ledger");
        m.put("care", "Run the Caretaker's upkeep now");
        m.put("search", "Start search by meaning again in Termux and wait until it answers");
        m.put("termuxagain", "Run Termux's part of setup again: it reinstalls what is missing (models already on the phone stay)");
        m.put("setup", "Continue setup: a damaged download is fetched again and checked");
        m.put("termux-missing", "Set up Termux: Core downloads Termux and Termux:API from Termux's GitHub, checks them, and Android asks you to confirm each install");
        m.put("termuxapi", "Get Termux:API: Core downloads it from Termux's GitHub, checks it, and Android asks you to confirm the install");
        m.put("termuxperm", "Allow Core to run commands in Termux: Android asks you");
        m.put("supervisor", "Start the Supervisor again, which looks after the ports");
        m.put("notify", "Open Android's notification settings for Core, where you allow them");
        m.put("world", "Start this model server again with its own settings");
        m.put("index:resume", "Go on with the search index's build where it stopped");
        m.put("index:fresh", "Build the search index again from the start");
        m.put("index:start-embedding", "Start the embedding port; the build then goes on");
        m.put("index:setup", "Continue setup: it puts the knowledge pack in place");
        FIX_TEXT = Collections.unmodifiableMap(m);
    }

    /* ---------------------------------------------------------------- the facts */

    public static final class SetupStep { public final String id, title, state, detail, why;
        public SetupStep(String id, String title, String state, String detail, String why) { this.id = id; this.title = title; this.state = state; this.detail = detail == null ? "" : detail; this.why = why == null ? "" : why; } }
    public static final class Crash { public final String app, what; public final long at;
        public Crash(String app, long at, String what) { this.app = app; this.at = at; this.what = what == null ? "" : what; } }
    public static final class Err { public final String from, text; public final long at;
        public Err(String from, long at, String text) { this.from = from; this.at = at; this.text = text == null ? "" : text; } }
    public static final class AppState { public final String app, status, why; public final List<String> miss;
        public AppState(String app, String status, String why, List<String> miss) { this.app = app; this.status = status; this.why = why; this.miss = miss == null ? List.of() : miss; } }
    public static final class Node { public final String id, name, repair, manual, say; public final Pulse.State state;
        public Node(String id, String name, Pulse.State state, String say, String repair, String manual) { this.id = id; this.name = name; this.state = state; this.say = say; this.repair = repair == null ? "" : repair; this.manual = manual == null ? "" : manual; } }
    /** a model port: should it answer now (it was started, or it is kept always), did it, is it still loading its model, what it said */
    public static final class Port { public final int port; public final String name; public final boolean wanted, up, loading; public final String err;
        public Port(int port, String name, boolean wanted, boolean up, String err) { this(port, name, wanted, up, false, err); }
        public Port(int port, String name, boolean wanted, boolean up, boolean loading, String err) {
            this.port = port; this.name = name; this.wanted = wanted; this.up = up; this.loading = loading; this.err = err; } }
    /** a round trip through the Termux bridge: a job that only echoes, and whether it came back */
    public static final class Trip { public final boolean ok; public final long ms; public final String out;
        public Trip(boolean ok, long ms, String out) { this.ok = ok; this.ms = ms; this.out = out == null ? "" : out; } }

    /** an engine's ask that gave no answer in its whole time (Core data "engines.down"), or that Self-Test found disconnected */
    public static final class EngineDown { public final String ask, app, why; public final long at; public final int times;
        public EngineDown(String ask, String app, String why, long at, int times) { this.ask = ask; this.app = app; this.why = why == null ? "" : why; this.at = at; this.times = times; } }

    /** what Core knows now; every list may be empty, every object null when it was not read */
    public static final class Facts {
        public long now;
        public State survival = State.ONLINE; public List<String> reasons = List.of();
        public long deepCheckedAt;
        public List<String> careFailed = List.of();
        public List<SetupStep> setup = List.of();
        public boolean termuxInstalled, termuxPermitted = true, termuxApi = true, externalApps = true;
        public String searchWhy = ""; public boolean searchUp;
        /** the search server's own reading of its build log: the problem in words and the fix it names (resume, fresh,
         *  start-embedding, space, setup); empty when the index is fine or a build is running */
        public String indexProblem = "", indexFix = "";
        public List<Crash> crashes = List.of(); public long crashSeen;
        /** when Core's stand-in last carried the shared data while Core was away, and its sentence (bus/ports Standby) */
        public String standbySays = ""; public long standbyAt;
        public List<Err> errors = List.of(); public Map<String, Long> errorRepairedAt = Map.of();
        public List<AppState> roster = List.of();
        public List<Node> pulse = List.of();
        public List<EngineDown> engines = List.of();
        public List<Port> ports = List.of();
        public Trip trip;
        public List<String> folders = List.of();
        /** setup's inventory: each row is id, state, words. missing, bad and old are findings; their repair is setup.
         *  A port's own model (portmodel:PORT, the file its preset names) is the owner's choice: its own finding */
        public List<String[]> inventory = List.of();
        /** Android lets Core show notifications (Android 13+: the permission; before: the app's notification switch) */
        public boolean notifications = true;
        /** the Board (care/pulse): every station's facts as its probe last saw them */
        public List<meridian.checks.pulse.Fact> board = List.of();
    }

    /* ---------------------------------------------------------------- what is wrong now */

    public static List<Finding> look(Facts f) {
        List<Finding> out = new ArrayList<>();
        String reasons = joined(f.reasons);
        /* 1 Survival Mode */
        if (f.survival == State.STORAGE_CRITICAL)
            out.add(new Finding("storage", 2, "The phone is almost out of space.", "Core takes only small writes now, so new cards and learning wait. " + reasons,
                FIX_TEXT.get("storage"), true, null));
        else if (f.survival == State.RECOVERY)
            out.add(new Finding("recovery", 2, "Core's knowledge failed its check.", "The apps' writes wait until it passes, so nothing wrong spreads. " + reasons,
                "Check the knowledge database and the Trust Ledger again", true, null));
        else if (f.survival == State.DEGRADED)
            out.add(new Finding("degraded", 1, "One part of Core is isolated.", "The rest works. " + reasons,
                "Check the knowledge database and the Trust Ledger again", true, null));
        /* 2 the deep check, if it is old */
        if (f.survival != State.RECOVERY && f.now - f.deepCheckedAt > DEEP_EVERY)
            out.add(new Finding("deepcheck", 1, f.deepCheckedAt == 0 ? "The knowledge was never fully checked." : "The knowledge was last fully checked " + days(f.now, f.deepCheckedAt) + " days ago.",
                "A full check finds damage early, before an app reads a wrong card. It usually runs while the phone charges.",
                "Check the knowledge database and the Trust Ledger now (a few seconds)", true, null));
        /* 3 the Caretaker's last run */
        if (!f.careFailed.isEmpty())
            out.add(new Finding("care", 1, "Part of the last upkeep failed.", String.join("; ", f.careFailed) + ".", "Run the Caretaker's upkeep again", true, null));
        /* 4 setup: one finding while it is not finished. The items stay listed only in Setup. */
        boolean termuxReady = false;
        int open = 0;
        List<String> what = new ArrayList<>();
        boolean wifi = false;
        for (SetupStep s : f.setup) {
            if ("termuxsetup".equals(s.id) && "done".equals(s.state)) termuxReady = true;
            if ("done".equals(s.state) || "running".equals(s.state) || "optional".equals(s.state)) continue;
            if ("permission".equals(s.detail) || "external".equals(s.detail)) continue;
            if ("termux".equals(s.id) && ("termux".equals(s.detail) || "termuxapi".equals(s.detail))) continue;   /* their own findings below */
            if ("mobile".equals(s.detail)) wifi = true;   /* update/setup MobileData.WAITS */
            open++; if (!s.title.isEmpty()) what.add(s.title);
        }
        List<String[]> portModels = new ArrayList<>();
        for (String[] row : f.inventory) {
            if (row == null || row.length < 2) continue;
            String st = row[1];
            if (!("missing".equals(st) || "bad".equals(st) || "old".equals(st))) continue;
            if (row[0] != null && row[0].startsWith("portmodel:")) { portModels.add(row); continue; }
            open++; if (row.length > 2 && row[2] != null && !row[2].isEmpty()) what.add(row[2].replaceAll("\\.$", ""));
        }
        if (open > 0)
            out.add(new Finding("setup", 2, wifi ? "Setup waits for Wi-Fi (" + open + (open == 1 ? " item)" : " items)") : "Setup is not finished (" + open + (open == 1 ? " item)" : " items)"),
                (what.isEmpty() ? "" : String.join("; ", what.subList(0, Math.min(4, what.size()))) + (what.size() > 4 ? "; and " + (what.size() - 4) + " more" : "") + ". ")
                    + (wifi ? "It goes on by itself on Wi-Fi; Setup can also download it on mobile data." : "The steps are listed in Setup."), "Continue setup", true, "setup"));
        /* 4b a model a port should run is not on the phone: the owner chose it, so only the owner can put it back */
        if (!portModels.isEmpty()) {   /* one thing to do, one card, however many ports it is about */
            List<String> ports = new ArrayList<>(); StringBuilder says = new StringBuilder();
            for (String[] row : portModels) { ports.add(row[0].substring("portmodel:".length())); if (row.length > 2 && row[2] != null) says.append(row[2]).append(' '); }
            boolean one = ports.size() == 1;
            out.add(new Finding("portmodel:" + String.join("+", ports), 2, (one ? "A model port has no model: " : ports.size() + " model ports have no model: ") + String.join(", ", ports) + ".",
                says + "Jobs for " + (one ? "this port go to another seat or wait until it has one." : "these ports go to another seat or wait until they have one."), null, false,
                "Core › Models › Model ports: pick a model that is on the phone, or download it again"));
        }
        /* 5 search by meaning, only once Termux's part is set up, only when starting it failed */
        if (termuxReady && !f.searchWhy.isEmpty() && !f.searchUp)
            out.add(new Finding("search", 2, "Search by meaning could not be started.", "Core keeps it running by itself; " + (f.searchWhy.matches("(?s).*[A-Za-z0-9].*")
                ? "this time Termux said: " + f.searchWhy.trim() : "this time Termux gave no answer: it may not be running, or Meridian may not be allowed to run commands in it (Core's helper or Termux's permission).")
                + " Plain word search still works.", "Try to start it again in Termux and wait until it answers", true, null));
        /* 5b the search index's build: the search server read its log on the phone and named the fix. Going on and starting
           the embedding port are safe for Core to do by itself; starting over throws the progress away, so only on a tap */
        if (f.searchUp && !f.indexFix.isEmpty()) {
            String id = "index:" + f.indexFix, fix = FIX_TEXT.get(id);
            out.add(new Finding(id, 1, "The search index needs a fix.", f.indexProblem + " Plain word search works meanwhile.", fix,
                fix != null && !"index:fresh".equals(id), fix == null ? "Core › Models: empty the trash, then look again" : null));
        }
        /* 6 Termux itself, Termux:API and Termux's run permission */
        if (!f.termuxInstalled)
            out.add(new Finding("termux-missing", 2, "Termux is not installed.", "Models, search and Parallel's sandbox all run in Termux, so they wait until it is there.",
                FIX_TEXT.get("termux-missing"), false, "Core › Setup › Set up Termux"));
        if (f.termuxInstalled && !f.termuxApi)
            out.add(new Finding("termuxapi", 2, "Termux:API is not installed.", "Phone features need Termux:API, from the same place as Termux.", FIX_TEXT.get("termuxapi"), false,
                "Core › Setup › Set up Termux"));
        if (f.termuxInstalled && !f.termuxPermitted)
            out.add(new Finding("termuxperm", 2, "Core may not start Termux jobs.", "Models, search and Parallel's sandbox all run in Termux.", FIX_TEXT.get("termuxperm"), false,
                "Android Settings › Apps › Meridian Core › Permissions › Additional permissions › Run commands in Termux"));
        if (f.termuxInstalled && f.termuxPermitted && f.termuxApi && !f.externalApps)
            out.add(new Finding("external", 2, "Termux is not accepting commands from other apps.",
                "Termux ignores other apps until allow-external-apps is on. Core reads that from the job's answer.", null, false,
                "Core › Setup › the line to copy into Termux"));
        /* 7 apps that stopped, not seen yet */
        long newest = 0; int n = 0; String first = null;
        for (Crash c : f.crashes) {
            if (c.at <= f.crashSeen || f.now - c.at > CRASH_DAYS) continue;
            n++; if (c.at > newest) { newest = c.at; first = name(c.app) + " " + c.what; }
        }
        if (n > 0)
            out.add(new Finding("crash", 1, n == 1 ? "An app stopped: " + clip(first, 140) + "." : n + " times an app stopped this week. Last: " + clip(first, 120) + ".",
                "Android's own reason is kept in that app's Flight recorder (the orb › Flight recorder). Tell me if it happens again.", "Mark as seen", false, null));
        /* 8 the day's errors through the catalogue; the same error repeated shows once */
        errors(f, out);
        stoodIn(f, out);
        /* 9 the roster */
        for (AppState a : f.roster) {
            if ("STALE".equals(a.status))
                out.add(new Finding("roster:" + a.app, 1, name(a.app) + " is out of step with Core.", a.why + ".", null, false,
                    "Open " + name(a.app) + " once (update the family together if it is on another release)"));
            if (!a.miss.isEmpty() && "DEGRADED".equals(a.status))
                out.add(new Finding("roster-miss:" + a.app, 1, name(a.app) + ": " + (a.miss.size() == 1 ? "one part" : a.miss.size() + " parts") + " of the app did not start.",
                    a.why + ". The rest of " + name(a.app) + " works; what those parts do is off until they start.", null, false,
                    "Update " + name(a.app) + " to a complete build of this release (its Flight recorder has the error)"));
        }
        /* new: model ports that should answer and do not */
        for (Port p : f.ports) {
            if (!p.wanted || p.up || p.loading) continue;
            out.add(new Finding("world:" + p.port, 2, p.name + " (" + p.port + ") does not answer.",
                "It was started and should answer its health request" + (p.err == null || p.err.isEmpty() ? "." : "; it said: " + Catalogue.gist(p.err) + ".")
                    + " Jobs that need it go to another seat or wait.", FIX_TEXT.get("world"), true, null));
        }
        /* new: the Termux bridge itself, not only its permission */
        if (f.trip != null && !f.trip.ok && f.termuxInstalled && f.termuxPermitted)
            out.add(new Finding("termux", 2, "A test job through Termux did not come back.", "Every model, search and sandbox job goes this way. " + plainWhy(f.trip.out),
                null, false, "Open Termux once so Android lets it run, then look again"));
        /* new: notifications. Long work and repairs say their progress there; without them only the app shows it */
        if (!f.notifications)
            out.add(new Finding("notify", 1, "Core may not show notifications.",
                "Long work (the Coder, the Fixer, the Lab, Media) and Core's repairs tell you their progress in a notification; without it you see it only in the app.",
                FIX_TEXT.get("notify"), false, "Android Settings › Apps › Meridian Core › Notifications"));
        /* new: the phone's folder */
        if (!f.folders.isEmpty())
            out.add(new Finding("folders", 1, f.folders.size() == 1 ? "One thing in Meridian's folder is out of place." : f.folders.size() + " things in Meridian's folder are out of place.",
                String.join("; ", f.folders.subList(0, Math.min(5, f.folders.size()))) + (f.folders.size() > 5 ? "; ..." : "") + ". Nothing is moved or deleted without you.",
                null, false, "Core › Health"));
        /* the pulse, with its real repair; a repair already listed is not said twice */
        out.addAll(engineFindings(f.engines, f.now));
        Set<String> said = new HashSet<>();
        for (Finding x : out) said.add(x.id);
        out.addAll(boardFindings(f.board, said));
        for (Node node : f.pulse) out.addAll(beatFindings(node, said));
        return out;
    }

    static final long ENGINE_DAYS = 3 * DAY;

    /** one finding for each engine that did not answer in the last days, however many of its asks and apps saw it. A note: it ends by itself and the owner has nothing to repair */
    public static List<Finding> engineFindings(List<EngineDown> down, long now) {
        Map<String, List<EngineDown>> by = new java.util.TreeMap<>();
        for (EngineDown d : down) if (d.ask.indexOf('.') > 0 && now - d.at <= ENGINE_DAYS) by.computeIfAbsent(d.ask.substring(0, d.ask.indexOf('.')), k -> new ArrayList<>()).add(d);
        List<Finding> out = new ArrayList<>();
        for (Map.Entry<String, List<EngineDown>> e : by.entrySet()) {
            Set<String> apps = new java.util.TreeSet<>(), asks = new java.util.TreeSet<>(); int times = 0; EngineDown last = e.getValue().get(0);
            for (EngineDown d : e.getValue()) { apps.add(name(d.app)); asks.add(d.ask); times += Math.max(1, d.times); if (d.at > last.at) last = d; }
            String engine = e.getKey(), nice = Character.toUpperCase(engine.charAt(0)) + engine.substring(1);
            out.add(new Finding("engine:" + e.getKey(), 1, "The " + nice + " engine did not answer in " + String.join(" and ", apps) + ".",
                "Asked for " + String.join(", ", asks) + ": " + last.why.replaceAll("[.\\s]+$", "") + (times > 1 ? " (" + times + " times)" : "") + ". This goes away by itself when it answers again.", null, false,
                "Core \u203a Health \u203a Self-Test, Quick: it asks every engine and names what is disconnected"));
        }
        return out;
    }

    /** stations whose state Health already reads from the same source itself (setup's inventory and Termux's apps); the
     *  Board's facts of these are not said a second time. Each moves off this list when Health reads only the Board. */
    public static final Set<String> READ_HERE = Set.of("update/setup", "care/survival");   /* survival: Health's storage, recovery and degraded findings */

    /** the repair a Board finding names, or "" */
    public static String boardRepair(List<meridian.checks.pulse.Fact> board, String id) {
        for (meridian.checks.pulse.Fact x : board) if (id.equals("board:" + x.id)) return x.repair;
        return "";
    }

    /** what a repair's button says; every switch has the same one */
    static String fixText(String repair) { return repair.startsWith("switch:") ? "Switch it on again" : repair.matches("port:\\d{4,5}") ? "Start port " + repair.substring(5) + " again and watch whether it stays" : FIX_TEXT.get(repair); }

    /** the Board's facts that need a look: a problem, or something only the owner can do. One finding each; a repair
     *  already listed (or a station Health reads itself) is not said twice. Only the owner's turn is level 2. */
    public static List<Finding> boardFindings(List<meridian.checks.pulse.Fact> board, Set<String> said) {
        List<Finding> out = new ArrayList<>();
        if (board == null) return out;
        for (meridian.checks.pulse.Fact x : board) {
            boolean off = x.state == meridian.checks.pulse.Fact.State.OFF && !x.repair.isEmpty();   /* a switch that is off and can be switched on */
            if (READ_HERE.contains(x.owner) || !(x.needsYou || x.state.problem() || off)) continue;
            if (!x.repair.isEmpty() && said.contains(x.repair)) continue;
            String fix = x.repair.isEmpty() ? null : fixText(x.repair);
            String why = x.evidence.isEmpty() ? "" : "Seen: " + x.evidence + ".";
            out.add(new Finding("board:" + x.id, x.needsYou || x.state == meridian.checks.pulse.Fact.State.FAILED ? 2 : 1, x.words, why, fix, fix != null && (BY_ITSELF.contains(x.repair) || x.repair.startsWith("port:")),
                fix == null ? (x.needsYou ? "Only you can do this" : "Ask Aurora about " + x.owner) : null));
        }
        return out;
    }

    /** the one setup step still missing, or null when Termux can run Core's jobs. Recorded facts, no Android. */
    public static final class TermuxStep {
        public final String id, title, words, copy, link, linkName, link2, link2Name;
        TermuxStep(String id, String title, String words, String copy, String link, String linkName, String link2, String link2Name) {
            this.id = id; this.title = title; this.words = words; this.copy = copy; this.link = link; this.linkName = linkName; this.link2 = link2; this.link2Name = link2Name;
        }
    }

    /** the first Termux gap Core shows; line: the family's one link line for this app (phone/termux-jobs PageJob.linkLine) */
    public static TermuxStep termuxStep(boolean installed, boolean api, boolean permitted, boolean external, String line) {
        if (!installed) return new TermuxStep("termux", "Termux is not installed.",
            "Termux and its add-ons must come from the same place.", null,
            "https://f-droid.org/packages/com.termux/", "Termux on F-Droid",
            "https://github.com/termux/termux-app/releases", "Termux on GitHub");
        if (!api) return new TermuxStep("termuxapi", "Termux:API is not installed.",
            "Phone features need Termux:API, from the same place as Termux.", null,
            "https://f-droid.org/packages/com.termux.api/", "Termux:API on F-Droid",
            "https://github.com/termux/termux-api/releases", "Termux:API on GitHub");
        if (!permitted) return new TermuxStep("permission", "Core is not allowed to run commands in Termux.",
            "Android asks once: Run commands in Termux.", null, null, null, null, null);
        if (!external) return new TermuxStep("external", "Termux is not accepting commands from other apps.",
            "Tap Connect Termux: Core copies one line and opens Termux. Tap the screen, Paste, Enter: Termux brings you back to Core, and Core goes on by itself.",
            line, null, null, null, null);
        return null;
    }

    /** a job that ended with a code and still is no fault of Meridian: it was told to stop (Ctrl-C, SIGTERM), or it was an
     *  outside agent's own command (update/setup MeridianSetup.agentJob), whose answer the agent has */
    public static boolean notAFault(int code, String id) { return code == 130 || code == 143 || String.valueOf(id).startsWith("online-"); }

    /** What an unknown error tells the owner; "" when nothing he could use: a bare exit code or a word of the command's own output
     *  (36 times "exit 1" on 26 December), a job the Governor put off, a model that is not running (the port's own finding says so) */
    static String says(String text) {
        String t = text == null ? "" : text.trim();
        if (t.matches("(?i)([a-z0-9_-]+: *)?exit( code)?:? *-?\\d+") || t.length() < 8 && !t.contains(" ")) return "";
        /* a server's raw answer: its own words when it holds an error, nothing when it is an answer (Chat: {"created":1798551080,… stood
           on Health on 30 December) */
        if (t.startsWith("{") || t.startsWith("[")) { java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"(?:message|error)\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(t); return m.find() && t.contains("\"error\"") ? m.group(1) : ""; }
        return t.startsWith("Governor held back ") || t.startsWith("no-model:") ? "" : t;
    }

    /** Core's own process ended and came back in the last day: nothing to do, but it is said (bus/ports Standby) */
    static void stoodIn(Facts f, List<Finding> out) {
        if (f.standbySays.isEmpty() || f.now - f.standbyAt > 86_400_000L || f.standbyAt > f.now) return;
        out.add(new Finding("standby", 1, "Core restarted once and nothing was lost", f.standbySays, null, false, null));
    }

    static void errors(Facts f, List<Finding> out) {
        Map<String, Integer> count = new LinkedHashMap<>(); Map<String, Err> last = new HashMap<>(); Map<String, Catalogue.Rule> rule = new HashMap<>();
        for (Err e : f.errors) {
            Catalogue.Rule r = Catalogue.match(e.text);
            if (r == null && e.from.endsWith("· stopped")) continue;   /* a crash with no known cause is already item 7 */
            if (r == null && says(e.text).isEmpty()) continue;
            String key = r != null ? "err:" + r.key : "err:?" + Integer.toHexString(Catalogue.sameAs(e.text).hashCode());
            Long repaired = f.errorRepairedAt.get(key);
            if (!stillShown(e.at, repaired == null ? 0 : repaired)) continue;
            count.merge(key, 1, Integer::sum);
            if (!last.containsKey(key) || last.get(key).at < e.at) last.put(key, e);
            if (r != null) rule.put(key, r);
        }
        Set<String> have = new HashSet<>(); for (Finding x : out) have.add(x.id);
        for (Map.Entry<String, Integer> en : count.entrySet()) {
            String key = en.getKey(); Err e = last.get(key); Catalogue.Rule r = rule.get(key); int n = en.getValue();
            String times = n == 1 ? "" : " (" + n + " times today)";
            if (r != null) {
                if (r.fix != null && have.contains(r.fix)) continue;
                out.add(new Finding(key, r.fix != null ? 2 : 1, r.plain + times, "Seen in " + e.from + ": " + Catalogue.gist(e.text),
                    r.fix == null ? null : FIX_TEXT.get(r.fix), r.fix != null, r.where));
            } else {
                String what = Catalogue.gist(says(e.text)).replaceAll("\\s+", " ").trim(), app = e.from.replaceAll(" ·.*", "");
                /* the card says what happened itself: three cards with the same "does not know yet" told nobody anything */
                out.add(new Finding(key, 1, app + ": " + (what.length() > 70 ? what.substring(0, 69) + "…" : what.replaceAll("[.]+$", "")) + times + ".", "Core has no repair for this yet. Seen in " + e.from + ": " + Catalogue.gist(e.text)
                    + " Core will not guess at a repair. If it keeps coming back, copy it to the owner so a rule can be added.", null, false, "Leave it, or copy the text from the Flight recorder"));
            }
        }
    }

    /** what a beat says on Health: only a beat that is late, never ran or fails says something (its error, else its note).
     *  beatFindings shows every node that says something, as the old Core did, so a beat that ended well must say
     *  nothing here: its note ("1 ran, 0 skipped") was shown with Repair as if something were wrong. */
    public static String beatSay(Pulse.State st, String note, String err) {
        if (st != Pulse.State.LATE && st != Pulse.State.NEVER && st != Pulse.State.FAILING) return null;
        String e = err == null ? "" : err.trim(), n = note == null ? "" : note.trim();
        return !e.isEmpty() ? e : n;
    }

    /** the finding for one judged station of the pulse: LATE and NEVER are worth a look, FAILING needs the owner */
    public static List<Finding> beatFindings(Node n, Set<String> said) {
        List<Finding> out = new ArrayList<>();
        if (n == null || n.say == null || n.id.startsWith("supervisor.")) return out;   /* the Supervisor's parts are on the Board, by name and with a repair */
        if (!n.repair.isEmpty() && said.contains(n.repair)) return out;
        String fix = n.repair.isEmpty() ? null : FIX_TEXT.get(n.repair);
        out.add(new Finding("beat:" + n.id, n.state == Pulse.State.FAILING ? 2 : 1, n.say, n.manual, fix, false, fix == null ? "Ask Aurora about " + n.name : null));
        return out;
    }

    /* ---------------------------------------------------------------- the rules */

    /** repairs that ask nobody, delete nothing of the owner's and download nothing without the question Setup itself asks */
    static final Set<String> BY_ITSELF = Set.of("storage", "deepcheck", "care", "search", "termuxagain", "setup", "supervisor");

    /** who a finding is for: "core" (it repairs it now or on its next look), "you" (only the owner can, or Core tried and it
     *  stayed), "info" (nothing to do: it stays out of sight, and Aurora knows it) */
    public static String who(Finding f, boolean autoNow, boolean busy) {
        if (busy || autoNow) return "core";
        boolean repairs = f.fix != null && !"crash".equals(f.id) && !f.id.startsWith("board:") && !f.id.startsWith("beat:");
        return f.level >= 2 || repairs ? "you" : "info";
    }

    /** may Core repair this by itself now? only in read-write, never suspended, only safe repairs, at most 3 a day */
    public static boolean autoAllowed(String mode, boolean suspended, boolean safe, int triesToday) {
        return WRITE.equals(mode) && !suspended && safe && triesToday < MAX_AUTO_PER_DAY;
    }

    /** the one line at the top */
    public static String summary(int needYou, int worthALook) {
        if (needYou == 0 && worthALook == 0) return "All good. Nothing needs you.";
        String more = worthALook == 0 ? "" : " " + (worthALook == 1 ? "One more is" : worthALook + " more are") + " worth a look.";   /* what is said is what is listed */
        if (needYou == 0) return worthALook == 1 ? "All works. One thing is worth a look." : "All works. " + worthALook + " things are worth a look.";
        return (needYou == 1 ? "One thing needs you." : needYou + " things need you.") + more;
    }

    /** an error is shown when it came after the last repair of that same error */
    public static boolean stillShown(long errorAt, long repairedAt) { return errorAt > repairedAt; }

    /** the repairs' score from Trust Ledger rows {event, decision}; a later maint.verify PASS moves one UNRESOLVED to worked */
    public static Map<String, Object> repairScore(List<String[]> rows) {
        int pass = 0, fail = 0, open = 0, blocked = 0, broken = 0, later = 0;
        for (String[] r : rows) {
            String d = r[1] == null ? "" : r[1];
            if ("maint.verify".equals(r[0])) { if ("PASS".equals(d)) later++; continue; }
            if ("PASS".equals(d)) pass++; else if ("FAIL".equals(d)) fail++; else if ("UNRESOLVED".equals(d)) open++;
            else if ("BLOCKED".equals(d)) blocked++; else broken++;
        }
        later = Math.min(later, open);
        int worked = pass + later, tried = worked + fail + (open - later);
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("days", 30); o.put("worked", worked); o.put("failed", fail); o.put("open", open - later); o.put("blocked", blocked); o.put("broken", broken);
        o.put("rate", tried == 0 ? null : (Object) Math.round(100.0 * worked / tried));
        return o;
    }

    /* ---------------------------------------------------------------- what a Termux job's output means */

    /** the starter's last STEP / WAIT / OK line (null: nothing yet) */
    public static String stepOf(String text) {
        String step = null;
        for (String l : String.valueOf(text).split("\n")) {
            l = l.trim();
            if (l.startsWith("STEP ")) step = l.replaceFirst("^STEP \\d+/\\d+ ", "");
            else if (l.startsWith("OK ")) step = l.substring(3);
            else if (l.startsWith("WAIT ") && step != null && !step.contains("loading")) step = step + " (loading the model)";
        }
        return step;
    }

    /** null = READY (exit 0); OFF when the owner turned it off; else the reason in plain words */
    public static String searchVerdict(String text, int code, String err) {
        String t = String.valueOf(text);
        if (code == 0 && Pattern.compile("(?m)^READY ").matcher(t).find()) return null;
        if (Pattern.compile("(?m)^OFF ").matcher(t).find()) return OFF;
        return plainWhy(t + "\n" + (err == null ? "" : err));
    }

    /** Termux's answer in plain words */
    public static String plainWhy(String out) {
        Matcher m = Pattern.compile("LOW_RAM available_kb=(\\d+)").matcher(out);
        if (m.find()) return "the phone had only " + (Long.parseLong(m.group(1)) / 1024) + " MB of memory free; it needs 1 GB (close a model or a game, it starts again by itself).";
        if (out.contains("embedding model missing")) return "the 0.6B model is not in ~/models (Meridian setup brings it).";
        if (out.contains("search is not installed") || out.contains("llama-server not found")) return "its tools are not installed in Termux (Meridian setup installs them).";
        m = Pattern.compile("port (\\d+) is occupied").matcher(out);
        if (m.find()) return "another program uses port " + m.group(1) + ".";
        if (out.contains("is occupied")) return "another program uses port " + SEARCH_PORTS[0] + ".";
        m = Pattern.compile("(?m)^UNRESOLVED still loading after (\\d+) s").matcher(out);
        if (m.find()) return STILL_LOADING + " after " + m.group(1) + " s: the model may answer a little later (Core looks again by itself).";
        if (Pattern.compile("(?m)^KILLED ").matcher(out).find())
            return "Android stopped the search server while it was starting (nothing in its log). Turn on Developer options › Disable child process restrictions, then tap Repair again.";
        m = Pattern.compile("(?m)^FAILED (.+)$").matcher(out);
        String failed = null; while (m.find()) failed = m.group(1).trim();
        if (failed != null && !failed.isEmpty()) { String g = Catalogue.gist(failed); return (g.isEmpty() ? failed : g) + "."; }
        String rest = out.replaceAll("(?m)^\\s*(FAILED\\s*)?$", "").replaceAll("(?m)^exit -?\\d+\\s*$", "").trim();
        if (rest.isEmpty()) {
            Matcher x = Pattern.compile("(?m)^exit (-?\\d+)").matcher(out);
            return "Termux ended the job without a result" + (x.find() ? " (exit " + x.group(1) + ")" : "") + ": the server did not answer.";
        }
        String last = Catalogue.gist(rest.replace("FAILED", "").trim());
        return last.isEmpty() ? "it did not answer." : last + ".";
    }

    /* ---------------------------------------------------------------- helpers */

    static String joined(List<String> a) { return a == null || a.isEmpty() ? "" : String.join("; ", a) + "."; }
    static long days(long now, long at) { return Math.max(1, (now - at) / DAY); }
    static String clip(String s, int n) { return s == null ? "" : s.length() <= n ? s : s.substring(0, n); }
    public static String name(String app) {
        switch (app) { case "core": return "Core"; case "chat": return "Chat"; case "gaming": return "Gaming"; case "parallel": return "Parallel"; case "nullcloud": return "NullCloud"; default: return app; }
    }
}
