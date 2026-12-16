package com.meridian.shell;

import android.content.ContentResolver;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.provider.Settings;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Parallel's own network evidence for Diagnose: window.MeridianPhone.netEvidence() (the smali method in MainActivity$Deck
 * calls poll()). It never blocks the caller: a measurement runs on its own background thread and poll() only reads the
 * last result.
 *
 *   poll() -> {"state":"running"}                      while a measurement runs (the first call starts one)
 *          -> {"state":"done", "ts":..., "transport":{"wifi","cell","vpn"}, "privateDns":{"mode","host","active"},
 *              "dnsServers":[...], "resolve":{"host":"github.com","ok","ms","error"},
 *              "connect":{"ip":"1.1.1.1","port":443,"ok","ms","error"}}
 *
 * A result is reused for FRESH_MS; after that the next poll() starts a new measurement. The name lookup and the TCP connect
 * run at the same time, each on its own daemon thread, and each is given up after LIMIT_MS. Android cannot cancel a name
 * lookup, so a process-wide single-flight gate permits at most one live DNS resolver; later polls report that resolver as
 * busy instead of spawning another stuck thread. Nothing is sent: the connect opens a TCP socket to
 * 1.1.1.1:443 and closes it at once. Needs INTERNET and ACCESS_NETWORK_STATE (both in Parallel's manifest).
 */
public final class NetEvidence {
    static final String HOST = "github.com";
    static final String IP = "1.1.1.1";
    static final int PORT = 443;
    static final int LIMIT_MS = 3000;
    static final long FRESH_MS = 2000;

    private static final Object LOCK = new Object();
    /* InetAddress.getAllByName has no reliable cancellation. Permit only one live DNS resolver per process. */
    private static final SingleFlightGate DNS_GATE = new SingleFlightGate();
    private static String last = null;
    private static long lastAt = 0;
    private static boolean running = false;

    private NetEvidence() { }

    public static String poll(Context ctx) {
        final Context app = ctx == null ? null : ctx.getApplicationContext() != null ? ctx.getApplicationContext() : ctx;
        synchronized (LOCK) {
            long now = System.currentTimeMillis();
            if (last != null && now - lastAt < FRESH_MS) return last;
            if (!running) {
                running = true;
                Thread t = new Thread(new Runnable() {
                    public void run() {
                        String r;
                        try { r = measure(app); } catch (Throwable e) { r = "{\"state\":\"done\",\"error\":" + JSONObject.quote(String.valueOf(e)) + "}"; }
                        synchronized (LOCK) { last = r; lastAt = System.currentTimeMillis(); running = false; }
                    }
                }, "meridian-netevidence");
                t.setDaemon(true);
                t.start();
            }
            return "{\"state\":\"running\"}";
        }
    }

    /** One timed part (the name lookup or the connect), run on its own daemon thread. */
    private abstract static class Part implements Runnable {
        volatile boolean ok = false;
        volatile String error = null;
        volatile long ms = -1;
        volatile boolean finished = false;
        private boolean ownsDnsGate = false;
        abstract void work() throws Exception;
        public void run() {
            long t0 = System.nanoTime();
            try { work(); ok = true; }
            catch (Throwable e) { error = e.getClass().getSimpleName() + (e.getMessage() != null ? ": " + e.getMessage() : ""); }
            finally {
                ms = (System.nanoTime() - t0) / 1000000L;
                finished = true;
                releaseDnsGate();
            }
        }
        Thread start(String name, boolean dns) {
            if (dns) {
                if (!DNS_GATE.tryAcquire()) {
                    error = "previous DNS lookup is still running";
                    ms = 0;
                    finished = true;
                    return null;
                }
                ownsDnsGate = true;
            }
            try {
                Thread t = new Thread(this, name);
                t.setDaemon(true);
                t.start();
                return t;
            } catch (RuntimeException | Error e) {
                releaseDnsGate();
                throw e;
            }
        }
        private void releaseDnsGate() {
            if (ownsDnsGate) {
                ownsDnsGate = false;
                DNS_GATE.release();
            }
        }
        JSONObject json(String key, Object value, boolean withPort) throws Exception {
            JSONObject o = new JSONObject();
            o.put(key, value);
            if (withPort) o.put("port", PORT);
            o.put("ok", finished && ok);
            o.put("ms", finished ? ms : LIMIT_MS);
            o.put("error", finished ? (ok ? JSONObject.NULL : (Object) error) : (Object) ("no answer within " + LIMIT_MS + " ms"));
            return o;
        }
    }

    static String measure(Context ctx) throws Exception {
        JSONObject out = new JSONObject();
        out.put("state", "done");
        out.put("ts", System.currentTimeMillis() / 1000L);
        ConnectivityManager cm = ctx == null ? null : (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        final Network net = cm == null ? null : cm.getActiveNetwork();
        NetworkCapabilities caps = cm == null || net == null ? null : cm.getNetworkCapabilities(net);
        LinkProperties lp = cm == null || net == null ? null : cm.getLinkProperties(net);

        JSONObject tr = new JSONObject();
        tr.put("wifi", caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI));
        tr.put("cell", caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR));
        tr.put("vpn", caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN));
        out.put("transport", tr);
        out.put("validated", caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED));

        JSONObject pd = new JSONObject();
        String mode = null, spec = null;
        try {
            ContentResolver cr = ctx.getContentResolver();
            mode = Settings.Global.getString(cr, "private_dns_mode");
            spec = Settings.Global.getString(cr, "private_dns_specifier");
        } catch (Throwable e) { /* The setting is absent; the default already in the variables stands. https://developer.android.com/reference/android/provider/Settings.Global#getInt(android.content.ContentResolver,%20java.lang.String) */ }
        boolean active = false;
        String server = null;
        if (lp != null && Build.VERSION.SDK_INT >= 28) {
            try { active = lp.isPrivateDnsActive(); server = lp.getPrivateDnsServerName(); } catch (Throwable e) { android.util.Log.w("front.parallel", "private DNS was not read", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        pd.put("mode", mode != null ? mode : "unknown");
        pd.put("host", server != null ? server : spec != null && "hostname".equals(mode) ? spec : JSONObject.NULL);
        pd.put("active", active);
        out.put("privateDns", pd);

        JSONArray dns = new JSONArray();
        if (lp != null) {
            List<InetAddress> servers = lp.getDnsServers();
            if (servers != null) for (InetAddress a : servers) if (a != null) dns.put(a.getHostAddress());
        }
        out.put("dnsServers", dns);

        Part resolve = new Part() {
            void work() throws Exception {
                InetAddress[] a = net != null ? net.getAllByName(HOST) : InetAddress.getAllByName(HOST);
                if (a == null || a.length == 0) throw new java.net.UnknownHostException(HOST);
            }
        };
        Part connect = new Part() {
            void work() throws Exception {
                Socket s = net != null ? net.getSocketFactory().createSocket() : new Socket();
                try { s.connect(new InetSocketAddress(InetAddress.getByAddress(new byte[] { 1, 1, 1, 1 }), PORT), LIMIT_MS); }
                finally { try { s.close(); } catch (Throwable e) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }
            }
        };
        Thread a = resolve.start("meridian-netevidence-dns", true), b = connect.start("meridian-netevidence-tcp", false);
        long until = System.currentTimeMillis() + LIMIT_MS + 200;
        if (a != null) a.join(Math.max(1, until - System.currentTimeMillis()));
        if (b != null) b.join(Math.max(1, until - System.currentTimeMillis()));
        out.put("resolve", resolve.json("host", HOST, false));
        out.put("connect", connect.json("ip", IP, true));
        return out.toString();
    }
}
