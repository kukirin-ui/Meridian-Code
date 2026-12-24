package meridian.peer.online;

import java.io.IOException;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Self-Test's question to the gate: a gate of its own is opened on this phone only, with no tunnel and no tools, knocked on as from
 * outside, and shut. The owner's real gate, open or not, is not touched. Each line is one rule that keeps a stranger out.
 */
public final class GateCheck {
    private GateCheck() { }

    /** RULES=how many held, WHY=the first that did not ("" when all held) */
    public static String run() throws IOException {
        GateServer.Hands none = new GateServer.Hands() {
            @Override public List<Object> tools() { return new ArrayList<>(); }
            @Override public Map<String, Object> use(String tool, Map<String, Object> args, String client, String visit) { throw new IllegalStateException("a stranger's call came through"); }
            @Override public Boolean allow(String client, String tool, String what, long ms) { return false; }
            @Override public void ask(Map<String, Object> q) { }
            @Override public String mustShut() { return null; }
            @Override public void changed() { }
        };
        String call = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}", out = "Cf-Ray: 1\r\n", key;
        List<String> lost = new ArrayList<>(); int held = 0, port, own;
        try (GateServer g = new GateServer(none, () -> System.nanoTime() / 1_000_000, 60_000)) {
            port = g.port(); own = g.scriptPort(); key = "X-Gate-Key: " + g.key() + "\r\n";
            String[][] rules = {
                { "a program without the key cannot name the address", ask(own, "/.core/address", "https://a.example.com", ""), " 404 " },
                { "the key does not work from outside", ask(own, "/.core/address", "https://a.example.com", out + key), " 404 " },
                { "the tunnel's own script can", ask(own, "/.core/address", "https://a.example.com", key), " 200 " },
                { "nobody without a sign-in gets the tools", ask(port, "/mcp", call, out + "Content-Type: application/json\r\n"), " 401 " },
                { "nobody with a made-up one does", ask(port, "/mcp", call, out + "Content-Type: application/json\r\nAuthorization: Bearer " + g.key() + "\r\n"), " 401 " } };
            for (String[] r : rules) if (r[1].contains(r[2])) held++; else lost.add(r[0]);
        }
        /* the system may still take a connection in the moment the port closes; the gate answers it no more (" ") or says it is busy */
        String late; try { late = ask(port, "/mcp", call, out); } catch (IOException shut) { late = ""; }
        if (late.trim().isEmpty() || late.contains(" 503 ")) held++; else lost.add("nobody is answered when the gate is shut");
        return "RULES=" + held + "\nWHY=" + (lost.isEmpty() ? "" : lost.get(0)) + "\n";
    }

    /** the answer's first line, with a space at its end */
    private static String ask(int port, String path, String body, String headers) throws IOException {
        try (Socket s = new Socket(InetAddress.getByName("127.0.0.1"), port)) {
            s.setSoTimeout(10_000);
            String host = headers.contains("Cf-Ray") ? "a.example.com" : "127.0.0.1";
            s.getOutputStream().write(("POST " + path + " HTTP/1.1\r\nHost: " + host + "\r\n" + headers + "Content-Length: " + body.length() + "\r\n\r\n" + body).getBytes(StandardCharsets.UTF_8));
            return new String(s.getInputStream().readAllBytes(), StandardCharsets.UTF_8).split("\r\n", 2)[0] + " ";
        }
    }
}
