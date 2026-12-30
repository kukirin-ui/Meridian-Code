package meridian.peer.online;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.LongSupplier;
import meridian.kernel.json.Json;
import meridian.kernel.rust.RustCore;

/**
 * The bytes of the online gate. It listens on this phone's own address only; the tunnel (cloudflared in Termux) brings requests to
 * it. Who may come in and what MCP says is decided in Rust (native/gate); this class reads HTTP, asks there, and does what the
 * answer names: replies, lists the tools, or runs one.
 *   a tool that changes something or runs a program   waits for the owner's Allow (Hands.asks says when and in which words)
 *   a tool that takes longer than an online agent waits   goes on here; the agent gets a ticket and calls wait_for
 *   the tunnel                                         says its address and that it lives with a key only its script has; when it
 *                                                      is silent for SILENT_MS, or the owner's time is over, the gate shuts and
 *                                                      every access ends (nothing of it is ever written down)
 */
public final class GateServer implements Closeable {
    /** how long one call may keep an agent waiting before it gets a ticket. The tunnel itself ends an answer that takes about 100 s
     *  ("Bad Gateway", S26, 26 December: a command that waited for the owner's Allow was lost that way) */
    public static final long WAIT_MS = 60_000, SILENT_MS = 90_000, KEEP_MS = 30 * 60_000;
    static final int HEAD_MAX = 32 * 1024, BODY_MAX = 1 << 20, AT_ONCE = 12, WORKS = 6;

    /** what Core does for the gate */
    public interface Hands {
        /** the tools this phone offers now, in MCP's form; each may carry annotations.readOnlyHint */
        List<Object> tools() throws Exception;
        /** runs one: { ok, text, png (base64, or "") } */
        Map<String, Object> use(String tool, Map<String, Object> args, String client, String visit) throws Exception;
        /** the owner's yes to one call; null when he did not answer in time. It blocks. */
        Boolean allow(String client, String tool, String what, long ms) throws InterruptedException;
        /** the same with the whole question: it may have a button that lets more than this one through */
        default Boolean allow(String client, PhoneTools.Ask q, long ms) throws InterruptedException { return allow(client, q.title, q.text, ms); }
        /** why this call cannot run as it was sent, or "": the owner must never allow one thing and get another */
        default String unfit(Map<String, Object> args) { return ""; }
        /** why this call is never done, whatever the owner would say, or "" */
        default String refuses(String tool, Map<String, Object> args) { return ""; }
        /** what the owner is asked before this call; null: nothing (it only reads, or he allowed it for a while) */
        default PhoneTools.Ask asks(String client, String tool, Map<String, Object> args, String visit, boolean reads) { return reads ? null : new PhoneTools.Ask(tool, Asked.words(args), "", 0); }
        /** his yes to a question that opens something for a while */
        default void granted(String visit, PhoneTools.Ask q) { }
        /** an agent wants to come in: { id, name, host, number }. The owner's answer comes back through consent() */
        void ask(Map<String, Object> question);
        /** why the gate has to shut now (the owner's internet switch is off), or null; asked every few seconds */
        String mustShut();
        /** how the way through the tunnel does, in the script's words: kept with the visit's log */
        default void note(String text) { }
        /** somebody came, went or used something, or the gate shut: the page may look again */
        void changed();
    }

    private final Hands hands; private final LongSupplier now;   /* milliseconds */
    private final SecureRandom random = new SecureRandom();
    private final ServerSocket socket, own; private final String key;   /* own: the tunnel's script only, so that nobody outside can keep it out */
    /** a request that is not whole after this long is dropped; a limit for each read alone let one sign every ten seconds hold a place for hours */
    static volatile int readMs = 20_000;
    private final ExecutorService doors = new ThreadPoolExecutor(1, AT_ONCE, 20, TimeUnit.SECONDS, new SynchronousQueue<>(), r -> thread(r, "gate"));
    private final ExecutorService script = Executors.newFixedThreadPool(2, r -> thread(r, "gate-script"));
    private final ExecutorService works = Executors.newFixedThreadPool(WORKS, r -> thread(r, "gate-work"));
    private final Map<String, Work> tickets = new ConcurrentHashMap<>();
    private final java.util.Set<String> sentOut = ConcurrentHashMap.newKeySet();   /* grants the owner took back */
    private final long until; private volatile long heard; private volatile boolean open = true; private volatile String base = "", why = ""; private volatile int naming = -1;
    private String state = "{}";   /* the gate's memory, under this */
    private volatile List<Object> known = new ArrayList<>(); private long knownAt = Long.MIN_VALUE; private final Object reading = new Object();
    private volatile String toolsWhy = ""; private final Object asking = new Object();   /* one question at a time */

    private static final class Work { final String visit; final Future<Map<String, Object>> f; final long at; Work(String visit, Future<Map<String, Object>> f, long at) { this.visit = visit; this.f = f; this.at = at; } }

    /** opens on a free port of 127.0.0.1; it serves nobody before the tunnel named its address. forMs: when it shuts by itself */
    public GateServer(Hands hands, LongSupplier nowMs, long forMs) throws IOException {
        this.hands = hands; this.now = nowMs; until = nowMs.getAsLong() + forMs; heard = nowMs.getAsLong();
        byte[] k = new byte[24]; random.nextBytes(k); key = hex(k);
        socket = new ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"));
        try { own = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1")); } catch (IOException e) { socket.close(); throw e; }
        thread(() -> listen(socket, doors, false), "gate-door").start(); thread(() -> listen(own, script, true), "gate-script-door").start();
        thread(this::watch, "gate-watch").start();
    }
    private static Thread thread(Runnable r, String name) { Thread t = new Thread(r, name); t.setDaemon(true); return t; }

    public int port() { return socket.getLocalPort(); }
    /** only for the tunnel's own script: where it speaks, and its key */
    public int scriptPort() { return own.getLocalPort(); }
    public String key() { return key; }
    public String address() { return base.isEmpty() ? "" : base + "/mcp"; }
    /** for how many seconds the tunnel stands while the internet does not know its name yet; -1: it does not wait for that */
    public int naming() { return naming; }
    public boolean isOpen() { return open; }
    /** why it shut by itself; "" while it is open or when the owner shut it */
    public String why() { return why; }
    public long until() { return until; }

    public Map<String, Object> status() { return rust("status", new LinkedHashMap<>()); }
    /** reads the tools before anybody asks: their app may be closed and need seconds to start, and the owner sees at once when it cannot */
    public void warm() {
        try { works.execute(() -> { try { tools(); toolsWhy = ""; } catch (Exception e) { toolsWhy = plain(e); } hands.changed(); }); }
        catch (RejectedExecutionException e) { toolsWhy = "the gate is shut"; }
    }
    /** how many tools are ready (wait_for aside), 0 while they are being read or could not be */
    public int toolCount() { return known.size(); }
    public String toolsWhy() { return toolsWhy; }
    /** the owner's answer to ask() */
    public boolean consent(String id, boolean allow) { Map<String, Object> q = new LinkedHashMap<>(); q.put("id", id); q.put("allow", allow); boolean ok = Boolean.TRUE.equals(rust("consent", q).get("ok")); hands.changed(); return ok; }
    /** what it already asked for ends too: its open question is taken back, and nothing of it starts any more */
    public boolean revoke(String visit) {
        Map<String, Object> q = new LinkedHashMap<>(); q.put("grant", visit); boolean ok = Boolean.TRUE.equals(rust("revoke", q).get("ok"));
        if (ok) { sentOut.add(visit); for (Work w : tickets.values()) if (w.visit.equals(visit)) w.f.cancel(true); }
        hands.changed(); return ok;
    }

    @Override public void close() { shut(""); }
    private void shut(String reason) {
        synchronized (this) { if (!open) return; open = false; why = reason; state = "{}"; base = ""; }
        for (ServerSocket x : new ServerSocket[] { socket, own }) try { x.close(); } catch (IOException e) { /* it is shut either way */ }
        doors.shutdownNow(); script.shutdown(); works.shutdownNow(); tickets.clear();
        hands.changed();
    }
    private void watch() {
        while (open) {
            try { Thread.sleep(1000); } catch (InterruptedException e) { return; }
            long t = now.getAsLong();
            if (t >= until) shut("Its time was over.");
            else if (t - heard > SILENT_MS) shut(base.isEmpty() ? "The tunnel did not start." : "The tunnel ended.");
            else if (t / 1000 % 3 == 0) { String no = hands.mustShut(); if (no != null) shut(no); }
            tickets.values().removeIf(w -> t - w.at > KEEP_MS);
        }
    }

    /** one question to native/gate with the state that is now; it keeps the new one */
    private synchronized Map<String, Object> rust(String op, Map<String, Object> q) {
        q.put("op", op); q.put("now", (double) (now.getAsLong() / 1000)); q.put("state", Json.parse(state));
        Map<String, Object> r = map(Json.parse(RustCore.call("gate", Json.json(q))));
        if (open && r.containsKey("state")) state = Json.json(r.remove("state"));
        return r;
    }

    /* ---------- HTTP ---------- */
    private void listen(ServerSocket at, ExecutorService by, boolean mine) {
        while (open) {
            Socket s;
            try { s = at.accept(); } catch (IOException e) { return; }
            try { by.execute(() -> serve(s, mine)); }
            catch (RejectedExecutionException e) { try (Socket x = s) { send(x.getOutputStream(), 503, new LinkedHashMap<>(), "Busy."); } catch (IOException gone) { /* it went first */ } }
        }
    }
    /** the whole request within one limit, however slowly it drips */
    private static final class Timed extends java.io.FilterInputStream {
        private final Socket s; private final long end = System.nanoTime() + readMs * 1_000_000L;
        Timed(Socket s) throws IOException { super(s.getInputStream()); this.s = s; }
        private void left() throws IOException { long ms = (end - System.nanoTime()) / 1_000_000; if (ms <= 0) throw new java.net.SocketTimeoutException("too slow"); s.setSoTimeout((int) ms); }
        @Override public int read() throws IOException { left(); return super.read(); }
        @Override public int read(byte[] b, int off, int len) throws IOException { left(); return super.read(b, off, len); }
    }
    private void serve(Socket s, boolean mine) {
        try (Socket x = s) {
            x.setTcpNoDelay(true);
            Map<String, Object> q; OutputStream out = x.getOutputStream();
            try { q = read(new BufferedInputStream(new Timed(x))); }
            catch (Refused e) { send(out, e.status, new LinkedHashMap<>(), e.getMessage()); return; }
            if (q == null) return;
            Map<String, Object> r;
            try { r = mine ? tunnel(q) : answer(q); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); return; }
            catch (RuntimeException e) { r = new LinkedHashMap<>(); r.put("status", 500.0); r.put("body", "The gate failed."); }
            send(out, (int) number(r.get("status")), map(r.get("headers")), String.valueOf(r.getOrDefault("body", "")));
        } catch (IOException e) { /* the other side went away */ }
    }
    private static final class Refused extends Exception { private static final long serialVersionUID = 1L; final int status; Refused(int status, String why) { super(why); this.status = status; } }

    private static Map<String, Object> read(InputStream in) throws IOException, Refused {
        ByteArrayOutputStream head = new ByteArrayOutputStream(); int b, end = 0;   /* end: how much of CR LF CR LF stands at the end now */
        while (end < 4) {
            b = in.read(); if (b < 0) { if (head.size() == 0) return null; throw new Refused(400, "The request is cut."); }
            head.write(b); if (head.size() > HEAD_MAX) throw new Refused(431, "The headers are too long.");
            end = b == (end % 2 == 0 ? 13 : 10) ? end + 1 : b == 13 ? 1 : 0;
        }
        String[] lines = head.toString("ISO-8859-1").split("\r\n"); String[] first = lines[0].split(" ");
        if (first.length != 3 || !first[2].startsWith("HTTP/1.")) throw new Refused(400, "This is not HTTP/1.1.");
        Map<String, Object> h = new LinkedHashMap<>();
        for (int i = 1; i < lines.length; i++) {
            int c = lines[i].indexOf(':'); if (c <= 0 || lines[i].charAt(0) <= ' ' || lines[i].charAt(c - 1) <= ' ') throw new Refused(400, "A header is not readable.");
            String k = lines[i].substring(0, c).toLowerCase(java.util.Locale.ROOT);
            /* one length, one host, one credential: two of them could be read in two ways */
            if (h.put(k, lines[i].substring(c + 1).trim()) != null && (k.equals("content-length") || k.equals("host") || k.equals("authorization") || k.equals("transfer-encoding"))) throw new Refused(400, "A header stands twice.");
        }
        String te = String.valueOf(h.getOrDefault("transfer-encoding", "")), cl = String.valueOf(h.getOrDefault("content-length", "")); byte[] body = new byte[0];
        if (!te.isEmpty()) { if (!te.equalsIgnoreCase("chunked") || !cl.isEmpty()) throw new Refused(400, "The length is not clear."); body = chunks(in); }
        else if (!cl.isEmpty()) {
            if (!cl.matches("\\d{1,9}")) throw new Refused(400, "The length is not a number.");
            int n = Integer.parseInt(cl); if (n > BODY_MAX) throw new Refused(413, "Too long.");
            body = in.readNBytes(n); if (body.length < n) throw new Refused(400, "The request is cut.");
        }
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("method", first[0]); q.put("target", first[1]); q.put("headers", h); q.put("body", new String(body, StandardCharsets.UTF_8));
        return q;
    }
    private static byte[] chunks(InputStream in) throws IOException, Refused {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        for (;;) {
            String n = line(in); int c = n.indexOf(';'); if (c >= 0) n = n.substring(0, c); n = n.trim();
            if (!n.matches("[0-9A-Fa-f]{1,7}")) throw new Refused(400, "A part's length is not readable.");
            int size = Integer.parseInt(n, 16); if (all.size() + size > BODY_MAX) throw new Refused(413, "Too long.");
            if (size == 0) { int extra = 0; while (!line(in).isEmpty()) if (++extra > 20) throw new Refused(400, "Too many lines at the end."); return all.toByteArray(); }
            byte[] part = in.readNBytes(size); if (part.length < size || !line(in).isEmpty()) throw new Refused(400, "The request is cut.");
            all.write(part);
        }
    }
    private static String line(InputStream in) throws IOException, Refused {
        StringBuilder s = new StringBuilder(); int b;
        while ((b = in.read()) != '\n') { if (b < 0 || s.length() > 1000) throw new Refused(400, "The request is cut."); if (b != '\r') s.append((char) b); }
        return s.toString();
    }
    private static void send(OutputStream out, int status, Map<String, Object> headers, String body) throws IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8); StringBuilder h = new StringBuilder("HTTP/1.1 ").append(status).append(" .\r\n");
        for (Map.Entry<String, Object> e : headers.entrySet()) h.append(e.getKey()).append(": ").append(String.valueOf(e.getValue()).replaceAll("[\\r\\n]", " ")).append("\r\n");
        h.append("Content-Length: ").append(b.length).append("\r\nConnection: close\r\n\r\n");
        out.write(h.toString().getBytes(StandardCharsets.ISO_8859_1)); out.write(b); out.flush();
    }

    /* ---------- the tunnel's script: its address, that it lives, that it ends ---------- */
    private Map<String, Object> tunnel(Map<String, Object> q) {
        Map<String, Object> r = new LinkedHashMap<>(), h = map(q.get("headers")); String given = String.valueOf(h.getOrDefault("x-gate-key", ""));
        /* what comes through the tunnel carries Cloudflare's own headers: it never speaks for the script, whatever key it brings */
        boolean outside = !String.valueOf(q.get("target")).startsWith("/.core/") || h.containsKey("cf-ray") || h.containsKey("cf-connecting-ip") || h.containsKey("x-forwarded-for");
        if (outside || !MessageDigest.isEqual(given.getBytes(StandardCharsets.UTF_8), key.getBytes(StandardCharsets.UTF_8))) { r.put("status", 404.0); r.put("body", "Nothing here."); return r; }
        heard = now.getAsLong(); String what = String.valueOf(q.get("target")).substring(7), body = String.valueOf(q.get("body")).trim();
        r.put("status", 200.0); r.put("body", "ok");
        if (what.equals("address")) {
            if (!body.matches("https://[a-z0-9.-]{4,200}")) { r.put("status", 400.0); r.put("body", "not an address"); return r; }
            synchronized (this) { if (!body.equals(base)) { base = body; Map<String, Object> s = new LinkedHashMap<>(); s.put("base", body); state = Json.json(s); } }
            hands.changed();
        } else if (what.equals("naming")) { naming = body.matches("\\d{1,6}") ? Integer.parseInt(body) : -1; hands.changed(); }
        else if (what.equals("note")) hands.note(body.length() > 400 ? body.substring(0, 400) : body);
        else if (what.equals("end")) shut(body.isEmpty() ? "The tunnel ended." : body.substring(0, Math.min(200, body.length())));
        return r;
    }

    /* ---------- one request of an agent ---------- */
    private Map<String, Object> answer(Map<String, Object> req) throws InterruptedException {
        if (base.isEmpty()) { Map<String, Object> r = new LinkedHashMap<>(); r.put("status", 503.0); r.put("body", "Not ready."); return r; }
        byte[] seed = new byte[32]; random.nextBytes(seed);
        Map<String, Object> q = new LinkedHashMap<>(); q.put("random", hex(seed)); q.put("req", req);
        Map<String, Object> r = rust("http", q); String todo = String.valueOf(r.get("do"));
        if (r.get("ask") instanceof Map) { hands.ask(map(r.get("ask"))); hands.changed(); }
        if (todo.equals("respond")) return r;
        Map<String, Object> a = new LinkedHashMap<>(); a.put("op", "reply"); a.put("token", r.get("token"));
        if (todo.equals("list")) {
            try { List<Object> l = new ArrayList<>(tools()); l.add(waitFor()); a.put("tools", l); }
            catch (Exception e) { a.put("error", "Meridian could not read its tools: " + plain(e)); }
        } else {
            Map<String, Object> done = call(String.valueOf(r.get("tool")), map(r.get("args")), String.valueOf(r.get("client")), String.valueOf(r.get("grant")));
            List<Object> content = new ArrayList<>(); Map<String, Object> t = new LinkedHashMap<>(); t.put("type", "text"); t.put("text", String.valueOf(done.getOrDefault("text", ""))); content.add(t);
            String png = String.valueOf(done.getOrDefault("png", ""));
            if (!png.isEmpty() && png.length() >= 140_000) t.put("text", t.get("text") + "\n(The picture itself is too big to send here.)");
            if (!png.isEmpty() && png.length() < 140_000) { Map<String, Object> i = new LinkedHashMap<>(); i.put("type", "image"); i.put("data", png); i.put("mimeType", String.valueOf(done.getOrDefault("mime", "image/png"))); content.add(i); }
            a.put("content", content); a.put("failed", !Boolean.TRUE.equals(done.get("ok")));
            hands.changed();
        }
        return map(Json.parse(RustCore.call("gate", Json.json(a))));
    }
    /** the list is read anew each minute; a tool the phone does not offer is not run */
    private List<Object> tools() throws Exception {
        /* a lock of its own: Parallel may need many seconds to start, and the tunnel's word that it lives must not wait for that */
        synchronized (reading) {
            long t = now.getAsLong(); if (knownAt == Long.MIN_VALUE || t - knownAt > 60_000 || known.isEmpty()) { known = hands.tools(); knownAt = t; }
            return known;
        }
    }
    private static Map<String, Object> waitFor() {
        Map<String, Object> id = new LinkedHashMap<>(); id.put("type", "string"); id.put("description", "the ticket a tool gave when it was not finished");
        Map<String, Object> p = new LinkedHashMap<>(); p.put("ticket", id); List<Object> need = new ArrayList<>(); need.add("ticket");
        Map<String, Object> s = new LinkedHashMap<>(); s.put("type", "object"); s.put("properties", p); s.put("required", need); s.put("additionalProperties", false);
        Map<String, Object> n = new LinkedHashMap<>(); n.put("readOnlyHint", true); n.put("openWorldHint", false);
        Map<String, Object> t = new LinkedHashMap<>(); t.put("name", "wait_for"); t.put("description", "Get the result of a tool that was not finished when it answered."); t.put("inputSchema", s); t.put("annotations", n);
        return t;
    }

    private Map<String, Object> call(String tool, Map<String, Object> args, String client, String visit) throws InterruptedException {
        if (tool.equals("wait_for")) {
            Work w = tickets.get(String.valueOf(args.get("ticket")));
            return w == null || !w.visit.equals(visit) ? said(false, "There is no such ticket (a result is kept for 30 minutes).") : result(String.valueOf(args.get("ticket")), w);
        }
        boolean reads = false, there = false;
        try { for (Object o : tools()) if (tool.equals(map(o).get("name"))) { there = true; reads = Boolean.TRUE.equals(map(map(o).get("annotations")).get("readOnlyHint")); } }
        catch (Exception e) { return said(false, "Meridian could not read its tools: " + plain(e)); }
        if (!there) return said(false, "This phone does not offer " + tool.substring(0, Math.min(60, tool.length())) + ". List the tools again.");
        tickets.values().removeIf(w -> w.f.isDone() && now.getAsLong() - w.at > KEEP_MS);
        if (tickets.values().stream().filter(w -> !w.f.isDone()).count() >= WORKS) return said(false, "This phone already works on " + WORKS + " things. Wait for one of them.");
        String never = hands.refuses(tool, args); if (!never.isEmpty()) return said(false, never);
        if (!reads) { String no = hands.unfit(args); if (!no.isEmpty()) return said(false, no); }
        final boolean only = reads; byte[] n = new byte[9]; random.nextBytes(n); String ticket = hex(n);
        Work w;
        try {
            w = new Work(visit, works.submit(() -> {
                stays(visit);
                if (hands.asks(client, tool, args, visit, only) != null) synchronized (asking) {
                    PhoneTools.Ask q = hands.asks(client, tool, args, visit, only);   /* the one before it may have opened this too */
                    if (q != null) {
                        stays(visit); Boolean yes = hands.allow(client, q, 10 * 60_000);
                        if (yes == null) return said(false, "The owner did not answer on the phone, so nothing was done. Ask him, then try again.");
                        if (!yes) return said(false, "The owner said no. Nothing was done. Do not try the same again without asking him.");
                        stays(visit); hands.granted(visit, q);
                    }
                }
                stays(visit);
                try { return hands.use(tool, args, client, visit); }
                catch (InterruptedException e) { throw e; }
                catch (Exception e) { return said(false, tool + " failed: " + plain(e)); }
            }), now.getAsLong());
        } catch (RejectedExecutionException e) { return said(false, "The owner switched the access off."); }
        tickets.put(ticket, w); if (sentOut.contains(visit)) w.f.cancel(true);
        return result(ticket, w);
    }
    private void stays(String visit) throws InterruptedException { if (sentOut.contains(visit)) throw new InterruptedException("the owner sent it out"); }
    private Map<String, Object> result(String ticket, Work w) throws InterruptedException {
        try { Map<String, Object> r = w.f.get(WAIT_MS, TimeUnit.MILLISECONDS); tickets.remove(ticket); return r; }
        catch (TimeoutException e) { return said(true, "Not finished yet (it may be waiting for the owner's Allow on the phone). Call wait_for with ticket " + ticket + "."); }
        catch (java.util.concurrent.ExecutionException | java.util.concurrent.CancellationException e) { tickets.remove(ticket); return said(false, "It was stopped."); }
    }

    public static Map<String, Object> said(boolean ok, String text) { Map<String, Object> r = new LinkedHashMap<>(); r.put("ok", ok); r.put("text", text); return r; }
    private static String plain(Exception e) { String m = e.getMessage(); return m == null || m.isEmpty() ? "no reason given" : m.substring(0, Math.min(300, m.length())); }
    private static double number(Object o) { return o instanceof Number ? ((Number) o).doubleValue() : 500; }
    private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(Character.forDigit(x >> 4 & 15, 16)).append(Character.forDigit(x & 15, 16)); return s.toString(); }
    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o) { return o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<>(); }
}
