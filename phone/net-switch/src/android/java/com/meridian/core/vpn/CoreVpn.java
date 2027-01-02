package com.meridian.core.vpn;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;

import java.io.FileInputStream;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Consumer;

import meridian.bus.ports.Ports;
import meridian.phone.net.VpnRoutePolicy;

/**
 * Hard offline. Android's own VPN, with no server behind it: the internet traffic of the family apps and Termux is routed
 * into this service and dropped, so nothing they run reaches the internet, whatever asks (a page, a library, a model
 * download in Termux). Enforced by Android, without root.
 *
 * What still works: loopback (127.0.0.1: the local model servers, Core's ADB helper) never enters a VPN, and the local network
 * (10/8, 172.16/12, 192.168/16, link-local) is left out of the routes on Android 13 and newer, so phone-to-phone and wireless
 * debugging keep working. Other apps are not touched (only the family's packages, from the port topology, and Termux).
 * Android allows one VPN at a time: starting this one ends another, and another ends this one (onRevoke). The old Core
 * CoreVpn; what Core records about it (the suite's net.hard) is Core's hook (onChange).
 */
public class CoreVpn extends VpnService {
    static final String STOP = "com.meridian.core.VPN_STOP";
    private static final String CHANNEL = "meridian-hard-offline";
    private static final int NOTIFICATION = 21501;
    private static volatile ParcelFileDescriptor tun;
    private static volatile Consumer<Boolean> changed = on -> { };

    /** the packages routed here: every family app (Ports.APPS), Termux and GleGoo, the app that speaks with Google */
    public static String[] packages() {
        String[] out = new String[Ports.APPS.length + 2];
        for (int i = 0; i < Ports.APPS.length; i++) out[i] = Ports.APPS[i][1];
        out[Ports.APPS.length] = "com.termux"; out[Ports.APPS.length + 1] = "com.meridian.glegoo";
        return out;
    }

    public static boolean running() { return tun != null; }
    /** Core records what Android actually runs (the switch shows it) */
    public static void onChange(Consumer<Boolean> c) { changed = c; }

    /** The owner said yes in Android's VPN dialog (or had before): start. */
    public static void start(Context c) { c.startService(new Intent(c, CoreVpn.class)); }
    public static void stop(Context c) { c.startService(new Intent(c, CoreVpn.class).setAction(STOP)); }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            close(); record(false); stopForeground(true); stopSelf(); return START_NOT_STICKY;
        }
        /* The Activity owns consent, but the service independently refuses every start without it. */
        if (VpnService.prepare(this) != null) {
            close(); record(false); stopForeground(true); stopSelf(); return START_NOT_STICKY;
        }
        try { promoteToForeground(); }
        catch (Throwable failure) {
            android.util.Log.e("phone.net-switch", "VPN foreground promotion failed; refusing to run without its required notification", failure);
            close(); record(false); stopSelf(); return START_NOT_STICKY;
        }
        if (tun == null) open();
        return tun == null ? START_NOT_STICKY : START_STICKY;
    }

    private void promoteToForeground() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (manager == null) throw new IllegalStateException("notification manager is unavailable");
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Meridian hard offline", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Shows when Meridian's family and Termux internet traffic is blocked.");
            manager.createNotificationChannel(channel);
        }
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        Notification notification = builder.setSmallIcon(statIcon())
            .setContentTitle("Meridian hard offline")
            .setContentText("Internet traffic for Meridian apps and Termux is blocked.")
            .setCategory(Notification.CATEGORY_SERVICE)
            .setOngoing(true)
            .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED);
        } else {
            startForeground(NOTIFICATION, notification);
        }
    }

    private void open() { synchronized (CoreVpn.class) { opened(); } }
    private void opened() {
        if (tun != null) return;
        try {
            Builder b = new Builder();
            b.setSession("Meridian hard offline");
            b.addAddress("10.215.0.1", 32);
            b.addRoute("0.0.0.0", 0);
            /* Both address families are mandatory: a partial IPv4-only tunnel could let IPv6 internet traffic bypass hard offline. */
            b.addAddress("fd15:215::1", 128);
            b.addRoute("::", 0);
            if (Build.VERSION.SDK_INT >= 33) {
                /* A failed local exclusion would blackhole local-device traffic; do not establish a degraded tunnel. */
                for (String[] r : VpnRoutePolicy.localRanges()) {
                    try {
                        b.excludeRoute(new android.net.IpPrefix(java.net.InetAddress.getByName(r[0]), Integer.parseInt(r[1])));
                    } catch (Throwable failure) {
                        throw new IllegalStateException("could not preserve local route " + r[0] + "/" + r[1], failure);
                    }
                }
            }
            /* Core is always installed, so the list is never empty: an empty list would route every app on the phone */
            for (String p : packages()) { try { b.addAllowedApplication(p); } catch (PackageManager.NameNotFoundException ignored) { /* The package is not installed, so it is not in the tunnel. https://developer.android.com/reference/android/net/VpnService.Builder#addAllowedApplication(java.lang.String) */ } }
            b.setBlocking(true);
            tun = b.establish();
            if (tun == null) { record(false); stopSelf(); return; }
            record(true);
            final ParcelFileDescriptor fd = tun;
            Thread drain = new Thread(() -> {
                /* every packet is read and dropped, so the queue never fills; the loop ends when the tunnel closes */
                byte[] buf = new byte[32767];
                try (FileInputStream in = new FileInputStream(fd.getFileDescriptor())) { while (tun == fd && in.read(buf) >= 0) { } } catch (Throwable ignored) { /* The read ends when the stream is closed; that exception stops the loop. https://developer.android.com/reference/java/io/FileInputStream#FileInputStream(java.io.File) */ }
            }, "meridian-offline");
            drain.setDaemon(true);
            drain.start();
        } catch (Throwable t) {
            android.util.Log.e("phone.net-switch", "hard-offline tunnel was not established; refusing partial routing", t);
            close(); record(false); stopSelf();
        }
    }

    private static synchronized void close() {
        ParcelFileDescriptor t = tun; tun = null;
        if (t != null) try { t.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
    }

    private static void record(boolean on) { try { changed.accept(on); } catch (Throwable ignored) { android.util.Log.w("phone.net-switch", "the listener was not told", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }

    /** another VPN took over, or the owner ended it in Android's settings */
    @Override public void onRevoke() { close(); record(false); stopForeground(true); stopSelf(); }
    @Override public void onDestroy() { if (tun != null) { close(); record(false); } stopForeground(true); super.onDestroy(); }

    /**
     * The owner's proof: one real TCP connection to the internet (1.1.1.1:443, 3 s), not through any Meridian gate.
     * {reached, ms, why}: reached false with the reason Android gave when it is really offline.
     */
    public static Map<String, Object> probe() {
        Map<String, Object> o = new LinkedHashMap<>();
        long t0 = System.currentTimeMillis();
        java.net.Socket s = new java.net.Socket();
        try {
            s.connect(new java.net.InetSocketAddress("1.1.1.1", 443), 3000);
            o.put("reached", true); o.put("ms", (double) (System.currentTimeMillis() - t0));
        } catch (Throwable t) {
            o.put("reached", false); o.put("ms", (double) (System.currentTimeMillis() - t0)); o.put("why", String.valueOf(t.getMessage() == null ? t : t.getMessage()));
        } finally { try { s.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }
        return o;
    }

    /** Core's status icon by name: the build makes no R class (aapt2 link without --java), so R.drawable is not there */
    private int statIcon() {
        int id = getResources().getIdentifier("ic_stat_meridian", "drawable", getPackageName());
        return id != 0 ? id : android.R.drawable.stat_sys_warning;
    }
}
