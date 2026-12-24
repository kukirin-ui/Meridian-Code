package meridian.core.work;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import meridian.engine.router.Choice;
import meridian.engine.router.Router;

/**
 * What Core says about a model port to every app (the asks models.state and models.serve): its state in one word, and, when
 * a start did not work, why in one sentence that says what to do. The last failed start of a port is remembered until the
 * port answers or is started again, for a week at most, also after Core itself started anew ({@link #text}, {@link #read}). The time comes in with every call: no clock in here.
 */
public final class PortStarts {
    private final Map<Integer, Boolean> starting = new ConcurrentHashMap<>();
    /** one failed start: when, and why */
    private static final class Failed { final long at; final String why; Failed(long at, String why) { this.at = at; this.why = why; } }
    private final Map<Integer, Failed> failed = new ConcurrentHashMap<>();
    /** how long a failure is worth saying */
    public static final long KEEP_MS = 7 * 24 * 3600_000L;
    /** told when the remembered failures change (Core writes {@link #text} down); null: nobody keeps them */
    public volatile Runnable changed;

    private void changed() { Runnable r = changed; if (r != null) r.run(); }
    private void forget(int port) { if (failed.remove(port) != null) changed(); }

    public void begin(int port) { starting.put(port, true); forget(port); }
    /** the start ended; why: "" when the port answers, else the sentence; now: when */
    public void ended(int port, String why, long now) { starting.remove(port); if (why != null && !why.isEmpty()) { failed.put(port, new Failed(now, why)); changed(); } }

    /** the remembered failures, one line each: port, when (ms), why */
    public String text() {
        StringBuilder b = new StringBuilder();
        for (Map.Entry<Integer, Failed> e : new java.util.TreeMap<>(failed).entrySet())
            b.append(e.getKey()).append('\t').append(e.getValue().at).append('\t').append(e.getValue().why.replaceAll("[\\t\\r\\n]+", " ")).append('\n');
        return b.toString();
    }

    /** what {@link #text} wrote, read back by a new Core: a line that is not whole, too old or from the future is left out */
    public void read(String text, long now) {
        for (String l : (text == null ? "" : text).split("\n", -1)) {
            String[] f = l.split("\t", 3);
            if (f.length < 3 || !f[0].matches("\\d{4,5}") || !f[1].matches("\\d{1,15}") || f[2].trim().isEmpty()) continue;
            long at = Long.parseLong(f[1]);
            if (at > now + 60_000 || now - at > KEEP_MS) continue;
            failed.putIfAbsent(Integer.parseInt(f[0]), new Failed(at, f[2].trim()));
        }
    }

    /** why, with the time when it is not just now: "Today at 14:05: ...", "Yesterday at 21:14: ...", "On 18 Dec at 09:30: ..." */
    static String said(String why, long at, long now, java.time.ZoneId zone) {
        if (now - at < 10 * 60_000L) return why;
        java.time.ZonedDateTime t = java.time.Instant.ofEpochMilli(at).atZone(zone);
        long days = java.time.temporal.ChronoUnit.DAYS.between(t.toLocalDate(), java.time.Instant.ofEpochMilli(now).atZone(zone).toLocalDate());
        String day = days <= 0 ? "Today" : days == 1 ? "Yesterday" : "On " + t.format(java.time.format.DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH));
        return day + " at " + t.format(java.time.format.DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH)) + ": " + why;
    }

    /** loaded, starting, stopped or failed */
    public String state(int port, Router.Health h, long now) {
        Failed f = failed.get(port);
        if (f != null && now - f.at > KEEP_MS) forget(port);
        if (h == Router.Health.UP || h == Router.Health.BUSY) { forget(port); return "loaded"; }
        if (h == Router.Health.LOADING || starting.containsKey(port)) return "starting";
        return failed.containsKey(port) ? "failed" : "stopped";
    }

    /** one port's row: seat is what the running server says it is (null when none answers), tps its measured speed (0: never measured) */
    public Map<String, Object> row(int port, Router.Health h, boolean paused, boolean inUse, Choice.Seat seat, double tps, long now, java.time.ZoneId zone) {
        Map<String, Object> o = new LinkedHashMap<>();
        String st = state(port, h, now);
        o.put("state", st); o.put("busy", paused || inUse || h == Router.Health.BUSY); o.put("paused", paused);
        o.put("running", ""); o.put("ctxNow", 0); o.put("vision", ""); o.put("tps", 0.0);
        if ("loaded".equals(st) && seat != null) {
            o.put("running", Choice.name(seat.model)); o.put("ctxNow", seat.ctx);
            o.put("vision", seat.vision == null ? "" : seat.vision ? "yes" : "no"); o.put("tps", Math.round(tps * 10) / 10.0);
        }
        Failed f = "failed".equals(st) ? failed.get(port) : null;
        o.put("why", f == null ? "" : said(f.why, f.at, now, zone));
        return o;
    }

    /** may another engine stop this port: "" (yes) or why not. Only a port the owner lets sleep, and only while it is idle */
    public static String mayStop(int port, String keep, int idle, Router.Health h, boolean paused, boolean inUse) {
        if ("manual".equals(keep)) return "Port " + port + " is set to be started and stopped by hand: only you stop it (Chat › Tweaks › Framework).";
        if (idle <= 0) return "Port " + port + " is set never to sleep: only you stop it (Chat › Tweaks › Framework).";
        if (paused) return "Port " + port + " is paused while you play: it goes on when the game closes.";
        if (inUse || h == Router.Health.BUSY) return "Port " + port + " is answering now. Try again when it is done.";
        if (h == Router.Health.LOADING) return "Port " + port + " is still loading its model. Try again when it is done.";
        return "";
    }

    /** the start's own words (engine/residency-manager's wake script, engine/start-port's last line) as one sentence; "" when it started */
    public static String words(int port, String text, String err) {
        String at = "Port " + port, last = "";
        for (String l : (text == null ? "" : text).split("\n")) {
            String t = l.trim();
            if (t.isEmpty()) continue;
            if (t.equals("READY") || t.equals("UP") || t.startsWith("READY " + port) || t.equals("UP " + port)) return "";
            if (t.matches("(NOFIT|TIGHT|UNKNOWN|NOWAKE|MISSING|BADPRESET|BADFLAG|NOBUILD|ARCH_UNKNOWN|BADMODEL|SLOW|FAIL)( .*)?")) last = t;
        }
        String rest = last.contains(" ") ? last.substring(last.indexOf(' ') + 1).trim() : "";
        String[] w = rest.split(" ");
        switch (last.isEmpty() ? "" : last.split(" ")[0]) {
            case "NOFIT":
                if (rest.startsWith("the Governor:")) return at + " was not started: Core's Governor says " + stop(rest.substring(13).trim());
                return at + " was not started: its model needs about " + w[0] + " MB and " + (w.length > 1 ? w[1] : "too few") + " MB are free. " + room(rest);
            case "TIGHT": return at + " was not started: its model needs about " + w[0] + " MB of the " + (w.length > 1 ? w[1] : "?") + " MB that are free, which leaves too little for the phone. " + room(rest);
            case "UNKNOWN":
                if ("NO_MEMORY_READING".equals(rest)) return at + " was not started: the free memory could not be read. Open Core once, then try again.";
                return at + " was not started: Core cannot tell how much memory its model needs (" + rest.toLowerCase(Locale.ROOT).replace('_', ' ') + "), and it does not guess.";
            case "NOWAKE": return at + " has no settings on this phone yet. Choose its model in Chat › Tweaks › Ports.";
            case "MISSING": return "The model of port " + port + " is not on the phone (" + rest.substring(rest.lastIndexOf('/') + 1) + "). Download it in Core › Models, or choose another one.";
            case "BADPRESET": return at + " was not started: its setting " + rest + " is not valid. Set it again in Chat › Tweaks › Ports.";
            case "BADFLAG": return at + " was not started: its llama.cpp build does not know the option " + rest + ". Take the option out, or build llama.cpp again.";
            case "NOBUILD": return at + " has no engine of its own on this phone yet. Build it in Chat › Tweaks › Ports.";
            case "ARCH_UNKNOWN": return at + " was not started: its llama.cpp build does not know this kind of model (" + rest + "). Build llama.cpp again for this port.";
            case "BADMODEL": return at + " was started and stopped again: its model cannot do the port's job (" + rest.replaceFirst("^\\d+ ", "") + ").";
            case "SLOW": return at + " is still loading its model after its time limit. Look again in a minute.";
            case "FAIL": return at + " was not started: the server ended while it loaded the model. Its log is ~/.meridian/ports/" + port + "/server.log in Termux.";
            default: return at + " was not started: " + (err != null && !err.isEmpty() ? stop(err) : "Termux gave no answer. Open Termux once, then try again.");
        }
    }
    /** what gives a model room: the ports that answer now were not stopped for it (the wake script's BUSY=8080,8081) */
    private static String room(String rest) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("BUSY=([\\d,]+)").matcher(rest);
        if (!m.find()) return "Close apps or stop another model, then try again.";
        String[] p = m.group(1).split(",");
        return p.length == 1 ? "Port " + p[0] + " is answering now and was left alone. Try again when it is done."
            : "Ports " + String.join(", ", p) + " are answering now and were left alone. Try again when they are done.";
    }
    private static String stop(String s) { return s.endsWith(".") ? s : s + "."; }
}
