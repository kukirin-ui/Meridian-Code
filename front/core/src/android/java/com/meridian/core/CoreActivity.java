package com.meridian.core;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.ViewGroup;
import android.util.Log;

import com.meridian.core.care.Caretaker;
import com.meridian.core.care.Maintenance;
import com.meridian.core.learn.LearnExport;
import com.meridian.core.mirror.MirrorApi;
import com.meridian.core.mem.MemoryGovernor;
import com.meridian.core.setup.MeridianSetup;
import com.meridian.core.survival.Survival;
import com.meridian.core.vpn.CoreVpn;
import com.meridian.port.Crash;

import meridian.hardware.battery.BatteryTemp;
import com.meridian.shell.NativeConfirm;
import meridian.front.shell.SystemBars;
import meridian.front.shell.AssetOrigin;
import meridian.front.shell.LinkGuard;
import meridian.front.shell.Opener;
import meridian.front.shell.Page;
import meridian.front.shell.RunNotice;
import meridian.front.shell.ShareOut;

import org.json.JSONObject;

import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * Hosts Core's page (assets/www/index.html). The page talks to Java only through MeridianCore.call (quick, answers at
 * once) and MeridianCore.start (long: runs on a worker, then calls window[cb](json)). Each method is one line into the
 * part of Core that owns it; this class decides nothing itself.
 */
public class CoreActivity extends Activity {
    private WebView web;
    private NativeConfirm confirm;
    private Opener opener;
    private RunNotice notice;
    private PairNotify.Listener pairingListener;
    private static final int REQUEST_HARD_VPN = 46;
    private boolean hardVpnPending;
    private static final int MAX_BRIDGE_METHOD_CHARS = 128;
    private static final int MAX_BRIDGE_ARGS_CHARS = 131_072;
    private static final int MAX_BRIDGE_CALLBACK_CHARS = 64;
    /* Every Activity-owned lane is bounded: a WebView redraw or repeated tap cannot grow an unbounded queue. */
    /** an agent's or Self-Test's touch is shown on the screen */
    @Override public boolean dispatchTouchEvent(android.view.MotionEvent e) { meridian.front.shell.TouchPulse.see(this, e); return super.dispatchTouchEvent(e); }
    private static ExecutorService lane(String name) {
        java.util.concurrent.ThreadFactory factory = r -> {
            Thread t = new Thread(r, name);
            t.setDaemon(true);
            return t;
        };
        return new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<Runnable>(16), factory, new ThreadPoolExecutor.AbortPolicy());
    }

    /* UI bridge jobs must never queue behind upkeep: keepSearch may wait up to four minutes for Termux. */
    private final ExecutorService work = lane("meridian-core-page");
    /* an engine's ask can wait for another app for as long as its work takes: threads of its own, at most as many as the desk lets wait */
    private final ExecutorService asks = new ThreadPoolExecutor(0, meridian.bus.ports.AskDesk.AT_ONCE + meridian.bus.ports.AskDesk.WAITING, 30L, TimeUnit.SECONDS, new java.util.concurrent.SynchronousQueue<Runnable>(),
        r -> { Thread t = new Thread(r, "meridian-core-asks"); t.setDaemon(true); return t; }, new ThreadPoolExecutor.AbortPolicy());
    private static final java.util.Set<String> ASKS = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private final ExecutorService maintenance = lane("meridian-core-maintenance");
    /* Health aggregates ledger, Termux search, survival, and roster state; keep it off page-work. */
    private final ExecutorService healthState = lane("meridian-core-health-state");
    /* liveState may reattach to the helper and wait for its ping; never run it on the page bridge thread. */
    private final ExecutorService elevationState = lane("meridian-core-elevation-state");
    /* Setup inventory/removal can wait on Termux; isolate it from other page jobs. */
    private final ExecutorService setupState = lane("meridian-core-setup-state");
    /* Local model health probes must not queue behind unrelated page jobs. */
    private final ExecutorService portState = lane("meridian-core-port-state");
    /* Mind statistics and playbook listings perform several SQLite reads; never hold the WebView bridge while they run. */
    private final ExecutorService knowledgeState = lane("meridian-core-knowledge-state");
    private final ExecutorService packState = lane("meridian-core-pack-state");
    /* Aurora state may open the local Rust learner and inspect voice/model state; keep it off the WebView bridge. */
    private final ExecutorService auroraState = lane("meridian-core-aurora-state");
    /* Roster checks several family app packages and reads/writes shared records plus ledger transitions. */
    private final ExecutorService rosterState = lane("meridian-core-roster-state");

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        confirm = com.meridian.shell.ConfirmDialog.on(this);
        setContentView(web);
        SystemBars.attach(this, web);
        getWindow().getDecorView().post(() -> CoreApp.shown = true);   /* runs after the first layout and draw */
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);       // local Core assets still use file:// (AssetOrigin)
        s.setAllowContentAccess(false);   // no arbitrary content:// files in the WebView
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setSafeBrowsingEnabled(true);
        web.setWebChromeClient(new WebChromeClient() {
            /** Core's page may use the microphone for Aurora (and nothing else). */
            @Override public void onPermissionRequest(final PermissionRequest r) {
                runOnUiThread(() -> {
                    java.util.List<String> ok = new java.util.ArrayList<>();
                    String[] res = r.getResources();
                    if (res != null) for (String x : res) if ("android.webkit.resource.AUDIO_CAPTURE".equals(x)) ok.add(x);
                    if (ok.isEmpty()) r.deny(); else r.grant(ok.toArray(new String[0]));
                });
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                return Crash.recover(view, detail);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return LinkGuard.override(view, request);
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return AssetOrigin.serve(view.getContext(), request);
            }
        });
        web.addJavascriptInterface(new Bridge(), "MeridianCore");
        Page page = new Page(this, web);
        opener = new Opener(page);
        notice = new RunNotice(this, page);
        rest = new meridian.front.shell.Rest(this, web, false, this::working);
        rest.elsewhere(getIntent());
        web.addJavascriptInterface(notice, "MeridianRunNotice");
        web.addJavascriptInterface(new meridian.front.shell.BackGesture(this, this::pageBack), "MeridianBackState");
        web.addJavascriptInterface(opener, "MeridianOpen");
        web.addJavascriptInterface(new ShareOut(this), "MeridianShareOut");
        SystemBars.bridge(web);
        web.addJavascriptInterface(new meridian.front.shell.FamilyOpen(this), "MeridianApps");   /* the system map opens the page an engine lives on */
        MemoryGovernor.attachWebView(web);
        AssetOrigin.load(this, web);
        queueMaintenance();
        opener.from(getIntent());
        selfTestAsk(getIntent());
        linkedBack(getIntent());
    }

    /* Self-Test (update/setup SelfTestRun): the Termux line in COMMANDS.md opens Core with this action. The activity is
       exported, so any app could send it: the intent only asks, and the owner starts the run with Run. */
    static final String SELFTEST = "com.meridian.core.SELFTEST";
    private void selfTestAsk(Intent i) {
        if (i == null || !SELFTEST.equals(i.getAction())) return;
        String asked = i.getStringExtra("size");   /* the Termux line's quick or full; none: the owner picks here */
        setIntent(new Intent(this, CoreActivity.class));   /* asked once: turning the phone does not ask again */
        if (com.meridian.core.setup.SelfTestRun.running()) { android.widget.Toast.makeText(this, "Self-Test is already running.", android.widget.Toast.LENGTH_LONG).show(); return; }
        selfTestDialog(asked, "", null);
    }
    /** answer: told once, true when the owner started the run */
    private void selfTestDialog(String asked, String scope, java.util.function.Consumer<Boolean> answer) {
        final boolean[] told = { false };
        final java.util.function.Consumer<Boolean> say = yes -> { if (!told[0]) { told[0] = true; if (answer != null) answer.accept(yes); } };
        android.app.AlertDialog.Builder q = new android.app.AlertDialog.Builder(this)
            .setTitle("Run Self-Test?")
            .setMessage("Core checks every app by itself (Quick about 5 min, Full about 30 min); keep the phone unlocked and do not touch it."
                + (scope.isEmpty() ? "" : "\n\nOnly these parts: " + scope + "."))
            .setNegativeButton("Not now", null)
            .setOnDismissListener(x -> say.accept(false));
        if ("full".equalsIgnoreCase(asked)) q.setPositiveButton("Run Full", (d, w) -> say.accept(selfTestStart(meridian.update.setup.SelfTest.Size.FULL, scope)));
        else if ("quick".equalsIgnoreCase(asked)) q.setPositiveButton("Run Quick", (d, w) -> say.accept(selfTestStart(meridian.update.setup.SelfTest.Size.QUICK, scope)));
        else q.setNeutralButton("Full", (d, w) -> say.accept(selfTestStart(meridian.update.setup.SelfTest.Size.FULL, scope)))
              .setPositiveButton("Quick", (d, w) -> say.accept(selfTestStart(meridian.update.setup.SelfTest.Size.QUICK, scope)));
        q.show();
    }
    /** another app of the family asked for a Self-Test (assurance.selftest, Core's data selftest/ask) and opened Core: the same
     *  question as above, never a start by itself. The request counts once and only for two minutes. */
    private void selfTestFromApp() {
        final android.content.Context c = getApplicationContext();
        try {
            String raw = com.meridian.core.data.FamilyDataProvider.read(c, "selftest", "ask");
            if (raw == null || raw.isEmpty()) return;
            com.meridian.core.data.FamilyDataProvider.write(c, "selftest", "ask", "");
            final JSONObject a = new JSONObject(raw); final String id = a.optString("id"), scope = a.optString("scope", "").trim();
            if (Math.abs(System.currentTimeMillis() - a.optLong("at")) > 120_000) return;
            if (com.meridian.core.setup.SelfTestRun.running()) { selfTestAnswer(c, id, false, "Self-Test is already running."); return; }
            if (scope.length() > 120 || !meridian.update.setup.SelfTest.isValidScope(scope)) { selfTestAnswer(c, id, false, "Core has no Self-Test part of that name."); return; }
            selfTestDialog(a.optString("size", "quick"), scope, yes -> selfTestAnswer(c, id, yes, yes ? "" : "You chose not to start it."));
        } catch (Exception e) { Log.w("front.core", "an app's Self-Test request was not read", e); }
    }
    private static void selfTestAnswer(android.content.Context c, String id, boolean ok, String why) {
        try { com.meridian.core.data.FamilyDataProvider.write(c, "selftest", "answer", new JSONObject().put("id", id).put("ok", ok).put("why", why).put("at", System.currentTimeMillis()).toString()); }
        catch (Exception e) { Log.w("front.core", "the Self-Test answer was not written", e); }
    }
    private boolean selfTestStart(meridian.update.setup.SelfTest.Size size) { return selfTestStart(size, null); }
    private boolean selfTestStart(meridian.update.setup.SelfTest.Size size, String scope) {
        meridian.update.setup.SelfTest.Size actual = size == null ? meridian.update.setup.SelfTest.Size.QUICK : size;
        boolean started = com.meridian.core.setup.SelfTestRun.start(this, actual, scope);
        String label = actual.name().toLowerCase(java.util.Locale.ROOT) + (scope != null && !scope.trim().isEmpty() ? ", " + scope.trim() : "");
        final String msg = started ? "Self-Test (" + label + ") started." : "Self-Test is already running.";
        runOnUiThread(() -> android.widget.Toast.makeText(this, msg, android.widget.Toast.LENGTH_LONG).show());
        return started;
    }

    /* Lifecycle callbacks must not crash if the bounded maintenance lane is already full. */
    private void queueMaintenance() {
        try {
            maintenance.execute(() -> Maintenance.keepSearch(getApplicationContext()));
        } catch (RejectedExecutionException full) {
            android.util.Log.w("front.core", "maintenance check already queued; skipping this lifecycle duplicate");
        }
    }

    /** an icon shortcut or the Aurora tile while Core is open (singleTask) */
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); if (opener != null) opener.from(i); selfTestAsk(i); linkedBack(i); }

    /* ---- Connect Termux, one tap (the family's one flow; the apps' shell does the same with their own bridge): Core may
       run commands in Termux (Android asks once), the family's one line goes to the clipboard and Termux opens. The owner
       taps, Paste, Enter: the line turns on allow-external-apps and opens Core again with meridian_linked, and Core checks
       the link and goes on with Setup by itself. Android lets no app set allow-external-apps for Termux, so this one
       paste is the least it can be. */
    static final String RUN_COMMAND = "com.termux.permission.RUN_COMMAND";
    private boolean linkAfterPermission;
    private long askedAt;
    /** Android's own question; when Android no longer shows it, its page for Core opens (onRequestPermissionsResult) */
    private void askFor(String permission, int code) { askedAt = android.os.SystemClock.elapsedRealtime(); requestPermissions(new String[] { permission }, code); }
    String linkTermux() {
        try { getPackageManager().getPackageInfo("com.termux", 0); }
        catch (Exception missing) { return "{\"ok\":false,\"why\":\"Termux is not installed: tap Set up Termux first.\"}"; }
        runOnUiThread(() -> {
            if (checkSelfPermission(RUN_COMMAND) != android.content.pm.PackageManager.PERMISSION_GRANTED) { linkAfterPermission = true; askFor(RUN_COMMAND, 42); return; }
            handToTermux();
        });
        return "{\"ok\":true}";
    }
    private void handToTermux() {
        try {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(android.content.ClipData.newPlainText("Meridian", com.meridian.core.setup.MeridianSetup.linkLine(this)));
            android.widget.Toast.makeText(this, "Copied. In Termux: tap the screen, Paste, Enter. Termux brings you back to Core.", android.widget.Toast.LENGTH_LONG).show();
            Intent t = getPackageManager().getLaunchIntentForPackage("com.termux");
            if (t != null) startActivity(t.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception e) { Log.w("core.termux", "could not hand the line to Termux", e); }
    }
    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        boolean no = results.length > 0 && results[0] != android.content.pm.PackageManager.PERMISSION_GRANTED;
        /* refused twice before: Android answers no at once and shows nothing, so a tap did nothing at all. Its own page for Core
           is where the owner can still allow it */
        if (no && android.os.SystemClock.elapsedRealtime() - askedAt < 600) {
            linkAfterPermission = false;
            android.widget.Toast.makeText(this, "Android does not ask again: tap Permissions here and allow it.", android.widget.Toast.LENGTH_LONG).show();
            try { startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.fromParts("package", getPackageName(), null))); }
            catch (android.content.ActivityNotFoundException e) { android.util.Log.w("MeridianCore", "Android's page for Core did not open", e); }
            return;
        }
        if (code == 42 && linkAfterPermission) { linkAfterPermission = false; handToTermux(); }
    }
    /* Termux ran the line and opened Core again: check the link and go on with Setup, and tell the page */
    private void linkedBack(Intent i) {
        if (i == null || !i.getBooleanExtra("meridian_linked", false)) return;
        i.removeExtra("meridian_linked");
        com.meridian.core.setup.MeridianSetup.tick(getApplicationContext(), false);
        WebView current = web;
        if (current != null) runOnUiThread(() -> { if (web == current) current.evaluateJavascript("window.coreTermuxLinked&&coreTermuxLinked()", null); });
    }

    /* a page not on screen draws nothing: its lights, graphs and timers stop (a game in front, the screen off) */
    @Override protected void onPause() {
        if (rest != null) rest.paused();
        if (notice != null) notice.shown(false);
        com.meridian.port.TermuxInstall.resumed(this, false);
        if (web != null) { web.onPause(); web.pauseTimers(); }
        super.onPause();
    }

    @Override protected void onStop() {
        if (confirm != null) confirm.clear();
        com.meridian.port.NearTermux.screen(this, false);
        super.onStop();
    }

    @Override protected void onResume() {
        super.onResume();
        com.meridian.port.NearTermux.screen(this, true);   /* a model that starts now gets the phone's fast cores */
        if (web != null) { web.onResume(); web.resumeTimers(); }
        if (notice != null) notice.shown(true);
        if (rest != null) rest.resumed();
        if (web != null) SystemBars.attach(this, web);
        queueMaintenance();   /* at most every 5 minutes, by its own rule */
        selfTestFromApp();
        queueAuroraResume();   /* Core is in front: bring Aurora's ears back if she was listening before */
        com.meridian.port.TermuxInstall.resumed(this, true);   /* Android's waiting install screen opens again when it must */
    }

    private void queueAuroraResume() {
        try {
            auroraState.execute(() -> {
                try { com.meridian.core.auralis.Auralis.handle(getApplicationContext(), "resume", "{}", "core"); }
                catch (Throwable failure) { Log.w("front.core", "Aurora ear recovery on resume failed", failure); }
            });
        } catch (RejectedExecutionException full) {
            Log.w("front.core", "Aurora ear recovery was deferred because Core's Aurora lane is full", full);
        }
    }

    private void reconcileHardOfflineOff() {
        try {
            work.execute(() -> {
                try { com.meridian.core.settings.SettingsApi.setHardOffline(getApplicationContext(), false); }
                catch (Throwable failure) { Log.w("core.vpn", "could not reconcile the inactive VPN state", failure); }
            });
        } catch (RejectedExecutionException full) {
            Log.w("core.vpn", "VPN state reconciliation was deferred because Core's page worker is full", full);
        }
    }

    private void requestHardVpn() {
        if (hardVpnPending || isFinishing() || isDestroyed()) return;
        try {
            Intent consent = android.net.VpnService.prepare(this);
            if (consent == null) { startHardVpn(); return; }
            hardVpnPending = true;
            startActivityForResult(consent, REQUEST_HARD_VPN);
        } catch (Throwable t) {
            hardVpnPending = false;
            reconcileHardOfflineOff();
            notifyHardVpn(false, "Android could not open VPN consent: " + String.valueOf(t.getMessage()));
        }
    }

    private void startHardVpn() {
        try {
            CoreVpn.start(getApplicationContext());
            notifyHardVpn(true, "VPN permission granted; waiting for Android to establish the tunnel.");
        } catch (Throwable t) {
            reconcileHardOfflineOff();
            notifyHardVpn(false, "The hard-offline service could not start: " + String.valueOf(t.getMessage()));
        }
    }

    private void notifyHardVpn(boolean requested, String detail) {
        WebView current = web;
        if (current == null) return;
        String quoted = JSONObject.quote(detail == null ? "" : detail)
            .replace(String.valueOf((char) 0x2028), "\\u2028")
            .replace(String.valueOf((char) 0x2029), "\\u2029");
        String script = "window.coreHardVpnChanged&&coreHardVpnChanged(" + requested + "," + quoted + ")";
        runOnUiThread(() -> { if (web == current) current.evaluateJavascript(script, null); });
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_HARD_VPN) return;
        hardVpnPending = false;
        if (resultCode == RESULT_OK) startHardVpn();
        else {
            reconcileHardOfflineOff();
            notifyHardVpn(false, "Android VPN permission was not granted; hard offline remains off.");
        }
    }

    @Override public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has && web != null) SystemBars.attach(this, web);
    }

    /* only the app in front works; Core's services go on without this screen */
    private meridian.front.shell.Rest rest;
    /** what this screen is in the middle of ("" when nothing): a job of one of its lanes, or an engine another app is asked for */
    private String working() {
        for (ExecutorService e : new ExecutorService[] { work, asks, maintenance, healthState, elevationState, setupState, portState, knowledgeState, packState, auroraState, rosterState })
            if (((ThreadPoolExecutor) e).getActiveCount() > 0) return "Core is still working for its page";
        return pairingListener != null && PairNotify.listener == pairingListener ? "the link to Android is being made" : "";
    }

    @Override protected void onDestroy() {
        if (rest != null) rest.close();
        if (confirm != null) confirm.clear();
        if (PairNotify.listener == pairingListener) PairNotify.listener = null;
        pairingListener = null;
        work.shutdownNow();
        asks.shutdownNow();
        maintenance.shutdownNow();
        healthState.shutdownNow();
        elevationState.shutdownNow();
        setupState.shutdownNow();
        portState.shutdownNow();
        knowledgeState.shutdownNow();
        packState.shutdownNow();
        auroraState.shutdownNow();
        rosterState.shutdownNow();
        if (notice != null) notice.close();
        WebView doomed = web;
        web = null; /* callbacks posted after this point must not target the old renderer */
        if (doomed != null) {
            doomed.stopLoading();
            android.view.ViewParent parent = doomed.getParent();
            if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(doomed);
            doomed.destroy();
        }
        super.onDestroy();
    }

    /* Back goes to the page first, as in the other four apps: what lies on top closes, then one page back, then Core goes to
       the back. Android 13+: BackGesture calls it while the page has somewhere to go; before 13: onBackPressed. Until 4.0.8
       Core never told its page, so Back left Core with every window still open */
    void pageBack() {
        if (web == null) { moveTaskToBack(true); return; }
        meridian.front.shell.BackGesture.page(web, () -> web != null, () -> moveTaskToBack(true));
    }
    @Override public void onBackPressed() { pageBack(); }

    static String json(Object o) {
        if (o instanceof JSONObject) return o.toString();
        if (o instanceof Map) return new JSONObject((Map<?, ?>) o).toString();
        if (o instanceof String) { try { return new JSONObject().put("ok", true).put("note", o).toString(); } catch (Exception e) { return "{\"ok\":true}"; } }
        return "{\"ok\":true}";
    }
    static String no(String why) { try { return new JSONObject().put("ok", false).put("why", why).toString(); } catch (Exception e) { return "{\"ok\":false}"; } }

    /** The bridge's rules (every method, its arguments and whether it asks) are NativeConfirm.coreBridge's, in front/shell:
     *  one authoritative place, tested on the JVM. This layer only enforces its verdict, before answer() reads anything. */
    static NativeConfirm.Verdict bridgeVerdict(String method, String argsJson) { return NativeConfirm.coreBridge(method, argsJson); }

    static boolean validBridgeArgs(String argsJson) {
        return argsJson == null || argsJson.isEmpty() || argsJson.length() <= MAX_BRIDGE_ARGS_CHARS;
    }

    static boolean validBridgeCallback(String cb) {
        return cb != null && cb.length() > 0 && cb.length() <= MAX_BRIDGE_CALLBACK_CHARS
            && cb.matches("[A-Za-z0-9_]+");
    }

    String answer(String method, String argsJson) {
        NativeConfirm.Verdict verdict = bridgeVerdict(method, argsJson);   /* the schema again: answer() never reads an unchecked argument */
        if (verdict.decision == NativeConfirm.Decision.DENY) return no(verdict.why);
        if (!validBridgeArgs(argsJson)) return no("bridge arguments are too large");
        final android.content.Context c = getApplicationContext();
        try {
            JSONObject a = argsJson == null || argsJson.isEmpty() ? new JSONObject() : new JSONObject(argsJson);
            switch (method == null ? "" : method) {
                case "health.state": return Maintenance.state(c).toString();
                case "gov.state": return meridian.kernel.json.Json.json(com.meridian.core.mem.CoreGovernor.state(c));
                case "heat.state": com.meridian.core.mem.CoreGovernor.state(c); return meridian.kernel.json.Json.json(com.meridian.core.mem.CoreGovernor.heat().state(System.currentTimeMillis()));
                case "heat.set": return HeatSet.apply(c, a);
                case "board.state": return meridian.kernel.json.Json.json(com.meridian.core.pulse.CoreBoard.state(c, a.optString("owner", "").isEmpty() ? null : a.optString("owner"), a.optBoolean("force", false)));
                case "health.repair": return Maintenance.repair(c, a.optString("id"), "owner").toString();
                case "health.evidence": return Maintenance.evidence(c, a.optString("id")).toString();
                case "health.leave": Maintenance.leave(c, a.optString("id")); return "{\"ok\":true}";
                case "health.mode": Maintenance.setMode(c, a.optString("mode")); return "{\"ok\":true}";
                case "roster": return Maintenance.roster(c).toString();
                case "setup.state": return MeridianSetup.stateJson(c).toString();
                case "setup.check": return MeridianSetup.check(c).toString();
                case "termux.connect": return MeridianSetup.connectionCheck(c).toString();
                case "setup.removeOld": return MeridianSetup.removeOld(c, a.optString("path")).toString();
                case "setup.permit": runOnUiThread(() -> askFor(RUN_COMMAND, 41)); return "{\"ok\":true}";
                case "setup.run": MeridianSetup.tick(c, false); return MeridianSetup.stateJson(c).toString();
                case "setup.mobile": MeridianSetup.tick(c, true); return MeridianSetup.stateJson(c).toString();
                case "setup.answer": MeridianSetup.answer(c, a.optString("id"), a.optBoolean("yes", true)); return "{\"ok\":true}";
                case "setup.tools": return MeridianSetup.installTools(c).toString();
                case "setup.all": return MeridianSetup.installAll(c).toString();
                /* one tap: Termux and Termux:API from their GitHub releases, checked, through Android's installer (update/setup TermuxInstall) */
                case "termux.install": return com.meridian.port.TermuxInstall.start(c);
                case "termux.install.state": return com.meridian.port.TermuxInstall.state(c);
                case "termux.link": return linkTermux();
                case "termux.install.reopen": return com.meridian.port.TermuxInstall.reopen(CoreActivity.this);
                case "termux.install.remove": return com.meridian.port.TermuxInstall.remove(c, a.optString("pkg"));
                case "diagnostics.run": return MeridianSetup.diagnostics(c).toString();
                case "selftest.state": return com.meridian.core.setup.SelfTestRun.state(c).toString();
                case "selftest.page": return com.meridian.core.setup.SelfTestRun.page(a);
                case "selftest.stop": {
                    boolean wasRunning = com.meridian.core.setup.SelfTestRun.stop(c);
                    return com.meridian.core.setup.SelfTestRun.state(c).put("stopped", wasRunning).toString();
                }
                case "selftest.start": {
                    String scope = a.optString("scope", "");
                    if (!meridian.update.setup.SelfTest.isValidScope(scope)) return no("unknown self-test scope: " + scope);
                    boolean started = selfTestStart(meridian.update.setup.SelfTest.Size.of(a.optString("size", "quick")), scope);
                    return com.meridian.core.setup.SelfTestRun.state(c).put("started", started).put("alreadyRunning", !started).toString();
                }
                case "care.last": return Caretaker.last(c);
                case "care.run": return json(Caretaker.run(c, false, true));
                case "learn.state": return new JSONObject().put("lastAt", LearnExport.lastAt(c)).put("waiting", LearnExport.waiting(c)).toString();
                case "learn.run": return json(LearnExport.run(c));
                case "survival": return json(Survival.publish(c));
                case "net.probe": return json(CoreVpn.probe());
                case "online.status": case "online.watch": case "online.trip": case "online.answer": case "online.on": case "online.off": case "online.allow": case "online.refuse": case "online.revoke": return com.meridian.core.online.OnlineApi.page(method, a.toString());
                case "net.hard.state": {
                    boolean running = CoreVpn.running();
                    return new JSONObject().put("ok", true).put("running", running)
                        .put("consentGranted", android.net.VpnService.prepare(this) == null)
                        .put("stored", com.meridian.core.settings.SettingsApi.state(c).netHard).toString();
                }
                case "net.hard.enable": runOnUiThread(() -> requestHardVpn()); return new JSONObject().put("ok", true).put("pending", true).toString();
                case "net.hard.disable": runOnUiThread(() -> {
                    CoreVpn.stop(c);
                    notifyHardVpn(false, "Stopping hard offline.");
                }); return new JSONObject().put("ok", true).put("pending", true).toString();
                /* what Google may do (core/google): GleGoo only asks, the rules are changed here */
                case "google.state": return com.meridian.core.google.GoogleDoor.stateJson(c, 60);
                case "google.kept": return com.meridian.core.google.GoogleDoor.keptJson(c, a.optString("op", "list"), a.optString("id"));
                case "google.rule": { String why = com.meridian.core.google.GoogleDoor.rule(c, a.optString("service"), a.optString("rule")); return why == null ? com.meridian.core.google.GoogleDoor.stateJson(c, 60) : no(why); }
                /* the platform profile (hardware/platform via core/work PlatformKeeper): read is quick, build runs on the worker */
                case "platform.profile": { String pr = com.meridian.core.work.PlatformKeeper.profile(c); return pr != null ? pr : no("Core has not built the profile yet"); }
                case "platform.ensure": return com.meridian.core.work.PlatformKeeper.ensure(c, false);
                case "platform.rebuild": return com.meridian.core.work.PlatformKeeper.ensure(c, true);
                /* the model ports (Boot tab): what they are and whether they answer; in Termux, what runs there; start through the wake job, stop */
                case "ports.state": return com.meridian.core.work.CorePorts.state(c);
                case "ports.deep": return com.meridian.core.work.CorePorts.deep(c);
                case "ports.start": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.start(c, pt); }
                case "ports.stop": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.stop(c, pt); }
                case "ports.result": return com.meridian.core.work.CorePorts.result(c, a.optString("id"));
                /* Aurora's Turbo: every core, every layer on the GPU, the largest context the Fit allows; Core restarts her port */
                case "ask.run": {   /* the same desk as the apps' (bus/ports AskDesk), with Core as the app that asks */
                    final String ask = a.optString("id"); ASKS.add(ask);
                    try { return com.meridian.core.data.AskLine.answer("core", a.optString("body"), () -> !ASKS.contains(ask) || closing()); } finally { ASKS.remove(ask); }
                }
                case "ask.stop": ASKS.remove(a.optString("id")); return "{\"ok\":true}";
                case "turbo": return com.meridian.core.work.CorePorts.turbo(c, a.optString("job"), a.optBoolean("on"));
                case "ports.fetch": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.fetch(c, pt); }
                /* any model on any port, every change undoable from here (engine/port-preset change.sh, model-catalog models.sh) */
                case "ports.models": return com.meridian.core.work.CorePorts.models(c);
                case "ports.catalog": return com.meridian.core.work.CorePorts.catalog(c);
                case "ports.progress": return com.meridian.core.work.CorePorts.progress();
                case "search.state": return com.meridian.core.work.CorePorts.search(c);
                case "ports.change": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.change(c, pt, a.optString("key"), a.optString("value")); }
                case "ports.undo": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.undo(c, pt); }
                case "ports.shipped": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.shipped(c, pt); }
                case "ports.compare": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.compare(c, pt); }
                case "ports.cores": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.cores(c, pt); }
                case "ports.get": { int pt = a.optInt("port"); if (pt < 1024 || pt > 65535) return no("which port?"); return com.meridian.core.work.CorePorts.get(c, pt, a.optString("id"), a.optString("link")); }
                case "ports.files": return com.meridian.core.work.CorePorts.files(c, a.optString("op"), a.optString("name"));
                case "ports.fit": return com.meridian.core.work.CorePorts.fit(c, a.optString("op"));
                case "ports.browse": {
                    android.net.Uri u = android.net.Uri.parse(a.optString("url"));
                    if (!"https".equals(u.getScheme()) || u.getUserInfo() != null || !"huggingface.co".equals(u.getHost())) return no("only huggingface.co");
                    final android.net.Uri open = u;
                    runOnUiThread(() -> { try { startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, open).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Throwable ignored) { android.util.Log.w("front.core", "the screen did not open", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } });
                    return new JSONObject().put("ok", true).put("note", "opened Hugging Face").toString();
                }
                case "mode.list": {
                    com.meridian.core.elevation.ElevationResult result =
                        com.meridian.core.elevation.Elevation.get(c).runOp("com.meridian.core", method, new String[0]);
                    if (!result.isOk()) return new JSONObject().put("ok", false).put("why", result.stderr).toString();
                    org.json.JSONArray apps = new org.json.JSONArray();
                    for (String line : result.stdout.split("\\n")) {
                        if (!line.startsWith("MSG|")) continue;
                        String pkg = line.substring(4).trim();
                        if (!pkg.matches("[A-Za-z][A-Za-z0-9_]*(\\\\.[A-Za-z0-9_]+)+")) continue;
                        try {
                            android.content.pm.ApplicationInfo ai = c.getPackageManager().getApplicationInfo(pkg, 0);
                            CharSequence label = c.getPackageManager().getApplicationLabel(ai);
                            apps.put(new JSONObject().put("pkg", pkg).put("label", label == null ? pkg : label.toString()));
                        } catch (Exception ignored) { android.util.Log.w("front.core", "messaging app label was unavailable", ignored); }
                    }
                    return new JSONObject().put("ok", true).put("apps", apps).toString();
                }
                case "family.look": {   /* the look all five apps share: read it, or change the moving light for all of them */
                    com.meridian.core.settings.FamilyPrefs fp = new com.meridian.core.settings.FamilyPrefs(c);
                    if (a.has("lights")) fp.put(new JSONObject().put("lights", "off".equals(a.optString("lights")) ? "off" : "on").toString(), System.currentTimeMillis());
                    return new JSONObject().put("ok", true).put("lights", new JSONObject(fp.json()).optString("lights", "on")).toString();
                }
                case "mode.auto": {   /* by itself whenever Meridian is used: read it, or set it with on */
                    if (a.has("on")) OnlyMeridian.byItself(c, a.optBoolean("on"), a.has("messaging") ? a.optString("messaging", "") : null);
                    return new JSONObject().put("ok", true).put("on", OnlyMeridian.byItself(c)).put("last", OnlyMeridian.last()).toString();
                }
                case "mode.state":
                case "mode.apply":
                case "mode.restore": {
                    String op = method;
                    String[] args = "mode.apply".equals(op) ? new String[] { a.optString("messaging", "") } : new String[0];
                    com.meridian.core.elevation.ElevationResult result =
                        com.meridian.core.elevation.Elevation.get(c).runOp("com.meridian.core", op, args);
                    return new JSONObject().put("ok", result.isOk()).put("out", result.stdout)
                        .put("why", result.stderr).put("code", result.exitCode).toString();
                }
                /* the live readings, leased like an app's (tlm.phone) */
                case "tlm.phone": { String ph = com.meridian.core.work.CoreReadings.phone(c); return ph != null ? ph : no("no reading yet"); }
                /* wireless debugging (phone/elevation): what the shell-level profile and the live readings need */
                case "elev.state": {
                    com.meridian.core.elevation.Elevation e = com.meridian.core.elevation.Elevation.get(c);
                    int st = e.liveState();
                    String mode = e.mode();   /* phone/elevation HelperMode: chosen once when Core starts */
                    return new JSONObject().put("ok", true).put("state", st).put("paired", e.paired()).put("usb", e.usbOpen()).put("link", e.linkOpen()).put("endpoint", e.endpoint() == null ? "" : e.endpoint())
                        .put("mode", mode == null ? "checking" : mode)
                        .put("words", st == 2 ? ("root".equals(mode) ? "running: Core reads with root rights (uid 0)" : "running: Core reads with shell rights") : st == 1 ? "connected" : st == 0 ? "paired, not connected" : st == -2 ? "not supported on this phone" : "not paired").toString();
                }
                /* Pair: Settings at Wireless debugging, and the six digits typed into Core's notification (PairNotify): a code
                   typed in this page cannot work, Android closes "Pair with device" as soon as Core comes to the front */
                case "elev.pairStart": {
                    if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        runOnUiThread(() -> askFor(android.Manifest.permission.POST_NOTIFICATIONS, 41));
                        return no("Allow Meridian Core's notifications first: the pairing code is typed there. Then tap Pair again.");
                    }
                    PairNotify.Listener listener = (ok, d) -> runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.corePaired&&corePaired(" + ok + "," + JSONObject.quote(d) + ")", null); });
                    pairingListener = listener;
                    PairNotify.listener = listener;
                    String why = PairNotify.start(c);
                    /* Keep the callback if Settings could not be opened: the owner can open it manually and still reply. */
                    return why.isEmpty() ? "{\"ok\":true}" : no(why);
                }
                case "elev.reconnect": com.meridian.core.elevation.Elevation.get(c).reconnect(); return "{\"ok\":true}";
                /* Connect over USB debugging: adb in TCP mode ("adb tcpip 5555", run once from a computer over USB); Core connects to
                   127.0.0.1:5555 with its own key, no Wi-Fi and no pairing code. Android asks "Allow USB debugging?" the first time. */
                case "elev.usb": {
                    com.meridian.core.elevation.Elevation.get(c).connectUsb();
                    return new JSONObject().put("ok", true).put("note", com.meridian.core.elevation.Elevation.USB_WAIT).toString();
                }
                /* Aurora (voice/aurora Auralis): Core's page asks as Core; "permit" asks Android for the microphone */
                case "aurora.state": return com.meridian.core.auralis.Auralis.handle(c, "state", "{}", "core").toString();
                case "aurora": {
                    String op = a.optString("op");
                    if ("permit".equals(op)) { runOnUiThread(() -> askFor(android.Manifest.permission.RECORD_AUDIO, 45)); return "{\"ok\":true}"; }
                    JSONObject args = a.optJSONObject("args");
                    return com.meridian.core.auralis.Auralis.handle(c, op, args == null ? "{}" : args.toString(), "core").toString();
                }
                /* what the family shares with Aurora, for Core's own page: the owner's name, her talk, Chat's last turns, and the
                   record of a model answer Core's page asked for (NativeConfirm names each) */
                case "kv.get": case "kv.put": {
                    android.os.Bundle x = new android.os.Bundle(); x.putString("k", a.optString("k"));
                    if ("kv.put".equals(method)) x.putString("v", a.optString("v"));
                    android.os.Bundle r = com.meridian.core.data.FamilyDataProvider.own(c, method.substring(3), a.optString("ns"), x);
                    String v = r == null ? null : r.getString("v");
                    return "kv.get".equals(method) ? (v == null ? "" : v) : r != null && r.getString("err") == null ? "1" : "0";
                }
                /* a model's answer or which model would give it, for Aurora on Core's own page: a job, never an address */
                case "model.start": return com.meridian.core.work.CorePorts.model(c, a.optString("id"), a.optString("job"), a.optString("path"), a.optString("body"), a.optString("pick"), a.optBoolean("route"), a.optString("text"));
                case "model.stop": return com.meridian.core.work.CorePorts.stopModel(c, a.optString("id"));
                /* the suite's theme (prm.theme): Core's page is its only publisher (front/theme meridian-theme.js publishes through data.pub) */
                /* J10 the wallpaper's accent (Android 12+'s dynamic colour), for Theme Studio's "From my wallpaper" */
                case "wallpaper.colour": {
                    if (android.os.Build.VERSION.SDK_INT < 31) return new JSONObject().put("ok", false).put("why", "Wallpaper colours need Android 12 or newer.").toString();
                    int col = c.getColor(android.R.color.system_accent1_500);
                    return new JSONObject().put("ok", true).put("hex", String.format(java.util.Locale.ROOT, "#%06x", col & 0xFFFFFF)).toString();
                }
                case "theme.current": { String th = com.meridian.core.data.FamilyDataProvider.portData(c, "prm.theme", null); return th == null ? "null" : th; }
                case "data.pub": {
                    if (!"prm.theme".equals(a.optString("port"))) return no("Core's page publishes only the theme here");
                    String v = a.optString("v");
                    if (v.length() > 65536) return no("the theme is too large");
                    new JSONObject(v);
                    android.os.Bundle r = com.meridian.core.data.FamilyDataProvider.publish(c, "prm.theme", v);
                    return r != null && r.getString("err") != null ? no(r.getString("err")) : "{\"ok\":true}";
                }
                /* what Core knows: the Mind (records by kind and trust, what upkeep would find) and the fix library */
                case "knowledge.state": {
                    meridian.library.mind.Mind md = com.meridian.core.mind.MindApi.mind(c);
                    JSONObject o = new JSONObject().put("ok", true).put("mind", new JSONObject(md.stats())).put("trust", new JSONObject(md.trusts())).put("look", new JSONObject(md.look()));
                    try { o.put("fixes", new JSONObject(com.meridian.core.fixes.LibApi.lib(c).stats())); } catch (Throwable t) { o.put("fixes", new JSONObject().put("ok", false).put("why", String.valueOf(t.getMessage()))); }
                    return o.toString();
                }
                /* what the Mind has learned, newest first, a page at a time (the Knowledge page's list) */
                case "knowledge.learned":
                    return new JSONObject(com.meridian.core.mind.MindApi.mind(c).learned(a.optString("kind", ""), a.optLong("offset", 0L), a.optLong("limit", 8L))).toString();
                /* all of it as one Markdown file in Download/Meridian (the same file each time, replaced) */
                case "knowledge.export": {
                    String when = new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.ROOT).format(new java.util.Date());
                    String md = com.meridian.core.mind.MindApi.mind(c).learnedMarkdown(when);
                    if (!com.meridian.core.setup.SetupReporter.exportToDownloads(c, "meridian-learned.md", md)) return no("Android did not write Download/Meridian/meridian-learned.md");
                    return new JSONObject().put("ok", true).put("file", "Download/Meridian/meridian-learned.md").put("bytes", md.length()).toString();
                }
                /* the one pack every app reads (library/pack). The page's browser is meridian-knowledge.js, the same one Chat uses. */
                case "mirror.index": return MirrorApi.index();
                case "knowledge.pack": return MirrorApi.section("pack");
                /* the engineering playbooks Parallel keeps in the Mind (kind skill, pb-), and the owner's check: Parallel runs the drills */
                case "playbooks.state": {
                    org.json.JSONArray arr = new org.json.JSONArray();
                    for (java.util.Map<String, Object> r : com.meridian.core.mind.MindApi.mind(c).docs("skill", "pb-"))
                        arr.put(new JSONObject().put("id", r.get("id")).put("title", r.get("title")).put("trust", r.get("trust")));
                    return new JSONObject().put("ok", true).put("playbooks", arr).toString();
                }
                case "playbooks.check": {
                    android.os.Bundle x = new android.os.Bundle();
                    x.putString("v", new JSONObject().put("kind", "playbook-check").put("from", "core").put("wake", true).put("ts", System.currentTimeMillis()).toString());
                    android.os.Bundle r = com.meridian.core.data.FamilyDataProvider.handle(c, "send", "port.cmd.parallel", x);
                    return r != null && r.getString("err") != null ? no(r.getString("err")) : "{\"ok\":true,\"note\":\"sent to Parallel\"}";
                }
                case "core.info": {
                    PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
                    long versionCode = android.os.Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
                    return new JSONObject().put("version", p.versionName).put("code", versionCode).put("package", getPackageName())
                        .put("upMs", SystemClock.elapsedRealtime() - android.os.Process.getStartElapsedRealtime()).put("memory", MemoryGovernor.describe()).put("battery", BatteryTemp.read(c)).put("wireErrors", new org.json.JSONArray(CoreApp.WIRE_ERRORS)).toString();
                }
                default: return no("Core has no method " + method);
            }
        } catch (Throwable t) { return no(String.valueOf(t.getMessage())); }
    }

    private boolean closing() { return isFinishing() || isDestroyed(); }

    static boolean isLong(String m) { return "setup.mobile".equals(m) || "ports.cores".equals(m) || "ports.compare".equals(m) || "ask.run".equals(m) || "heat.state".equals(m) || "heat.set".equals(m) || "gov.state".equals(m) || "board.state".equals(m) || "mode.state".equals(m) || "mode.list".equals(m) || "health.evidence".equals(m) || "mode.apply".equals(m) || "mode.auto".equals(m) || "mode.restore".equals(m) || "elev.state".equals(m) || "health.state".equals(m) || "health.repair".equals(m) || "care.run".equals(m) || "learn.run".equals(m) || "setup.run".equals(m) || "setup.check".equals(m) || "setup.removeOld".equals(m) || "diagnostics.run".equals(m) || "selftest.start".equals(m)
        || "termux.connect".equals(m) || "net.probe".equals(m) || "online.status".equals(m) || "online.trip".equals(m) || "online.watch".equals(m) || "online.answer".equals(m) || "online.on".equals(m) || "online.off".equals(m) || "online.allow".equals(m) || "online.refuse".equals(m) || "online.revoke".equals(m) || "ports.state".equals(m) || "platform.ensure".equals(m) || "platform.rebuild".equals(m) || "ports.deep".equals(m) || "ports.stop".equals(m) || "ports.fetch".equals(m) || "ports.models".equals(m) || "ports.change".equals(m) || "ports.undo".equals(m) || "ports.shipped".equals(m) || "ports.get".equals(m) || "ports.files".equals(m) || "search.state".equals(m) || "ports.fit".equals(m) || "knowledge.state".equals(m) || "playbooks.state".equals(m) || "aurora.state".equals(m) || "roster".equals(m) || "knowledge.pack".equals(m); }

    private final class Bridge {
        private void deliver(final String cb, final String out) {
            runOnUiThread(() -> {
                if (web == null) return;
                /* JSONObject.quote makes it a safe JS string (quotes, backslashes, newlines, U+2028/9). */
                String q = JSONObject.quote(out).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
                web.evaluateJavascript("window['" + cb + "'] && window['" + cb + "'](" + q + ")", null);
            });
        }

        /** the call the owner allowed, null when not. Setup on mobile data: his answer picks the network (setup.mobile: now; setup.run:
         *  it does what needs no download and waits for Wi-Fi) */
        private String allowed(String method, String argsJson) {
            if (confirm == null) return null;
            if ("setup.run".equals(method) || "setup.mobile".equals(method)) {
                String cost = MeridianSetup.mobileAsk(CoreActivity.this);
                if (cost != null) switch (confirm.passCoreOnMobile(method, argsJson, cost)) {
                    case YES: case YES_WINDOW: return "setup.mobile";
                    case WAIT: return "setup.run";
                    default: return null;
                }
            }
            String what = com.meridian.core.online.OnlineApi.asks(method, argsJson);
            if (what == null || what.isEmpty())
                if ("setup.tools".equals(method) || "setup.all".equals(method) || ("setup.answer".equals(method) && !argsJson.contains("\"yes\":false"))) {
                    String note = MeridianSetup.mobileNote(CoreActivity.this);
                    if (!note.isEmpty()) { String given = NativeConfirm.values(argsJson); what = given.isEmpty() ? note : given + "\n\n" + note; }
                }
            return confirm.passCore(method, argsJson, what) ? method : null;
        }

        @JavascriptInterface public String call(String method, String argsJson) {
            if (closing()) return no("Core is closing");
            NativeConfirm.Verdict v = bridgeVerdict(method, argsJson);
            if (v.decision == NativeConfirm.Decision.DENY) return no(v.why);
            if (isLong(method)) return no(method + " runs with start");
            String go = allowed(method, argsJson);
            return go == null ? no("cancelled") : answer(go, argsJson);
        }

        @JavascriptInterface public void start(final String method, final String argsJson, final String cb) {
            if (closing()) return;
            if (!validBridgeCallback(cb)) return;
            NativeConfirm.Verdict v = bridgeVerdict(method, argsJson);
            if (v.decision == NativeConfirm.Decision.DENY) { deliver(cb, no(v.why)); return; }
            final String go = allowed(method, argsJson);
            if (go == null) { deliver(cb, no("cancelled")); return; }
            Runnable job = () -> {
                final String out = answer(go, argsJson);
                deliver(cb, out);
            };
            try {
                if ("setup.check".equals(method) || "setup.removeOld".equals(method)) setupState.execute(job);
                else if ("ask.run".equals(method)) asks.execute(job);
                else if ("ports.state".equals(method)) portState.execute(job);
                else if ("health.state".equals(method)) healthState.execute(job);
                else if ("elev.state".equals(method)) elevationState.execute(job);
                else if ("knowledge.pack".equals(method)) packState.execute(job);
                else if ("knowledge.state".equals(method) || "playbooks.state".equals(method)) knowledgeState.execute(job);
                else if ("aurora.state".equals(method)) auroraState.execute(job);
                else if ("roster".equals(method)) rosterState.execute(job);
                else work.execute(job);
            } catch (RejectedExecutionException rejected) {
                deliver(cb, no(closing() ? "Core is closing" : "Core is busy; try again."));
            }
        }
    }
}
