// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.server;

import android.content.Context;
import android.content.pm.ApplicationInfo;

import androidx.annotation.NonNull;

import com.meridian.core.elevation.net.Protocol;
import com.meridian.core.elevation.pair.AdbConnectionManager;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Locale;

import io.github.muntashirakon.adb.AdbStream;

/**
 * Pushes a small starter script and launches {@link ElevationServer} as the shell
 * uid via {@code app_process}, the same technique Shizuku uses. The helper's DEX
 * is our own APK (which already contains ElevationServer).
 */
public final class HelperStarter {
    public static final String REMOTE_DIR = "/data/local/tmp/meridian-core";
    /** Stops the helper this folder last started, and any other ElevationServer the caller may stop. */
    public static final String STOP_PREVIOUS = "if [ -f " + REMOTE_DIR + "/helper.pid ]; then kill $(cat " + REMOTE_DIR
            + "/helper.pid) >/dev/null 2>&1; fi; "
            + "ps -A -o PID,ARGS 2>/dev/null | grep 'ElevationServe[r]' | "
            + "while read pid rest; do kill $pid >/dev/null 2>&1; done; true";

    public static final class Started {
        public final String socketName;
        public final String token;
        public Started(String socketName, String token) {
            this.socketName = socketName;
            this.token = token;
        }
    }

    private final Context app;
    private final AdbConnectionManager manager;

    public HelperStarter(@NonNull Context context, @NonNull AdbConnectionManager manager) {
        this.app = context.getApplicationContext();
        this.manager = manager;
    }

    @NonNull
    public Started start() throws Exception {
        ApplicationInfo ai = app.getApplicationInfo();
        String apkPath = ai.sourceDir;
        String libPath = ai.nativeLibraryDir;
        // Loopback TCP port. Apps may not connect to shell-owned unix sockets (SELinux).
        String socketName = String.valueOf(java.util.concurrent.ThreadLocalRandom.current().nextInt(30000, 60000));
        String token = randomToken();

        // Ensure remote dir exists and is only writable by shell.
        shell("mkdir -p " + REMOTE_DIR + " && chmod 700 " + REMOTE_DIR);
        stopPreviousHelper();

        // Write a tiny shell starter that exec's app_process with our classpath.
        // Using a file (instead of a huge one-liner) keeps quoting sane across OEMs.
        String starter = starterScript(apkPath, libPath, socketName, token);
        File local = new File(app.getCacheDir(), "meridian-elev-starter.sh");
        try (FileOutputStream fos = new FileOutputStream(local)) {
            fos.write(starter.getBytes(StandardCharsets.UTF_8));
        }
        String remote = REMOTE_DIR + "/starter.sh";
        pushFile(local, remote);
        shell("chmod 700 " + remote);
        // Save the address first, so Core can attach to this helper even if the launch hangs.
        app.getSharedPreferences("elevation", Context.MODE_PRIVATE).edit()
                .putString("helperSocket", socketName).putString("helperToken", token).commit();

        // setsid starts a new session so the helper stays after this shell,
        // and after Wireless debugging's socket closes.
        String launched = shell("if [ -x /system/bin/setsid ]; then /system/bin/setsid /system/bin/sh "
                + remote + "; else nohup /system/bin/sh " + remote
                + "; fi >/data/local/tmp/meridian-core/helper.log 2>&1 </dev/null & echo meridian-helper-started");
        if (!launched.contains("meridian-helper-started")) {
            throw new java.io.IOException("helper did not start");
        }
        return new Started(socketName, token);
    }

    /**
     * The starter both launch modes run (over ADB as the shell user, or through su as uid 0, see
     * meridian.phone.elevation.HelperMode): it leaves adbd's process group and exec's app_process with ElevationServer.
     */
    @NonNull
    public static String starterScript(@NonNull String apkPath, String libPath, @NonNull String socketName, @NonNull String token) {
        return ""
                + "#!/system/bin/sh\n"
                + "echo $$ > " + REMOTE_DIR + "/helper.pid\n"
                // Wi-Fi off stops Wireless debugging, and init kills adbd's whole
                // process group. Leave that group so the helper survives (Shizuku does the same).
                + "trap '' HUP\n"
                // 2.5.0: leave adbd's group in every hierarchy that allows it (cgroup v2 and the v1 ones). Stopping after the
                // first one left the helper in the group init kills on some phones, so Wi-Fi off still stopped it.
                + "left=0; for d in /sys/fs/cgroup /acct /dev/cg2_bpf /dev/memcg /dev/cpuctl; do if [ -w $d/cgroup.procs ] && echo $$ > $d/cgroup.procs 2>/dev/null; then echo \"cgroup: left adbd group via $d\"; left=1; fi; done\n"
                + "[ $left = 1 ] || echo 'cgroup: could not leave adbd group (Wi-Fi off may stop the helper)'\n"
                + "echo \"cgroup now: $(head -3 /proc/$$/cgroup)\"\n"
                + "export CLASSPATH='" + apkPath + "'\n"
                + "exec /system/bin/app_process"
                + " -Djava.class.path='" + apkPath + "'"
                + (libPath != null ? " -Djava.library.path='" + libPath + "'" : "")
                + " /system/bin"
                + " com.meridian.core.elevation.server.ElevationServer"
                + " '" + socketName + "'"
                + " '" + token + "'"
                + "\n";
    }

    /**
     * The abstract socket name is stable per uid. A helper left from the last
     * session still owns it, so a new app_process would fail to listen.
     */
    private void stopPreviousHelper() throws Exception {
        shell(STOP_PREVIOUS);
        Thread.sleep(300L);
    }

    private String shell(@NonNull String cmd) throws Exception {
        AdbStream stream = manager.openStream("shell:" + cmd);
        try {
            String text = readShell(stream.openInputStream());
            if (!manager.isConnected()) {
                throw new java.io.IOException("debugging link dropped");
            }
            return text;
        } finally {
            try {
                stream.close();
            } catch (Exception ignored) {
                // The command already finished. Closing the shell must not
                // look like Wireless debugging turned off.
            }
        }
    }

    private void pushFile(@NonNull File local, @NonNull String remote) throws Exception {
        // Prefer sync: if available via openStream; fall back to shell+base64 for tiny files.
        byte[] data;
        try (InputStream in = new java.io.FileInputStream(local);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            data = bos.toByteArray();
        }
        String b64 = android.util.Base64.encodeToString(data, android.util.Base64.NO_WRAP);
        // Split if needed; our starter is tiny (<2 KB).
        shell("echo " + b64 + " | base64 -d > " + remote);
    }

    private static String readShell(InputStream in) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        try {
            int n;
            while ((n = in.read(buf)) >= 0) {
                if (n == 0) continue;
                bos.write(buf, 0, n);
                // The launch line ends with this marker. Stop there: in "adb tcpip" mode the
                // stream can stay open while the helper runs, and Core waited forever.
                if (new String(bos.toByteArray(), StandardCharsets.UTF_8).contains("meridian-helper-started")) break;
                if (bos.size() > 65536) break;
            }
        } catch (java.io.IOException e) {
            // A finished shell with no unread bytes used to throw "Stream closed."
            // That is the end of the command when the debugging socket is still up.
            if (!ShellStreams.commandFinished(e)) throw e;
        }
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }

    /** A fresh helper token (48 hex digits from SecureRandom), for either launch mode. */
    @NonNull
    public static String newToken() { return randomToken(); }

    private static String randomToken() {
        byte[] b = new byte[24];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte v : b) sb.append(String.format(Locale.US, "%02x", v));
        return sb.toString();
    }
}
