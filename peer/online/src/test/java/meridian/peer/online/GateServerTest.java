package meridian.peer.online;

import static org.junit.Assert.*;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import meridian.kernel.json.Json;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** The gate with a real socket and the real Rust core; the phone behind it (Hands) is played. */
public class GateServerTest {
    static final String HOST = "calm-river.trycloudflare.com", BASE = "https://" + HOST, BACK = "https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback";
    static final String VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    final AtomicLong skip = new AtomicLong(); final List<Map<String, Object>> questions = new ArrayList<>(); final List<String> used = new ArrayList<>(), allowed = new ArrayList<>();
    volatile java.util.concurrent.CountDownLatch starting = null; volatile String off = null; Boolean yes = true; CountDownLatch slow = null; GateServer g;

    volatile CountDownLatch asking;
    static Map<String, Object> tool(String name, boolean reads) { return GateServer.map(Json.parse("{\"name\":\"" + name + "\",\"description\":\"d\",\"inputSchema\":{\"type\":\"object\"},\"annotations\":{\"readOnlyHint\":" + reads + "}}")); }
    @Before public void open() throws Exception {
        g = new GateServer(new GateServer.Hands() {
            @Override public List<Object> tools() throws Exception { if (starting != null) starting.await(); return new ArrayList<>(Arrays.asList(tool("look_up", true), tool("run_code", false))); }
            @Override public Map<String, Object> use(String t, Map<String, Object> a, String client, String visit) throws Exception { if (slow != null) slow.await(); used.add(t + a); return GateServer.said(true, "did " + t + " č"); }
            @Override public Boolean allow(String client, String t, String what, long ms) throws InterruptedException { synchronized (allowed) { allowed.add(client + "|" + t + "|" + what); } if (asking != null) asking.await(); return yes; }
            @Override public String unfit(Map<String, Object> a) { return "KEY".equals(a.get("code")) ? "it holds a key" : ""; }
            @Override public void ask(Map<String, Object> q) { questions.add(q); }
            @Override public String mustShut() { return off; }
            @Override public void changed() { }
        }, () -> System.currentTimeMillis() + skip.get(), 3_600_000);
    }
    @After public void shut() { g.close(); }

    String raw(String text) throws Exception { return raw(g.port(), text); }
    static String raw(int port, String text) throws Exception {
        try (Socket s = new Socket("127.0.0.1", port)) {
            s.setSoTimeout(20_000); OutputStream o = s.getOutputStream(); o.write(text.getBytes(StandardCharsets.UTF_8)); o.flush(); s.shutdownOutput();
            InputStream in = s.getInputStream(); return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
    String http(String method, String target, String body, String... headers) throws Exception {
        StringBuilder h = new StringBuilder(method + " " + target + " HTTP/1.1\r\nHost: " + HOST + "\r\nCf-Ray: 1\r\n"); for (String x : headers) h.append(x).append("\r\n");
        return raw(h + "Content-Length: " + body.getBytes(StandardCharsets.UTF_8).length + "\r\n\r\n" + body);
    }
    String script(String what, String body, String key) throws Exception { return raw(g.scriptPort(), "POST /.core/" + what + " HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Gate-Key: " + key + "\r\nContent-Length: " + body.length() + "\r\n\r\n" + body); }
    static Map<String, Object> json(String r) { return GateServer.map(Json.parse(r.substring(r.indexOf("\r\n\r\n") + 4))); }
    static String location(String r) { int i = r.indexOf("Location: "); assertTrue(r, i > 0); return r.substring(i + 10, r.indexOf("\r\n", i)); }

    String comeIn() throws Exception {
        assertTrue(script("address", BASE, g.key()).startsWith("HTTP/1.1 200"));
        String client = String.valueOf(json(http("POST", "/register", "{\"client_name\":\"Claude\",\"redirect_uris\":[\"https://claude.ai/api/mcp/auth_callback\"]}")).get("client_id"));
        http("GET", "/authorize?response_type=code&client_id=" + client + "&redirect_uri=" + BACK + "&code_challenge=" + CHALLENGE + "&code_challenge_method=S256&state=x", "");
        Map<String, Object> q = questions.get(questions.size() - 1);
        assertTrue(g.consent(String.valueOf(q.get("id")), true));
        String to = location(http("GET", "/authorize/wait?id=" + q.get("id"), "")), code = to.substring(to.indexOf("code=") + 5, to.indexOf("&state"));
        return String.valueOf(json(http("POST", "/token", "grant_type=authorization_code&code=" + code + "&client_id=" + client + "&code_verifier=" + VERIFIER + "&redirect_uri=" + BACK)).get("access_token"));
    }
    Map<String, Object> use(String token, String tool, String args) throws Exception {
        Map<String, Object> r = json(http("POST", "/mcp", "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"" + tool + "\",\"arguments\":" + args + "}}", "Authorization: Bearer " + token, "Content-Type: application/json"));
        return GateServer.map(r.get("result"));
    }
    static String text(Map<String, Object> r) { return String.valueOf(GateServer.map(((List<?>) r.get("content")).get(0)).get("text")); }

    @Test public void anAgentComesInListsAndUsesTools() throws Exception {
        assertTrue("no address yet: nobody is served", http("GET", "/", "").startsWith("HTTP/1.1 503"));
        String t = comeIn();
        assertEquals("claude.ai", questions.get(0).get("host"));
        Map<String, Object> l = json(http("POST", "/mcp", "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}", "Authorization: Bearer " + t));
        List<?> tools = (List<?>) GateServer.map(l.get("result")).get("tools");
        assertEquals("look_up, run_code and wait_for", 3, tools.size());
        assertEquals("did look_up č", text(use(t, "look_up", "{\"question\":\"x\"}")));
        assertTrue("reading asks nobody", allowed.isEmpty());
        Map<String, Object> a = GateServer.map(((List<?>) g.status().get("agents")).get(0));
        assertEquals("Claude", a.get("name")); assertEquals(1.0, a.get("calls"));
        assertTrue(g.revoke(String.valueOf(a.get("grant"))));
        assertTrue(http("POST", "/mcp", "{}", "Authorization: Bearer " + t).startsWith("HTTP/1.1 401"));
    }

    @Test public void whatRunsOrChangesWaitsForTheOwnerWhoSeesAllOfIt() throws Exception {
        String t = comeIn();
        assertEquals("did run_code č", text(use(t, "run_code", "{\"code\":\"rm x\\u202e\\u200b\"}")));
        assertEquals("a sign that hides or turns text is shown as its number", "Claude|run_code|code: rm x[U+202E][U+200B]", allowed.get(0));
        yes = false; Map<String, Object> r = use(t, "run_code", "{\"code\":\"y\"}");
        assertTrue(text(r).startsWith("The owner said no") && Boolean.TRUE.equals(r.get("isError")));
        yes = null; assertTrue(text(use(t, "run_code", "{\"code\":\"z\"}")).startsWith("The owner did not answer"));
        assertEquals(1, used.size());
        assertTrue("a tool that is not offered is not run", text(use(t, "rm_rf", "{}")).startsWith("This phone does not offer") && used.size() == 1);
    }

    @Test public void theTunnelsScriptIsKnownByItsKeyAndNeverFromOutside() throws Exception {
        assertTrue(script("address", BASE, "wrong").startsWith("HTTP/1.1 404"));
        assertTrue("through the tunnel, even with the key", raw(g.scriptPort(), "POST /.core/end HTTP/1.1\r\nHost: " + HOST + "\r\nCf-Ray: 1\r\nX-Gate-Key: " + g.key() + "\r\nContent-Length: 0\r\n\r\n").startsWith("HTTP/1.1 404"));
        assertTrue("where agents come in nobody speaks for the script", raw("POST /.core/address HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Gate-Key: " + g.key() + "\r\nContent-Length: 21\r\n\r\nhttps://a.example.com").startsWith("HTTP/1.1 503"));
        assertTrue(g.isOpen() && g.address().isEmpty());
        assertTrue(script("address", "https://a.b/../x", g.key()).startsWith("HTTP/1.1 400"));
        String t = comeIn(); assertEquals(BASE + "/mcp", g.address());
        script("address", BASE, g.key());
        assertEquals("the same address again changes nothing", "did look_up č", text(use(t, "look_up", "{}")));
        script("address", "https://other-one.trycloudflare.com", g.key());
        assertTrue("a new address: every access ends", ((List<?>) g.status().get("agents")).isEmpty());
        script("end", "", g.key()); assertFalse(g.isOpen()); assertEquals("The tunnel ended.", g.why());
    }

    @Test public void itShutsWhenTheTunnelIsSilentOrTheTimeIsOver() throws Exception {
        comeIn(); skip.addAndGet(GateServer.SILENT_MS + 1000); for (int i = 0; i < 50 && g.isOpen(); i++) Thread.sleep(100);
        assertFalse(g.isOpen()); assertEquals("The tunnel ended.", g.why());
        skip.set(0); open(); script("address", BASE, g.key()); skip.set(3_600_001); for (int i = 0; i < 50 && g.isOpen(); i++) { if (g.isOpen()) Thread.sleep(100); }
        assertEquals("Its time was over.", g.why());
    }

    @Test public void selfTestsQuestionHoldsEveryRule() throws Exception { assertEquals("RULES=6\nWHY=\n", GateCheck.run()); }

    @Test public void theToolsAreReadBeforeAnybodyAsks() throws Exception {
        assertEquals(0, g.toolCount()); g.warm(); for (int i = 0; i < 50 && g.toolCount() == 0; i++) Thread.sleep(20);
        assertTrue(g.toolCount() > 0); assertEquals("", g.toolsWhy());
    }

    /** Parallel starts for many seconds: the tunnel still says its address and that it lives, and the page still gets its state */
    @Test(timeout = 8000) public void aSlowListOfToolsHoldsNothingElseUp() throws Exception {
        starting = new java.util.concurrent.CountDownLatch(1); g.warm(); Thread.sleep(100); long t = System.nanoTime();
        assertTrue(script("address", BASE, g.key()).startsWith("HTTP/1.1 200")); assertTrue(script("alive", "", g.key()).startsWith("HTTP/1.1 200")); assertNotNull(g.status());
        assertTrue((System.nanoTime() - t) / 1_000_000 < 2000); assertEquals(0, g.toolCount()); starting.countDown();
    }

    @Test public void itShutsWhenTheOwnerSwitchesTheInternetOff() throws Exception {
        String t = comeIn(); off = "The internet is off."; for (int i = 0; i < 80 && g.isOpen(); i++) Thread.sleep(100);
        assertFalse(g.isOpen()); assertEquals("The internet is off.", g.why());
        try { http("POST", "/mcp", "{}", "Authorization: Bearer " + t); fail("still served"); } catch (java.io.IOException gone) { assertNotNull(gone); }
    }

    /** the tunnel's script in a real shell, with a cloudflared that only prints what the real one prints */
    @Test public void theScriptBringsTheAddressAndEndsWithTheGate() throws Exception {
        java.nio.file.Path d = java.nio.file.Files.createTempDirectory("tunnel"), bin = java.nio.file.Files.createDirectory(d.resolve("bin")), cf = bin.resolve("cloudflared");
        java.nio.file.Files.write(cf, ("#!/bin/sh\necho \"$*\" > " + d + "/args\necho \"$HOME\" >> " + d + "/args\necho 'INF Requesting new quick Tunnel on trycloudflare.com...' >&2\necho 'see https://api.trycloudflare.com/tunnel' >&2\nsleep 1\necho '|  https://calm-river.trycloudflare.com  |' >&2\nexec sleep 60\n").getBytes(StandardCharsets.UTF_8));
        assertTrue(cf.toFile().setExecutable(true));
        ProcessBuilder b = new ProcessBuilder("sh", "-c", TunnelScript.text(g.port(), g.scriptPort(), g.key())); b.environment().put("MERIDIAN_TUNNEL_TRY", "0"); b.environment().put("PATH", bin + ":" + System.getenv("PATH")); b.environment().put("HOME", d.toString()); b.redirectErrorStream(true);
        Process p = b.start();
        for (int i = 0; i < 100 && g.address().isEmpty(); i++) Thread.sleep(100);
        assertEquals(BASE + "/mcp", g.address());
        List<String> args = java.nio.file.Files.readAllLines(d.resolve("args"));
        assertTrue(args.get(0), args.get(0).contains("--url http://127.0.0.1:" + g.port())); assertNotEquals("a settings file of the owner's own tunnel is not in its way", d.toString(), args.get(1));
        g.close(); assertTrue("the gate is shut: the tunnel ends by itself", p.waitFor(20, TimeUnit.SECONDS));
        /* and the other way round */
        open(); ProcessBuilder c = new ProcessBuilder("sh", "-c", TunnelScript.text(g.port(), g.scriptPort(), g.key())); c.environment().putAll(b.environment()); c.redirectErrorStream(true); Process q = c.start();
        for (int i = 0; i < 100 && g.address().isEmpty(); i++) Thread.sleep(100);
        q.destroy(); for (int i = 0; i < 100 && g.isOpen(); i++) Thread.sleep(100);
        assertFalse("the tunnel is stopped: the gate shuts", g.isOpen()); q.waitFor(5, TimeUnit.SECONDS);
    }

    /** Cloudflare writes a new name down late: the script waits for it with the one tunnel, says so, and gives the address only then */
    @Test public void theAddressIsGivenWhenItsNameIsKnownAndNoSecondTunnelIsOpened() throws Exception {
        java.nio.file.Path d = java.nio.file.Files.createTempDirectory("tunnel"), cf = d.resolve("cloudflared"), curl = d.resolve("curl"); String real = new java.io.File("/usr/bin/curl").canExecute() ? "/usr/bin/curl" : "/data/data/com.termux/files/usr/bin/curl";
        org.junit.Assume.assumeTrue(new java.io.File(real).canExecute());
        java.nio.file.Files.write(cf, ("#!/bin/sh\necho x >> " + d + "/opened\necho https://calm-river.trycloudflare.com >&2\nexec sleep 60\n").getBytes(StandardCharsets.UTF_8));
        java.nio.file.Files.write(curl, ("#!/bin/sh\ncase \"$*\" in\n*X-Gate-Key*) exec " + real + " \"$@\";;\n*dns.google*) echo x >> " + d + "/looks; if [ $(wc -l < " + d + "/looks) -gt 3 ]; then echo '{\"Status\":0,\"Answer\":[{\"data\":\"104.16.1.1\"}]}'; else echo '{\"Status\":3,\"Authority\":[{\"name\":\"trycloudflare.com.\",\"type\":6,\"data\":\"kevin.ns.cloudflare.com. dns.cloudflare.com.\"}]}'; fi;;\n*trycloudflare*) printf 404;;\n*) exec " + real + " \"$@\";;\nesac\n").getBytes(StandardCharsets.UTF_8));
        assertTrue(cf.toFile().setExecutable(true) && curl.toFile().setExecutable(true));
        ProcessBuilder b = new ProcessBuilder("sh", "-c", TunnelScript.text(g.port(), g.scriptPort(), g.key())); b.environment().put("MERIDIAN_NAME_EVERY", "1"); b.environment().put("PATH", d + ":" + System.getenv("PATH")); b.environment().put("HOME", d.toString()); b.redirectErrorStream(true);
        Process p = b.start(); int waited = -1;
        for (int i = 0; i < 200 && g.address().isEmpty(); i++) { waited = Math.max(waited, g.naming()); Thread.sleep(50); }
        assertEquals(BASE + "/mcp", g.address()); assertTrue("the page hears how long it waits: " + waited, waited >= 1); assertEquals(-1, g.naming());
        assertEquals("one tunnel, not a second", 1, java.nio.file.Files.readAllLines(d.resolve("opened")).size()); p.destroy();
    }

    /** cloudflared prints this one without its ERR mark, so the owner heard only that the tunnel ended (seen on Termux: cloudflared issue 793) */
    @Test public void theOwnerHearsWhyTheTunnelCouldNotOpen() throws Exception {
        java.nio.file.Path bin = java.nio.file.Files.createTempDirectory("tunnel"), cf = bin.resolve("cloudflared");
        java.nio.file.Files.write(cf, "#!/bin/sh\necho '2026-12-24T00:10:00Z INF Requesting new quick Tunnel on trycloudflare.com...' >&2\necho 'failed to request quick Tunnel: lookup api.trycloudflare.com on [::1]:53: read: connection refused' >&2\nexit 1\n".getBytes(StandardCharsets.UTF_8));
        assertTrue(cf.toFile().setExecutable(true));
        ProcessBuilder b = new ProcessBuilder("sh", "-c", TunnelScript.text(g.port(), g.scriptPort(), g.key())); b.environment().put("MERIDIAN_TUNNEL_TRY", "0"); b.environment().put("PATH", bin + ":" + System.getenv("PATH")); b.redirectErrorStream(true);
        assertTrue(b.start().waitFor(20, TimeUnit.SECONDS)); for (int i = 0; i < 50 && g.isOpen(); i++) Thread.sleep(100);
        assertEquals("The tunnel ended: failed to request quick Tunnel: lookup api.trycloudflare.com on [::1]:53: read: connection refused", g.why());
    }

    /** what pkg did on the S26: a mirror by chance, half copied. The package then comes from Termux's default server */
    @Test public void aBrokenMirrorDoesNotKeepTheTunnelAway() throws Exception {
        java.nio.file.Path d = java.nio.file.Files.createTempDirectory("tunnel"), bin = java.nio.file.Files.createDirectory(d.resolve("bin")), m = java.nio.file.Files.createDirectories(d.resolve("etc/termux/mirrors"));
        java.nio.file.Files.write(m.resolve("default"), "WEIGHT=1\nMAIN=\"https://main.example/termux-main\"\n".getBytes(StandardCharsets.UTF_8));
        String cf = "#!/bin/sh\\necho https://calm-river.trycloudflare.com >&2\\nexec sleep 60\\n";
        String[][] tools = { { "pkg", "echo 'E: Failed to fetch Packages.bz2  File has unexpected size'; exit 100" },
            { "apt-get", "echo \"$*\" >> " + d + "/apt; for a in \"$@\"; do case \"$a\" in Dir::Etc::sourcelist=*) cat \"${a#*=}\" >> " + d + "/apt ;; install) printf '" + cf + "' > " + bin + "/cloudflared; chmod +x " + bin + "/cloudflared ;; esac; done" } };
        for (String[] t : tools) { java.nio.file.Files.write(bin.resolve(t[0]), ("#!/bin/sh\n" + t[1] + "\n").getBytes(StandardCharsets.UTF_8)); assertTrue(bin.resolve(t[0]).toFile().setExecutable(true)); }
        /* a phone that has cloudflared would open a real tunnel here: only the tools the script needs are on its path */
        for (String t : "sh curl mktemp rm sleep grep sed cut head tail cat chmod".split(" ")) for (String dir : System.getenv("PATH").split(":")) {
            java.nio.file.Path real = java.nio.file.Paths.get(dir, t);
            if (java.nio.file.Files.isExecutable(real)) { java.nio.file.Files.createSymbolicLink(bin.resolve(t), real); break; }
        }
        ProcessBuilder b = new ProcessBuilder("sh", "-c", TunnelScript.text(g.port(), g.scriptPort(), g.key())); b.environment().put("MERIDIAN_TUNNEL_TRY", "0"); b.environment().put("PATH", bin.toString()); b.environment().put("PREFIX", d.toString()); b.redirectErrorStream(true);
        Process p = b.start(); for (int i = 0; i < 100 && g.address().isEmpty() && g.isOpen(); i++) Thread.sleep(100);
        assertEquals(g.why(), BASE + "/mcp", g.address());
        String apt = new String(java.nio.file.Files.readAllBytes(d.resolve("apt")), StandardCharsets.UTF_8);
        assertTrue(apt, apt.contains("deb https://main.example/termux-main stable main") && apt.contains("List-Cleanup=0"));
        g.close(); assertTrue(p.waitFor(20, TimeUnit.SECONDS));
    }

    @Test public void requestsThatCanBeReadInTwoWaysAreRefused() throws Exception {
        script("address", BASE, g.key()); String h = "GET / HTTP/1.1\r\nHost: " + HOST + "\r\n";
        assertTrue(raw(h + "\r\n").startsWith("HTTP/1.1 200"));
        for (String bad : new String[] { h + "Content-Length: 1\r\nContent-Length: 2\r\n\r\nab", h + "Host: x\r\n\r\n", h + "Content-Length: 1\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n", h + "Transfer-Encoding: gzip\r\n\r\n", h + " folded: x\r\n\r\n", h + "Content-Length : 1\r\n\r\na", h + "Content-Length: -1\r\n\r\n", "GET /\r\n\r\n", h + "Content-Length: 5\r\n\r\nab" })
            assertTrue(bad, raw(bad).startsWith("HTTP/1.1 400"));
        assertTrue(raw(h + "Content-Length: 99999999\r\n\r\n").startsWith("HTTP/1.1 413"));
        assertTrue(raw("GET /" + "a".repeat(40_000)).startsWith("HTTP/1.1 431"));
        assertTrue("in parts, as a proxy may send it", raw("POST /register HTTP/1.1\r\nHost: " + HOST + "\r\nTransfer-Encoding: chunked\r\n\r\n5\r\n{\"a\":\r\n2;x=y\r\n1}\r\n0\r\n\r\n").contains("invalid_redirect_uri"));
    }

    @Test public void aLongWorkGivesATicketOnlyToTheOneWhoAsked() throws Exception {
        String t = comeIn(); slow = new CountDownLatch(1);
        Map<String, Object> made = new LinkedHashMap<>(); Thread x = new Thread(() -> { try { made.putAll(use(t, "look_up", "{}")); } catch (Exception e) { made.put("content", e); } }); x.start();
        Thread.sleep(300); slow.countDown(); x.join(TimeUnit.SECONDS.toMillis(10));
        assertEquals("did look_up č", text(made));
        assertTrue(text(use(t, "wait_for", "{\"ticket\":\"000000000000000000\"}")).startsWith("There is no such ticket"));
    }

    /** a stranger who only has the address: every place taken by requests that drip. The tunnel's script still gets through, and the places come free */
    @Test(timeout = 25_000) public void slowStrangersDoNotShutTheGate() throws Exception {
        String t = comeIn(); GateServer.readMs = 1500; List<Socket> held = new ArrayList<>();
        try {
            for (int i = 0; i < GateServer.AT_ONCE; i++) { Socket s = new Socket("127.0.0.1", g.port()); s.getOutputStream().write('G'); held.add(s); }
            Thread.sleep(200); assertTrue("all places are taken", http("GET", "/", "").startsWith("HTTP/1.1 503"));
            assertTrue(script("alive", "", g.key()).startsWith("HTTP/1.1 200"));
            for (int i = 0; i < 12; i++) { for (Socket s : held) try { s.getOutputStream().write('E'); } catch (java.io.IOException dropped) { assertTrue(i > 4); } Thread.sleep(200); }
            assertEquals("did look_up č", text(use(t, "look_up", "{}")));
        } finally { GateServer.readMs = 20_000; for (Socket s : held) s.close(); }
    }

    /** the owner sends an agent out while its question is open and another waits: neither is asked or done any more */
    @Test(timeout = 25_000) public void whoIsSentOutDoesNothingMore() throws Exception {
        String t = comeIn(); asking = new CountDownLatch(1); List<String> said = Collections.synchronizedList(new ArrayList<>()); List<Thread> two = new ArrayList<>();
        for (int i = 0; i < 2; i++) { String code = "x" + i; Thread x = new Thread(() -> { try { said.add(text(use(t, "run_code", "{\"code\":\"" + code + "\"}"))); } catch (Exception e) { said.add(String.valueOf(e)); } }); x.start(); two.add(x); }
        for (int i = 0; i < 50 && allowed.isEmpty(); i++) Thread.sleep(50);
        assertTrue(g.revoke(String.valueOf(GateServer.map(((List<?>) g.status().get("agents")).get(0)).get("grant"))));
        for (Thread x : two) x.join(8000);
        int asked = allowed.size(); asking.countDown(); Thread.sleep(500);
        assertTrue("nothing was run: " + used, used.isEmpty()); assertEquals("nobody is asked again", asked, allowed.size()); assertEquals(Arrays.asList("It was stopped.", "It was stopped."), said);
    }

    @Test public void whatWouldBeChangedOnItsWayIsNotAsked() throws Exception {
        String t = comeIn(); assertEquals("it holds a key", text(use(t, "run_code", "{\"code\":\"KEY\"}"))); assertTrue(allowed.isEmpty() && used.isEmpty());
    }

    @Test public void aNameThatTurnsTheLineIsShownAsItsNumber() { assertEquals("a[U+202E]b: v", Asked.words(java.util.Collections.singletonMap("a\u202eb", (Object) "v"))); }

    /** a text that begins with @ is a text: curl would have sent the file of that name */
    @Test public void theScriptSendsItsWordsAndNoFile() throws Exception {
        java.nio.file.Path bin = java.nio.file.Files.createTempDirectory("tunnel"), cf = bin.resolve("cloudflared");
        java.nio.file.Files.write(cf, "#!/bin/sh\necho '@/etc/hostname refused' >&2\nexit 1\n".getBytes(StandardCharsets.UTF_8)); assertTrue(cf.toFile().setExecutable(true));
        String text = TunnelScript.text(g.port(), g.scriptPort(), g.key()); assertFalse(text.contains("--data-binary"));
        ProcessBuilder b = new ProcessBuilder("sh", "-c", text); b.environment().put("MERIDIAN_TUNNEL_TRY", "0"); b.environment().put("PATH", bin + ":" + System.getenv("PATH")); b.redirectErrorStream(true);
        assertTrue(b.start().waitFor(20, TimeUnit.SECONDS)); for (int i = 0; i < 50 && g.isOpen(); i++) Thread.sleep(100);
        assertEquals("The tunnel ended: @/etc/hostname refused", g.why());
    }

    @Test public void aYesThatOpensSomethingIsAskedOnceAlsoForTwoCallsAtOnce() throws Exception {
        g.close(); final PhoneTools own = new PhoneTools(System::currentTimeMillis); final java.util.concurrent.atomic.AtomicInteger asked = new java.util.concurrent.atomic.AtomicInteger();
        g = new GateServer(new GateServer.Hands() {
            @Override public List<Object> tools() { return PhoneTools.list(); }
            @Override public Map<String, Object> use(String t, Map<String, Object> a, String client, String visit) { Map<String, Object> r = GateServer.said(true, "seen"); r.put("png", "AAAA"); r.put("mime", "image/jpeg"); return r; }
            @Override public Boolean allow(String client, String t, String what, long ms) throws InterruptedException { asked.incrementAndGet(); Thread.sleep(200); return true; }
            @Override public String refuses(String t, Map<String, Object> a) { return PhoneTools.refuse(t, a); }
            @Override public PhoneTools.Ask asks(String c, String t, Map<String, Object> a, String v, boolean reads) { return own.asks(c, t, a, v); }
            @Override public void granted(String v, PhoneTools.Ask q) { own.granted(v, q); }
            @Override public void ask(Map<String, Object> q) { questions.add(q); }
            @Override public String mustShut() { return null; }
            @Override public void changed() { }
        }, System::currentTimeMillis, 3_600_000);
        String t = comeIn(); final List<String> said = java.util.Collections.synchronizedList(new ArrayList<>()); Thread[] two = new Thread[2];
        for (int i = 0; i < 2; i++) { two[i] = new Thread(() -> { try { said.add(text(use(t, "phone_look", "{}"))); } catch (Exception e) { said.add(String.valueOf(e)); } }); two[i].start(); }
        for (Thread x : two) x.join();
        assertEquals(Arrays.asList("seen", "seen"), said); assertEquals("one question for both", 1, asked.get());
        Map<String, Object> pic = GateServer.map(((List<?>) use(t, "phone_look", "{}").get("content")).get(1)); assertEquals("image/jpeg", pic.get("mimeType"));
        assertTrue(text(use(t, "app_open", "{\"app\":\"com.whatsapp\"}")).startsWith("Not done")); assertEquals("what is never done is not even asked", 1, asked.get());
        use(t, "run_command", "{\"command\":\"ls\"}"); use(t, "run_command", "{\"command\":\"ls\"}"); assertEquals("a command asks each time", 3, asked.get());
    }
}
