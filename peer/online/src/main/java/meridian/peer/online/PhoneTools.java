package meridian.peer.online;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;

/**
 * What an agent outside may do with the phone itself, in Core: look at the screen, touch it, open and stop apps, install and
 * remove them, the internet switches, Termux, the project's own jobs. Core has these tools itself, so they also work while
 * Parallel, whose engines are the other tools, does not answer. No Android here: this class says which tools there are, what a
 * call must look like, what is never done and what the owner is asked; OnlineApi does the work through Core's helper.
 * <ul>
 * <li>Meridian's own five apps: one Allow for HANDS_MS. Whatever a finger can do there, the agent can do, except to answer
 *     Meridian's own questions: those take a real finger only (front/shell ConfirmDialog), a tool's question and a touch never
 *     run at the same time (GateServer), and the notification shade is never touched (phone/elevation far.*).</li>
 * <li>Any other app: one Allow for that app, for APP_MS. Banks, wallets, passwords, messages, mail, calls, health, Android's
 *     settings and its install and permission screens: never. They are known by the package's name, so the owner still reads
 *     the name before he allows an app.</li>
 * <li>Words to the owner (tell_owner): never asked, shown with the agent's name, one at a time, ten seconds apart.</li>
 * <li>Installing, removing, a switch, a link, a command: asked every time, with everything the agent sent.</li>
 * </ul>
 */
public final class PhoneTools {
    public static final String NO_WORDS = "No words were found on the screen.";
    public static final long HANDS_MS = 60 * 60_000L, COMMANDS_MS = 30 * 60_000L, APP_MS = 10 * 60_000L;
    static final String HANDS = "meridian", COMMANDS = "commands";
    public static final List<String> FAMILY = Arrays.asList("com.meridian.core", "com.meridian.chat", "com.meridian.shell.gaming", "com.meridian.parallel", "com.meridian.nullcloud");
    private static final Map<String, String> SHORT = new LinkedHashMap<>();
    static { String[] n = { "core", "chat", "gaming", "parallel", "nullcloud" }; for (int i = 0; i < n.length; i++) SHORT.put(n[i], FAMILY.get(i)); }
    static final Pattern PKG = Pattern.compile("[a-zA-Z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+){1,8}"), APK = Pattern.compile("/(?:storage/emulated/0|sdcard)(?:/[A-Za-z0-9_.()@+ -]{1,128}){1,8}\\.apk"),
        NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_-]{0,60}"), TEXT = Pattern.compile("[A-Za-z0-9 _+\\-*/=().,:;<>!?#%@&\\[\\]{}^~|]{1,200}"), URL = Pattern.compile("https://[A-Za-z0-9.-]{3,200}(?::\\d{2,5})?(?:/[A-Za-z0-9_.~:/?#@!&*+,;=%-]{0,1500})?");
    private static final Pattern SOURCE = Pattern.compile("[A-Za-z0-9_-]+(/[A-Za-z0-9_.-]+){1,14}");
    private static final Pattern ALLOW = Pattern.compile("(?i)allow|dopusti|dozvoli");
    private static final Map<String, String> CHATS = new LinkedHashMap<>();
    static { CHATS.put("claude", "com.anthropic.claude"); CHATS.put("chatgpt", "com.openai.chatgpt"); CHATS.put("gemini", "com.google.android.apps.bard"); CHATS.put("grok", "ai.x.grok"); }
    /** the package of the chat app an agent brings the owner back to, or "" */
    /** the app an agent of this name talks in, "" when it is not known */
    public static String chatOf(String client) { String c = client == null ? "" : client.toLowerCase(java.util.Locale.ROOT); for (Map.Entry<String, String> e : CHATS.entrySet()) if (c.contains(e.getKey())) return e.getValue(); return ""; }
    public static String chat(Map<String, Object> a) { return CHATS.getOrDefault(str(a, "chat"), ""); }
    /** apps that are never looked at or touched, whatever is allowed: by a part of the package's name */
    private static final Pattern NEVER = Pattern.compile("(bank|banka|banking|zaba|\\bpbz|erste|raiffeisen|\\botp|\\bhpb|aircash|keks|revolut|paypal|transferwise|\\bwise|\\bn26|monzo|payment|\\bpay\\b|samsungpay|\\.spay|wallet|crypto|binance|coinbase|kraken|metamask|ledger"
        + "|authenticator|authy|\\b2fa|password|passkey|bitwarden|lastpass|keepass|dashlane|proton|whatsapp|telegram|signal|viber|facebook\\.orca|messenger|messaging|\\.mms|\\.sms|dialer|incallui|\\.contacts|\\.gm\\b|gmail|\\bmail|email|outlook"
        + "|health|gallery|photos|securefolder|knox|systemui|\\.settings|permissioncontroller|packageinstaller|com\\.android\\.vending|\\.credential)", Pattern.CASE_INSENSITIVE);

    private final LongSupplier now; private final Map<String, Long> until = new ConcurrentHashMap<>();   /* visit and scope -> when it ends */
    public PhoneTools(LongSupplier nowMs) { now = nowMs; }

    /** a question for the owner before a call, and what his yes opens ("" for this one call only) */
    public static final class Ask {
        public final String title, text, scope; public final long forMs;
        /** the owner may also give this one for as long as the access is open, with a button of its own */
        public boolean longer() { return scope.equals(HANDS) || scope.equals(COMMANDS); }
        /** a plain yes covers this one call only; what lasts is the other button */
        public boolean once() { return scope.equals(COMMANDS); }
        /** the words on that button */
        public String button() { return scope.equals(COMMANDS) ? "For 30 minutes" : scope.equals(HANDS) ? "Until Online ends" : ""; }
        Ask(String title, String text, String scope, long forMs) { this.title = title; this.text = text; this.scope = scope; this.forMs = forMs; }
    }

    /* ---------- the tools, in MCP's form ---------- */
    private static final Map<String, Map<String, Object>> TOOLS = new LinkedHashMap<>();
    private static final String APP = "one of Meridian's apps (core, chat, gaming, parallel, nullcloud) or another app's package name; without it, whichever of Meridian's apps is in front";
    static {
        tool("phone_look", "See the phone's screen now: a picture, or the words and buttons on it with the middle of each (x, y in the screen's own pixels, for phone_touch). The app in front has to be the one you name.", false, false,
            p("what", "string", "picture, words (exact places, slower) or both", "picture", "words", "both"), p("app", "string", APP),
            p("x", "integer", "a part of the screen only, larger: its left edge"), p("y", "integer", "its top edge"), p("w", "integer", "its width"), p("h", "integer", "its height"));
        tool("phone_touch", "Touch the screen as a finger does. The app in front has to be the one you name, else nothing is touched.", false, false,
            need(p("do", "string", "tap (x, y), swipe (x, y to x2, y2 in ms), type (text, into the field that is active) or key", "tap", "swipe", "type", "key")),
            p("x", "integer", "in the screen's own pixels"), p("y", "integer", ""), p("x2", "integer", "swipe: where it ends"), p("y2", "integer", ""), p("ms", "integer", "swipe: how long, 50 to 5000"),
            p("text", "string", "plain English letters, digits and signs, up to 200; no quotes"), p("key", "string", "back, home, enter or delete", "back", "home", "enter", "delete"),
            p("app", "string", APP), p("then", "string", "look at the screen after it", "nothing", "picture", "words"));
        tool("phone_record", "Make a film or a full-size picture of the screen, for the owner to use. It stays on his phone (Movies/Meridian, Pictures/Meridian) and is not sent to you. A film ends by itself when another app comes in front.", false, false,
            need(p("do", "string", "film, stop, picture, or list what is there", "film", "stop", "picture", "list")), p("name", "string", "the file's name: letters, digits, - and _"), p("seconds", "integer", "how long the film is, 5 to 180"), p("app", "string", APP));
        tool("app_open", "Open an app and say how long Android took to start it.", false, false, need(p("app", "string", APP)), p("fresh", "boolean", "stop it first, so that it starts from nothing (a cold start)"));
        tool("back_to_chat", "Open the chat app in which the owner talks to you, so that he sees what you wrote. Use it when you are done with his phone, or need an answer from him, after you have written it. It only opens the app: nothing there is looked at or touched.", false, false,
            need(p("chat", "string", "the app you are in", "claude", "chatgpt", "gemini", "grok")));
        tool("tell_owner", "Write to the owner in a small window over whatever he is using on this phone. news: something is done or found, and you go on at once. question: you need him to decide, and you get his answer, tapped or written (it can take a while; while it is open nothing can be touched). His answer is words, not an Allow: what has to be allowed is still asked by Meridian. Write short, in his language, and only when it is worth interrupting him.", false, false,
            need(p("kind", "string", "", "news", "question")), need(p("text", "string", "up to 400 characters")), p("a", "string", "question: a short answer he can tap, up to 24 characters"), p("b", "string", "a second one"));
        tool("app_stop", "Stop an app as Android's Force stop does: what it was doing ends.", false, false, need(p("app", "string", APP)));
        tool("app_log", "The newest lines of the log of one of Meridian's apps (crashes, calls to Core with their time as MeridianCall).", false, false, need(p("app", "string", "core, chat, gaming, parallel or nullcloud")), p("find", "string", "only lines with this text"));
        tool("app_list", "The installed apps with their versions: Meridian's own, or all that were added to the phone.", false, false, p("which", "string", "", "meridian", "all"));
        tool("app_install", "Install or update an app from an .apk file in the phone's shared storage. The owner is asked each time.", false, true, need(p("path", "string", "for example /sdcard/Download/app.apk (a file in Termux: copy it there first)")));
        tool("app_remove", "Remove an app that was added to the phone, with its data. The owner is asked each time. Meridian Core and Termux are never removed: this connection stands on them.", false, true, need(p("app", "string", "its package name")));
        tool("open_link", "Open a web page in the phone's browser. The owner is asked each time. To look at it, name the browser's package in phone_look.", false, false, need(p("url", "string", "an https address")));
        tool("switches", "Meridian's switches (the internet for all apps, for Core, each app's helper, the Translator): read them, or turn one. Turning is asked each time. With the internet off this connection ends.", false, false, p("id", "string", "as the list names it"), p("on", "boolean", "turn it on or off"));
        tool("run_command", "Run a shell command on the phone in Termux, as the owner, and get its output. The owner is asked and sees all of it; he may let ordinary commands run for half an hour, and one that deletes, installs, sends or reaches for keys asks every time.", false, true, need(p("command", "string", "")));
        tool("project_job", "Meridian's own source on this phone (~/Meridian-Code): its state, the newest commits of its branch, its tests, a build of the five apps (unsigned, in ~/mapk). Tests and a build take long and go on by themselves: ask for the result.", false, false,
            need(p("job", "string", "", "state", "pull", "tests", "build", "result")));
        tool("repair_app", "Repair one of Meridian's own apps on this phone after it fell over, step by step, each judged by a measurement and none to be skipped: start (the newest crash file and the line of the source), read (more of the source), prove (a new test that has to FAIL on the source as it is), patch (a git diff; that test and all others beside it have to pass), build (the new APK, here), then the owner signs it himself in Termux, you install it with app_install and do the same taps again, and close says so. It works in a copy of the source. A diff may not touch tests, tools, signing or release. Nothing is pushed.", false, false,
            need(p("do", "string", "", "start", "read", "prove", "patch", "build", "state", "close", "drop")), p("which", "string", "start: the app", "core", "chat", "gaming", "parallel", "nullcloud", "glegoo"), p("file", "string", "read: a file of the source. prove: where the new test lies, <area>/<station>/src/test/java/…Test.java or <area>/<station>/test/…test.js"),
            p("from", "integer", "read: the first line"), p("to", "integer", "read: the last line"), p("text", "string", "prove: the whole test. patch: the diff. close: what you did again in the app"));
        tool("trip_log", "What Core measured while you use this phone: free memory, the battery's heat, how far the clocks are held, whether Core's helper (ADB) runs, every 5 s, and each of your steps with its time and whether it worked. It starts by itself with your first step.", false, false,
            p("lines", "integer", "how many of the newest lines, 200 without it"), p("last", "boolean", "the trip before this one"));
        tool("self_test", "Meridian's Self-Test: every app opened and checked as it runs on this phone. While it runs, nothing else may touch the screen.", false, false, need(p("do", "string", "start, state (with the last report) or stop", "start", "state", "stop")), p("size", "string", "", "quick", "full"));
    }
    private static Map<String, Object> p(String name, String type, String what, String... of) {
        Map<String, Object> m = new LinkedHashMap<>(); m.put("name", name); m.put("type", type); if (!what.isEmpty()) m.put("description", what); if (of.length > 0) m.put("enum", new ArrayList<Object>(Arrays.asList(of))); return m;
    }
    private static Map<String, Object> need(Map<String, Object> p) { p.put("need", true); return p; }
    @SafeVarargs private static void tool(String name, String what, boolean reads, boolean undoes, Map<String, Object>... ps) {
        Map<String, Object> props = new LinkedHashMap<>(), s = new LinkedHashMap<>(), n = new LinkedHashMap<>(), t = new LinkedHashMap<>(); List<Object> must = new ArrayList<>();
        for (Map<String, Object> q : ps) { Map<String, Object> m = new LinkedHashMap<>(q); String k = String.valueOf(m.remove("name")); if (m.remove("need") != null) must.add(k); props.put(k, m); }
        s.put("type", "object"); s.put("properties", props); s.put("required", must); s.put("additionalProperties", false);
        n.put("readOnlyHint", reads); n.put("destructiveHint", undoes); n.put("openWorldHint", name.equals("open_link") || name.equals("run_command"));
        t.put("name", name); t.put("description", what); t.put("inputSchema", s); t.put("annotations", n); TOOLS.put(name, t);
    }
    public static boolean has(String tool) { return TOOLS.containsKey(tool); }
    public static List<Object> list() { return new ArrayList<Object>(TOOLS.values()); }

    /* ---------- one call: is it whole, may it be, is the owner asked ---------- */
    /** the package a call is about: a short name of the family, a package, or "" for whichever of the family is in front */
    public static String pkg(Map<String, Object> a) { String s = str(a, "app").trim(); return SHORT.getOrDefault(s.toLowerCase(java.util.Locale.ROOT), s); }
    public static boolean family(String pkg) { return pkg.isEmpty() || FAMILY.contains(pkg); }

    /** why this call is not done at all, or "" */
    public static String refuse(String tool, Map<String, Object> a) {
        Map<String, Object> t = TOOLS.get(tool); if (t == null) return "";
        Map<String, Object> s = GateServer.map(t.get("inputSchema")), props = GateServer.map(s.get("properties"));
        for (Object k : (List<?>) s.get("required")) if (a.get(k) == null) return "Not done: " + k + " is missing.";
        for (Map.Entry<String, Object> e : a.entrySet()) {
            Map<String, Object> want = GateServer.map(props.get(e.getKey())); Object v = e.getValue();
            if (want.isEmpty()) return "Not done: " + tool + " has no " + e.getKey() + ".";
            String type = String.valueOf(want.get("type"));
            if (type.equals("string") && !(v instanceof String) || type.equals("boolean") && !(v instanceof Boolean) || type.equals("integer") && !whole(v)) return "Not done: " + e.getKey() + " has to be " + (type.equals("integer") ? "a whole number from 0 to 20000." : "a " + type + ".");
            if (want.get("enum") instanceof List && !((List<?>) want.get("enum")).contains(v)) return "Not done: " + e.getKey() + " is one of " + want.get("enum") + ".";
        }
        String app = pkg(a);
        if (!app.isEmpty() && !PKG.matcher(app).matches()) return "Not done: that is no app's name.";
        switch (tool) {
            case "phone_touch": {
                String d = str(a, "do");
                if (d.equals("tap") && !has(a, "x", "y") || d.equals("swipe") && !has(a, "x", "y", "x2", "y2")) return "Not done: a " + d + " needs its places.";
                if (d.equals("swipe") && a.get("ms") != null && (num(a, "ms", 0) < 50 || num(a, "ms", 0) > 5000)) return "Not done: ms is 50 to 5000.";
                if (d.equals("type") && !TEXT.matcher(str(a, "text")).matches()) return "Not done: only plain English letters, digits and signs can be typed, up to 200 and without quotes.";
                if (d.equals("key") && str(a, "key").isEmpty()) return "Not done: which key?";
                break;
            }
            case "tell_owner": {
                String said = str(a, "text").trim(); if (said.isEmpty() || said.length() > 400) return "Not done: 1 to 400 characters.";
                for (String k : new String[] { "a", "b" }) if (a.get(k) != null) {
                    String offer = str(a, k).trim(); if (offer.isEmpty() || offer.length() > 24) return "Not done: an answer to tap is 1 to 24 characters.";
                    if (ALLOW.matcher(offer).find()) return "Not done: no answer may look like Meridian's own Allow.";
                }
                break;
            }
            case "phone_look": if (has(a, "w") != has(a, "h") || has(a, "w") && (num(a, "w", 0) < 40 || num(a, "h", 0) < 40)) return "Not done: a part needs its width and height, 40 or more."; break;
            case "phone_record":
                if ((str(a, "do").equals("film") || str(a, "do").equals("picture")) && !NAME.matcher(str(a, "name")).matches()) return "Not done: give it a name of letters, digits, - and _.";
                if (str(a, "do").equals("film") && (num(a, "seconds", 0) < 5 || num(a, "seconds", 0) > 180)) return "Not done: a film is 5 to 180 seconds long.";
                break;
            case "repair_app": {
                String d = str(a, "do"), code = str(a, "text"), f = str(a, "file");
                if (d.equals("start") && str(a, "which").isEmpty()) return "Not done: which app?";
                if ((d.equals("read") || d.equals("prove")) && (!SOURCE.matcher(f).matches() || f.contains(".."))) return "Not done: a file of the source, such as front/glegoo/web/glegoo.js.";
                if (d.equals("read") && !has(a, "from", "to")) return "Not done: from which line to which?";
                if ((d.equals("prove") || d.equals("patch") || d.equals("close")) && (code.trim().isEmpty() || code.length() > 60_000)) return "Not done: text has to hold it, up to 60000 characters.";
                break;
            }
            case "app_log": if (app.isEmpty() || !family(app)) return "Not done: only the logs of Meridian's own apps are given out."; break;
            case "app_install": if (!APK.matcher(str(a, "path")).matches() || str(a, "path").contains("/..") || str(a, "path").contains("/./")) return "Not done: the path has to be an .apk in /sdcard or /storage/emulated/0."; break;
            case "app_remove": if (app.isEmpty()) return "Not done: which app?"; if (app.equals("com.meridian.core") || app.startsWith("com.termux")) return "Not done: this connection stands on Meridian Core and Termux."; return "";   /* removing is not looking inside: the owner reads the name */
            case "open_link": if (!URL.matcher(str(a, "url")).matches()) return "Not done: a whole https address, please."; break;
            case "switches": if ((a.get("on") != null) != (a.get("id") != null)) return "Not done: a switch is turned by its id and on."; break;
            case "run_command": if (str(a, "command").trim().isEmpty() || str(a, "command").length() > 100_000) return "Not done: a command, up to 100000 characters."; break;
            default:
        }
        if (app.startsWith("com.termux") && !tool.equals("app_open")) return "Not done: Termux's own screen is not used from outside. Use run_command.";
        if (!family(app) && NEVER.matcher(app).find()) return "Not done: apps like this one (money, passwords, messages, health, Android's own settings) are never used from outside. Ask the owner to do it himself.";
        return "";
    }
    /** the question before this call; null when the owner already allowed it or it only reads what is Meridian's */
    public Ask asks(String client, String tool, Map<String, Object> a, String visit) {
        String app = pkg(a);
        switch (tool) {
            case "app_install": case "app_remove": case "open_link": return new Ask(tool.replace('_', ' '), Asked.words(a), "", 0);
            /* the owner may let commands run for half an hour, with a button of its own (his word, 29 December 2026); each still shows in
               Termux's window and in "What it did". What deletes, installs, sends out, or reaches for keys and Android's own settings asks every time */
            case "run_command": { boolean always = weighty(str(a, "command")); return !always && open(visit, COMMANDS) ? null : new Ask("run command", Asked.words(a), always ? "" : COMMANDS, always ? 0 : COMMANDS_MS); }
            /* a test and a repair are code that runs in Termux: they are asked about like any other command, whole */
            case "repair_app": if (!str(a, "do").equals("prove") && !str(a, "do").equals("patch")) break; else { boolean always = weighty(str(a, "text")); return !always && open(visit, COMMANDS) ? null : new Ask(str(a, "do").equals("prove") ? "try a test of an app" : "try a repair of an app", Asked.words(a), always ? "" : COMMANDS, always ? 0 : COMMANDS_MS); }
            case "switches": return a.get("on") == null ? null : new Ask("turn a switch", Asked.words(a), "", 0);
            case "trip_log": case "tell_owner": return null;   /* it only shows words, and Meridian says whose they are */
            case "app_list": return "all".equals(a.get("which")) ? new Ask("see which apps you have", "The names and versions of all apps that were added to this phone.", "", 0) : null;
            default:
        }
        if (family(app)) return open(visit, HANDS) ? null : new Ask("use Meridian's apps for 60 minutes",
            "For the next 60 minutes (or, with the longer button, until Online ends) it may open, look at, touch, film and stop Meridian's five apps and read their logs, start Self-Test, test, build and begin to repair Meridian's own source, and bring you back to its chat, without asking again. "
            + "Whatever your finger can do in those apps, it can do too.\nIt cannot answer Meridian's own questions: those take your finger. Installing, removing and other apps still ask every time, and commands have a question of their own.\nTake it back any time: Core, Assistants, Online access, Send out.", HANDS, HANDS_MS);
        return open(visit, app) ? null : new Ask("use " + app + " for 10 minutes", "For the next 10 minutes it may open, look at and touch this one app:\n" + app + "\nIt sees and can do there whatever you can, also with the accounts you are signed in to.", app, APP_MS);
    }
    private static final Pattern WEIGHTY = Pattern.compile("(?i)(^|[^\\w.-])(rm|rmdir|shred|dd|mkfs\\S*|truncate|mv|chmod|chown|kill|killall|pkill|su|sudo|tsu|adb|rish|pm|am|cmd|settings|setprop|svc|content|apt|apt-get|pkg|dpkg|pip3?|npm|npx|cargo|ssh|scp|sftp|rsync|nc|netcat|telnet|ftp|crontab|eval|base64|xxd|termux-\\S+)(\\s|$|;)"
        + "|\\bgit\\s+(-\\S+\\s+\\S+\\s+)*(push|clean|reset|remote|config|rebase|filter-\\S+)|\\bfind\\b.*-(delete|exec)|\\bcurl\\b.*\\s(-T|-F|-d|-X|--data\\S*|--form\\S*|--upload-file)\\b|\\bwget\\b.*--post|\\.ssh|\\.gnupg|keystore|\\.jks|\\.netrc|\\.env\\b|passw|secret|token|credential|meridian-keys|\\|\\s*(ba|da|z)?sh\\b", Pattern.DOTALL);
    /** a command that asks every time, whatever was allowed. A list is no wall: it catches the usual ways, and the owner sees every command */
    static boolean weighty(String command) { return command.length() > 6000 || WEIGHTY.matcher(command).find(); }
    /** the owner said yes to a question that opens something for a while; lasting: with the button that says so */
    public void granted(String visit, Ask q, boolean lasting, long forMs) { if (q.once()) { if (lasting) until.put(visit + " " + q.scope, now.getAsLong() + q.forMs); } else granted(visit, q, forMs); }
    public void granted(String visit, Ask q, long forMs) { if (q.longer()) until.put(visit + " " + q.scope, now.getAsLong() + Math.max(q.forMs, forMs)); else granted(visit, q); }
    public void granted(String visit, Ask q) { if (!q.scope.isEmpty() && !q.once()) until.put(visit + " " + q.scope, now.getAsLong() + q.forMs); }
    public boolean open(String visit, String scope) { Long u = until.get(visit + " " + scope); return u != null && now.getAsLong() < u; }
    /** minutes one agent may still use Meridian's apps, 0 when it may not */
    public long minutes(String visit) { Long u = until.get(visit + " " + HANDS); return u == null ? 0 : Math.max(0, (u - now.getAsLong() + 59_999) / 60_000); }
    public void forget(String visit) { until.keySet().removeIf(k -> k.startsWith(visit + " ")); }

    /* ---------- the words on the screen, from Android's own dump ---------- */
    private static final Pattern NODE = Pattern.compile("<node\\b[^>]*>"), BOUNDS = Pattern.compile("\\[(-?\\d+),(-?\\d+)\\]\\[(-?\\d+),(-?\\d+)\\]");
    /** one line for each thing with words or that can be tapped: its words, the middle of it, and whether it can be tapped; what is typed into a password field is never given out */
    public static String words(String dump) {
        StringBuilder out = new StringBuilder(); int n = 0; java.util.regex.Matcher m = NODE.matcher(dump == null ? "" : dump);
        while (m.find() && n < 400) {
            String x = m.group(); boolean tap = attr(x, "clickable").equals("true"), secret = attr(x, "password").equals("true");
            String t = secret ? "(a password field)" : attr(x, "text"); if (t.isEmpty()) t = attr(x, "content-desc"); if (t.isEmpty() && tap) t = attr(x, "resource-id"); if (t.trim().isEmpty()) continue;
            java.util.regex.Matcher b = BOUNDS.matcher(attr(x, "bounds")); if (!b.find()) continue;
            int l = Integer.parseInt(b.group(1)), o = Integer.parseInt(b.group(2)), r = Integer.parseInt(b.group(3)), u = Integer.parseInt(b.group(4)); if (r <= l || u <= o) continue;
            t = t.replaceAll("\\s+", " ").trim(); if (t.length() > 160) t = t.substring(0, 160) + "…";
            out.append((l + r) / 2).append(',').append((o + u) / 2).append(tap ? "  [tap] " : "  ").append(t).append('\n'); n++;
        }
        return n == 0 ? NO_WORDS : out.toString();
    }
    private static String attr(String node, String name) {
        int i = node.indexOf(" " + name + "=\""); if (i < 0) return ""; i += name.length() + 3; int j = node.indexOf('"', i); if (j < 0) return "";
        return node.substring(i, j).replace("&#10;", " ").replace("&quot;", "\"").replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&");
    }

    public static String str(Map<String, Object> a, String k) { return a.get(k) instanceof String ? (String) a.get(k) : ""; }
    public static int num(Map<String, Object> a, String k, int other) { return a.get(k) instanceof Number ? ((Number) a.get(k)).intValue() : other; }
    private static boolean whole(Object v) { if (!(v instanceof Number)) return false; double d = ((Number) v).doubleValue(); return d == Math.rint(d) && d >= 0 && d <= 20000; }
    private static boolean has(Map<String, Object> a, String... ks) { for (String k : ks) if (a.get(k) == null) return false; return true; }
}
