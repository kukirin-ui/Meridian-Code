package com.meridian.shell;

import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.view.Display;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Gaming's overlay bubble, from GameBubbleService.smali plus the touch (n), click (o), tick (m case 0)
 * and fps probe (l cases 1 and 0). Shell text is b.d: Core's elevation binder first (g.c code 2), then rish, then su.
 * Run kill list does not pick packages; it only starts the app's launcher activity (Gaming's MainActivity).
 */
public final class GameBubbleService extends Service {
    private static final Pattern PKG = Pattern.compile("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+$");

    private WindowManager window;
    private Button bubble;
    private LinearLayout panel;
    private String pkg = "";
    private String fpsText = "";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean probeBusy = new AtomicBoolean(false);
    private final AtomicBoolean timestatsAttempted = new AtomicBoolean(false);
    private final AtomicLong probeGeneration = new AtomicLong(0L);
    private final AtomicReference<ShellProcessCancellation> probeCancellation = new AtomicReference<ShellProcessCancellation>();
    private volatile Thread probeWorker;
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (bubble == null) return;
            startProbe(pkg);
            handler.postDelayed(this, 4000L);
        }
    };

    /** A probe owns one shell process at a time; stale generations may never update the overlay. */
    private void startProbe(String target) {
        if (!probeBusy.compareAndSet(false, true)) return;
        final long generation = probeGeneration.incrementAndGet();
        final ShellProcessCancellation cancellation = new ShellProcessCancellation();
        probeCancellation.set(cancellation);
        Thread worker = new Thread(() -> {
            String shown = null;
            try {
                shown = probe(target, cancellation);
            } finally {
                probeCancellation.compareAndSet(cancellation, null);
                probeBusy.set(false);
                if (probeWorker == Thread.currentThread()) probeWorker = null;
            }
            if (shown != null && !cancellation.isCancelled() && generation == probeGeneration.get()) {
                final String value = shown;
                handler.post(() -> {
                    if (bubble != null && generation == probeGeneration.get() && !cancellation.isCancelled()) showFps(value);
                });
            }
        }, "fps-probe");
        probeWorker = worker;
        try {
            worker.start();
        } catch (RuntimeException failure) {
            probeCancellation.compareAndSet(cancellation, null);
            probeBusy.set(false);
            probeWorker = null;
        }
    }

    private void cancelProbe() {
        probeGeneration.incrementAndGet();
        ShellProcessCancellation cancellation = probeCancellation.getAndSet(null);
        if (cancellation != null) cancellation.cancel();
        Thread worker = probeWorker;
        if (worker != null) worker.interrupt();
    }

    /** a: drop the tick, the panel and the bubble. */
    private void hideBubble() {
        handler.removeCallbacks(tick);
        cancelProbe();
        stopTimestats();
        removePanel();
        if (bubble != null && window != null) {
            try { window.removeView(bubble); } catch (Exception ignored) { /* removeView throws if the view is not attached; it is already gone. https://developer.android.com/reference/android/view/ViewManager#removeView(android.view.View) */ }
        }
        bubble = null;
        fpsText = "";
    }

    /** b: drop the open panel only. */
    private void removePanel() {
        if (panel != null && window != null) {
            try { window.removeView(panel); } catch (Exception ignored) { /* removeView throws if the view is not attached; it is already gone. https://developer.android.com/reference/android/view/ViewManager#removeView(android.view.View) */ }
        }
        panel = null;
    }

    /** c: fps line (id 0x50) and "Kill list: N apps · DND on/off" (id 0x51). */
    private void refreshPanel() {
        LinearLayout box = panel;
        if (box == null) return;
        TextView fpsView = (TextView) box.findViewById(0x50);
        if (fpsView != null) {
            String text;
            if (fpsText.length() == 0) text = ShellRun.ready() ? "FPS \u2026" : "FPS needs Core or Shizuku";
            else text = fpsText;
            fpsView.setText(text);
        }
        box = panel;
        TextView killView = (TextView) box.findViewById(0x51);
        if (killView == null) return;
        try {
            JSONObject profile = profile(pkg);
            if (profile != null) {
                JSONArray kill = profile.optJSONArray("kill");
                int n = kill == null ? 0 : kill.length();
                StringBuilder sb = new StringBuilder("Kill list: ");
                sb.append(n);
                sb.append(" apps \u00b7 DND ");
                sb.append(profile.optBoolean("dnd") ? "on" : "off");
                killView.setText(sb.toString());
            } else {
                killView.setText("\u2014");
            }
        } catch (Exception e) {
            killView.setText("\u2014");
        }
    }

    /** p.a: the profiles_json object whose pkg matches, or null. */
    private JSONObject profile(String packageName) {
        try {
            Context c = this;
            try {
                Context app = getApplicationContext();
                if (app != null) c = app;
            } catch (Throwable ignored) { android.util.Log.w("hardware.game-bubble", "the application context was not available", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            String raw = c.getSharedPreferences("game_profiles", 0).getString("profiles_json", "[]");
            if (raw == null || raw.length() == 0) raw = "[]";
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null && packageName.equals(o.optString("pkg"))) return o;
            }
        } catch (Exception ignored) { android.util.Log.w("hardware.game-bubble", "the application context was not available", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return null;
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onDestroy() {
        hideBubble();
        super.onDestroy();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        ShellRun.attach(getApplicationContext());
        if (intent == null) return START_NOT_STICKY;
        if ("com.meridian.shell.gaming.BUBBLE_HIDE".equals(intent.getAction())) {
            hideBubble();
            stopSelf();
            return START_NOT_STICKY;
        }
        cancelProbe();
        String extra = intent.getStringExtra("pkg");
        pkg = extra;
        if (extra == null) pkg = "";
        if (window == null) window = (WindowManager) getSystemService("window");
        if (bubble == null) {
            Button btn = new Button(this);
            btn.setText("M");
            btn.setTextSize(12f);
            btn.setPadding(0x1c, 0x14, 0x1c, 0x14);
            WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                0x7f6,
                0x108,
                PixelFormat.TRANSLUCENT);
            lp.gravity = 0x800033;
            lp.x = 0x28;
            lp.y = 0xf0;
            btn.setOnTouchListener(new BubbleTouch(lp));
            bubble = btn;
            window.addView(btn, lp);
        }
        handler.removeCallbacks(tick);
        handler.post(tick);
        return START_STICKY;
    }

    private void openPanel() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(0x1c, 0x18, 0x1c, 0x18);
        box.setBackgroundColor(-0x11efede8);
        TextView title = new TextView(this);
        title.setText("Game \u00b7 " + pkg);
        title.setTextColor(-0xd0c0b);
        title.setPadding(0, 0, 0, 0xc);
        box.addView(title);
        TextView fps = new TextView(this);
        fps.setId(0x50);
        fps.setTextColor(-0x1ee271);
        fps.setTextSize(14f);
        fps.setPadding(0, 0, 0, 8);
        box.addView(fps);
        TextView kill = new TextView(this);
        kill.setId(0x51);
        kill.setTextColor(-0x4f4b40);
        kill.setTextSize(12f);
        box.addView(kill);
        Button dnd = new Button(this);
        dnd.setText("DND toggle");
        dnd.setOnClickListener(v -> toggleDnd());
        box.addView(dnd);
        Button rate = new Button(this);
        rate.setText("Refresh-rate guide");
        rate.setOnClickListener(v -> openRefreshGuide());
        box.addView(rate);
        TextView note = new TextView(this);
        note.setTextColor(-0x74685a);
        note.setTextSize(11f);
        note.setPadding(0, 0, 0, 8);
        note.setText("Without Meridian Core or Shizuku: shows Display Hz only. Dev options \u2192 Show refresh rate is the system overlay (not game FPS).");
        box.addView(note);
        Button run = new Button(this);
        run.setText("Run kill list");
        run.setOnClickListener(v -> runKillList());
        box.addView(run);
        Button close = new Button(this);
        close.setText("Close");
        close.setOnClickListener(v -> removePanel());
        box.addView(close);
        panel = box;
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            0x7f6,
            0x108,
            PixelFormat.TRANSLUCENT);
        lp.gravity = 0x800033;
        lp.x = 0x28;
        lp.y = 0x140;
        window.addView(panel, lp);
        refreshPanel();
    }

    /** o case 0: interruption filter 1 (all) toggles to 2 (priority); anything else goes back to 1. */
    private void toggleDnd() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService("notification");
            if (nm == null || !nm.isNotificationPolicyAccessGranted()) return;
            int next = 1;
            if (nm.getCurrentInterruptionFilter() == 1) next = 2;
            nm.setInterruptionFilter(next);
        } catch (Exception ignored) { android.util.Log.w("hardware.game-bubble", "do not disturb was not changed", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
    }

    /** o case 1. */
    private void openRefreshGuide() {
        try {
            Intent i = new Intent("android.settings.APPLICATION_DEVELOPMENT_SETTINGS");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent("android.settings.DEVICE_INFO_SETTINGS");
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception ignored) { android.util.Log.w("hardware.game-bubble", "the screen did not open", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
    }

    /** o case 2. The extra is not read anywhere in the old tree; this does not call KillerAndroid. */
    private void runKillList() {
        Intent i = getPackageManager().getLaunchIntentForPackage(getPackageName());   /* the app's launcher (Gaming: MainActivity) */
        if (i == null) return;
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        i.putExtra("run_kill_list", pkg);
        startActivity(i);
    }

    /** l case 1: a cancellable probe; publication is owned by startProbe(). */
    private String probe(String target, ShellProcessCancellation cancellation) {
        if (cancellation.isCancelled() || Thread.currentThread().isInterrupted()) return null;
        String text;
        if (ShellRun.ready()) {
            Double fps = null;
            if (target != null && PKG.matcher(target).matches() && !cancellation.isCancelled()) {
                fps = frameStats(target, cancellation);
                if (fps == null && !cancellation.isCancelled()) fps = gfxInfo(target, cancellation);
                if (fps == null && !cancellation.isCancelled()) fps = surfaceFlinger(target, cancellation);
            }
            if (cancellation.isCancelled()) return null;
            if (fps != null && !fps.isNaN() && fps.doubleValue() > 0d) text = String.format(Locale.US, "FPS %.0f", fps);
            else text = "FPS \u2014";
        } else {
            text = displayHz();
        }
        return cancellation.isCancelled() ? null : text;
    }

    private void showFps(String text) {
        fpsText = text;
        if (bubble != null) {
            if (text.startsWith("FPS ") && text.length() < 12) bubble.setText(text.replace("FPS ", "M\u00b7"));
            else bubble.setText("M");
        }
        LinearLayout box = panel;
        if (box != null && box.getParent() != null) refreshPanel();
    }

    private String displayHz() {
        float hz = 0f;
        try {
            DisplayManager dm = (DisplayManager) getSystemService("display");
            Display d = null;
            if (dm != null) d = dm.getDisplay(0);
            if (d != null) {
                Display.Mode mode = d.getMode();
                hz = mode != null ? mode.getRefreshRate() : d.getRefreshRate();
            }
        } catch (Exception e) {
            hz = 0f;
        }
        if (hz > 0f) return String.format(Locale.US, "Display %.0f Hz", hz);
        return "FPS needs Core or Shizuku";
    }

    /** FrameCompleted is selected by the actual gfxinfo header, not a fixed column. */
    private static Double frameStats(String target, ShellProcessCancellation cancellation) {
        String out = ShellRun.run(4, "gfx.frames", new String[] { target }, "dumpsys gfxinfo " + target + " framestats", cancellation);
        return FrameStatsParser.fps(out);
    }

    private static Double gfxInfo(String target, ShellProcessCancellation cancellation) {
        String out = ShellRun.run(4, "gfx.info", new String[] { target }, "dumpsys gfxinfo ".concat(target), cancellation);
        if (out == null) return null;
        Matcher m = Pattern.compile("([0-9]+(?:\\.[0-9]+)?)\\s*frames/s").matcher(out);
        if (!m.find()) return null;
        try { return Double.valueOf(Double.parseDouble(m.group(1))); }
        catch (Exception e) { return null; }
    }

    private Double surfaceFlinger(String target, ShellProcessCancellation cancellation) {
        if (!timestatsAttempted.get()) {
            if (!timestatsAttempted.compareAndSet(false, true)) return null;
            String enabled = ShellRun.run(5, "sf.timestats.enable", new String[0],
                "dumpsys SurfaceFlinger --timestats -clear -enable && echo NOW=enabled", cancellation);
            if (cancellation.isCancelled() || enabled == null || !enabled.contains("NOW=enabled")) {
                timestatsAttempted.set(false);
            }
            // Capture starts here; a later four-second probe will dump a useful interval.
            return null;
        }
        String dump = ShellRun.run(5, "sf.timestats.dump", new String[0],
            "dumpsys SurfaceFlinger --timestats -dump", cancellation);
        if (dump == null || cancellation.isCancelled()) return null;
        return SurfaceFlingerStatsParser.fps(dump, target);
    }

    /** Stops global SurfaceFlinger capture after the in-flight probe has been cancelled. */
    private void stopTimestats() {
        if (!timestatsAttempted.getAndSet(false)) return;
        final Thread probe = probeWorker;
        Thread cleanup = new Thread(() -> {
            if (probe != null && probe != Thread.currentThread()) {
                try { probe.join(2000L); } catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); }
            }
            ShellRun.run(5, "sf.timestats.disable", new String[0],
                "dumpsys SurfaceFlinger --timestats -disable && echo NOW=disabled");
        }, "sf-timestats-disable");
        cleanup.setDaemon(true);
        try { cleanup.start(); } catch (RuntimeException ignored) { }
    }

    /** n */
    private final class BubbleTouch implements View.OnTouchListener {
        private float downX, downY;
        private int startX, startY;
        private boolean dragged;
        private final WindowManager.LayoutParams params;

        BubbleTouch(WindowManager.LayoutParams params) { this.params = params; }

        @Override public boolean onTouch(View v, MotionEvent e) {
            int action = e.getAction();
            if (action == 0) {
                downX = e.getRawX();
                downY = e.getRawY();
                startX = params.x;
                startY = params.y;
                dragged = false;
                return true;
            }
            action = e.getAction();
            if (action == 2) {
                int x = startX + (int) (e.getRawX() - downX);
                int y = startY + (int) (e.getRawY() - downY);
                if (Math.abs(x - startX) + Math.abs(y - startY) > 12) dragged = true;
                params.x = x;
                params.y = y;
                window.updateViewLayout(bubble, params);
                return true;
            }
            action = e.getAction();
            if (action == 1 && !dragged) {
                if (panel != null) removePanel();
                else openPanel();
            }
            return true;
        }
    }
}
