// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.elevation.server;

import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import android.os.Process;
import android.util.Log;

import com.meridian.core.elevation.net.Protocol;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import meridian.kernel.tasks.Tasks;
import java.util.concurrent.TimeUnit;

/**
 * Privileged helper that runs as the shell uid. Started by Meridian Core over ADB
 * via {@code app_process} with this class as the entry point. It listens on an
 * TCP port on 127.0.0.1 (loopback only; SELinux blocks apps from shell-owned
 * unix sockets on newer Android builds), accepts only clients that present the one-shot token that
 * was passed on the command line, and executes a small allowlist of commands.
 *
 * <p>This class must stay free of Android framework calls that are unavailable to
 * a bare {@code app_process} process (no Context, no Binder ServiceManager).
 */
public final class ElevationServer {
    private static final String TAG = "MeridianElevSrv";
    private static final int MAX_OUTPUT = 2 * 1024 * 1024;

    private final String socketName;
    private final String token;
    /** one thread per connected client (kernel/tasks). Core keeps one connection open (Elevation's helper) and opens a
     *  second only while it checks or replaces that one, so 4 at once with 4 waiting is twice what it uses; a client past
     *  that gets "busy" at once. A client that does not send its token within HELLO_MS is closed, so a stray connection
     *  cannot hold a thread. */
    static final int CLIENT_THREADS = 4, CLIENT_LINE = 4, HELLO_MS = 10_000;
    private static final SysFile SYSFILE = new SysFile();
    private final Tasks.Pool pool = Tasks.pool("elevation.clients", CLIENT_THREADS, CLIENT_LINE);
    private volatile boolean running = true;
    private volatile ServerSocket serverSocket;

    public ElevationServer(String socketName, String token) {
        this.socketName = socketName;
        this.token = token;
    }

    public static void main(String[] args) {
        if (args.length < 2) {
            System.err.println("usage: ElevationServer <socketName> <token>");
            System.exit(2);
        }
        Log.i(TAG, "starting as uid=" + Process.myUid() + " pid=" + Process.myPid());
        try {
            new ElevationServer(args[0], args[1]).run();
        } catch (Throwable t) {
            Log.e(TAG, "fatal", t);
            System.exit(1);
        }
        System.exit(0); // clean "shutdown": the starter loop does not restart on 0
    }

    private void run() throws IOException {
        int port = Integer.parseInt(socketName);
        try (ServerSocket server = new ServerSocket(port, 16, InetAddress.getByName("127.0.0.1"))) {
            serverSocket = server;
            Log.i(TAG, "listening on 127.0.0.1:" + port);
            System.out.println("listening on 127.0.0.1 port " + port);
            System.out.flush();
            while (running) {
                Socket client;
                try {
                    client = server.accept();
                } catch (IOException e) {
                    if (!running) break; // closed by "shutdown": exit with code 0
                    throw e;
                }
                String full = pool.run(() -> handleClient(client));
                if (full != null) refuse(client, full);
            }
        } finally {
            pool.stop();
        }
    }

    private void handleClient(Socket client) {
        try (Socket sock = client;
             DataInputStream in = new DataInputStream(sock.getInputStream());
             DataOutputStream out = new DataOutputStream(sock.getOutputStream())) {
            sock.setSoTimeout(HELLO_MS);
            JSONObject hello = Protocol.readFrame(in);
            if (!TokenCheck.matches(token, hello.optString("token", ""))) {
                writeError(out, "unauthorized");
                return;
            }
            sock.setSoTimeout(0);
            writeOk(out, new JSONObject().put("uid", Process.myUid()).put("pid", Process.myPid()));
            while (true) {
                JSONObject req;
                try {
                    req = Protocol.readFrame(in);
                } catch (IOException e) {
                    break;
                }
                String op = req.optString("op", "");
                JSONObject resp;
                try {
                    resp = dispatch(op, req);
                } catch (Exception e) {
                    resp = new JSONObject()
                            .put("ok", false)
                            .put("exit", -1)
                            .put("stdout", "")
                            .put("stderr", String.valueOf(e.getMessage()));
                }
                Protocol.writeFrame(out, resp);
                if (!running) closeServer();
            }
        } catch (Exception e) {
            Log.w(TAG, "client error", e);
        }
    }

    /** a client the full pool cannot take: told why, then closed */
    private static void refuse(Socket client, String why) {
        try (Socket sock = client; DataOutputStream out = new DataOutputStream(sock.getOutputStream())) {
            writeError(out, "busy: " + why);
        } catch (Exception e) {
            Log.w(TAG, "a refused client was not told", e);
        }
    }

    private void closeServer() {
        ServerSocket server = serverSocket;
        if (server == null) return;
        try {
            server.close();
        } catch (Exception ignored) { }
    }

    private JSONObject dispatch(String op, JSONObject req) throws Exception {
        switch (op) {
            case "ping":
                return okResult(0, "pong", "");
            case "run": {
                String cmd = req.getString("cmd");
                return exec(new String[]{"sh", "-c", cmd});
            }
            case "forceStop": {
                String pkg = req.getString("pkg");
                return exec(new String[]{"am", "force-stop", pkg});
            }
            case "dumpsys": {
                String service = req.getString("service");
                JSONArray arr = req.optJSONArray("args");
                List<String> argv = new ArrayList<>();
                argv.add("dumpsys");
                argv.add(service);
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) argv.add(arr.getString(i));
                }
                return exec(argv.toArray(new String[0]));
            }
            case "setGameMode": {
                String pkg = req.getString("pkg");
                String mode = req.getString("mode");
                return exec(new String[]{"cmd", "game", "mode", mode, pkg});
            }
            case "settingsPut": {
                String ns = req.getString("ns");
                String key = req.getString("key");
                String val = req.getString("val");
                if (!("system".equals(ns) || "secure".equals(ns) || "global".equals(ns))) {
                    return okResult(2, "", "bad namespace");
                }
                return exec(new String[]{"settings", "put", ns, key, val});
            }
            case "setPriority":
                return runPriority(req.getString("pkg"), req.getString("level"));
            case "read": {   /* a kernel setting under /sys or /proc/sys, read without a shell (SysFile) */
                SysFile.Result r = SYSFILE.read(req.optString("path", ""));
                return okResult(r.exit, r.text, r.error);
            }
            case "write": {   /* the same, written: the value as it is, never through sh */
                SysFile.Result r = SYSFILE.write(req.optString("path", ""), req.optString("value", ""));
                return okResult(r.exit, r.text, r.error);
            }
            case "grant":
            case "revoke": {   /* one allowed permission to one Meridian app (Grant): pm as argv, never through sh */
                Grant.Plan p = Grant.plan(op, req.optString("pkg", ""), req.optString("permission", ""));
                if (p.refused != null) return okResult(2, "", p.refused);
                return exec(p.argv);
            }
            case "shutdown":
                running = false;
                return okResult(0, "bye", "");
            default:
                return okResult(2, "", "unknown op: " + op);
        }
    }

    private JSONObject runPriority(String pkg, String level) throws Exception {
        AppPriority.Level parsed = AppPriority.parse(level);
        if (!AppPriority.validPackage(pkg) || parsed == null) {
            return okResult(2, "", "bad package or level");
        }
        ArrayList<AppPriority.Outcome> outcomes = new ArrayList<>();
        for (AppPriority.Step step : AppPriority.steps(pkg, parsed)) {
            JSONObject one = exec(step.argv);
            outcomes.add(new AppPriority.Outcome(
                    step.label,
                    one.getInt("exit"),
                    one.optString("stdout", ""),
                    one.optString("stderr", "")));
        }
        AppPriority.Report report = AppPriority.combine(outcomes);
        return okResult(report.exit, report.stdout, report.stderr);
    }

    private static JSONObject okResult(int exit, String stdout, String stderr) throws Exception {
        return new JSONObject()
                .put("ok", exit == 0)
                .put("exit", exit)
                .put("stdout", stdout == null ? "" : stdout)
                .put("stderr", stderr == null ? "" : stderr);
    }

    private static void writeOk(DataOutputStream out, JSONObject payload) throws Exception {
        Protocol.writeFrame(out, new JSONObject().put("ok", true).put("payload", payload));
    }

    private static void writeError(DataOutputStream out, String msg) throws Exception {
        Protocol.writeFrame(out, new JSONObject().put("ok", false).put("error", msg));
    }

    private static JSONObject exec(String[] argv) throws Exception {
        Log.i(TAG, "exec " + Arrays.toString(argv));
        ProcessBuilder pb = new ProcessBuilder(argv);
        pb.redirectErrorStream(false);
        java.lang.Process p = pb.start();
        String stdout = readLimited(p.getInputStream());
        String stderr = readLimited(p.getErrorStream());
        boolean finished = p.waitFor(60, TimeUnit.SECONDS);
        if (!finished) {
            p.destroyForcibly();
            return okResult(124, stdout, stderr + "\n(timeout)");
        }
        return okResult(p.exitValue(), stdout, stderr);
    }

    private static String readLimited(InputStream in) throws IOException {
        byte[] buf = new byte[8192];
        StringBuilder sb = new StringBuilder();
        int n;
        int total = 0;
        while ((n = in.read(buf)) > 0) {
            total += n;
            if (total > MAX_OUTPUT) {
                sb.append(new String(buf, 0, n, StandardCharsets.UTF_8));
                sb.append("\n...[truncated]...");
                break;
            }
            sb.append(new String(buf, 0, n, StandardCharsets.UTF_8));
        }
        return sb.toString();
    }
}
