package com.meridian.shell;

import android.app.Activity;
import android.app.AlertDialog;
import android.widget.CheckBox;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.speech.tts.TextToSpeech;
import android.telephony.SignalStrength;
import android.telephony.TelephonyManager;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileReader;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.Arrays;
import java.util.List;
import meridian.fetch.page.PageFetches;
import meridian.hardware.battery.BatteryTemp;
import meridian.hardware.system.SysFiles;
import meridian.phone.apps.AppsBridge;
import meridian.phone.deviceactions.DeviceBridge;
import meridian.phone.files.FilesBridge;
import meridian.phone.termuxjobs.TermuxBridge;
import meridian.voice.ears.Ears;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * window.MeridianPhone for Parallel. Methods whose job already lives in a station call that station.
 * The native askNet is not here: the page's FamilyCloud.ask goes through MeridianCloud (Port.attach).
 * The android/hardware/biometrics stub is not shipped.
 */
public final class ParallelPhone {
    static final int SAVE_PDF = 0x1c85;
    private static final int MAX_PDF_JSON = 0x10000;
    final Activity act;
    final WebView web;
    final TermuxBridge termux;
    final FilesBridge files;
    final AppsBridge apps;
    final DeviceBridge device;
    final Ears ears;
    private final NativeConfirm confirm;
    private final PageFetches fetches;   /* fetch/fetch-page: reads off the page's thread, closed with it */
    /** the app's one native confirm; its shell clears the 10-minute allow when the app goes to the background */
    public NativeConfirm confirm() { return confirm; }
    volatile String pendingPdf;
    TextToSpeech tts;
    String voices = "[]";
    private int ttsGeneration;
    private boolean ttsReady;
    private String pendingSpeech = "";

    public ParallelPhone(Activity act, WebView web, TermuxBridge termux, FilesBridge files, Ears ears) {
        this.confirm = ConfirmDialog.on(act);
        this.fetches = new PageFetches(act, web);
        this.act = act; this.web = web; this.termux = termux; this.files = files; this.ears = ears;
        this.apps = new AppsBridge(act);
        this.device = new DeviceBridge(act, web);
    }

    public void result(int request, int result, Intent data) {
        if (files.result(request, result, data)) return;
        if (request != SAVE_PDF) return;
        final String raw;
        synchronized (this) { raw = pendingPdf; pendingPdf = null; }
        if (raw == null) return;
        if (result != Activity.RESULT_OK || data == null || data.getData() == null) {
            notifyPdfSaved("cancel");
            return;
        }
        final Uri uri = data.getData();
        new Thread(() -> {
            String state = "fail";
            try (java.io.OutputStream out = act.getContentResolver().openOutputStream(uri)) {
                if (out != null) {
                    out.write(pdf(raw));
                    out.flush();
                    state = "saved";
                }
            } catch (Exception e) { android.util.Log.w("front.parallel", "the PDF could not be saved", e); }
            notifyPdfSaved(state);
        }, "meridian-pdf").start();
    }

    /** Release Activity-owned services and pending document data when the shared WebView is destroyed. */
    public void destroyed() { fetches.close();
        act.runOnUiThread(() -> {
            ttsGeneration++;
            pendingSpeech = "";
            ttsReady = false;
            synchronized (this) { pendingPdf = null; }
            TextToSpeech old = tts;
            tts = null;
            if (old != null) {
                try { old.stop(); } catch (Exception e) { }
                try { old.shutdown(); } catch (Exception e) { }
            }
        });
    }

    private void notifyPdfSaved(String state) {
        final String value = JSONObject.quote(state);
        act.runOnUiThread(() -> {
            try { if (web != null) web.evaluateJavascript("window.onPdfSaved && window.onPdfSaved(" + value + ")", null); }
            catch (RuntimeException e) { android.util.Log.w("front.parallel", "the PDF result could not be shown", e); }
        });
    }


    @JavascriptInterface public String startJob(String cmd) {
        if (!confirm.pass(confirm.job(cmd), "Run in Termux?", cmd)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return termux.startJob(cmd);
    }
    @JavascriptInterface public String jobStatus() { return termux.jobStatus(); }
    @JavascriptInterface public String cancelJob() { return termux.cancelJob(); }
    @JavascriptInterface public String startOwnedJob(String owner, String cmd) {
        if (!confirm.pass(confirm.job(cmd), "Run in Termux?", cmd)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return termux.startOwnedJob(owner, cmd);
    }
    @JavascriptInterface public String jobStatusOwned(String owner, String id) { return termux.jobStatusOwned(owner, id); }
    @JavascriptInterface public String cancelOwnedJob(String owner, String id) { return termux.cancelOwnedJob(owner, id); }
    @JavascriptInterface public String termuxCheck() { return termux.termuxCheck(); }
    @JavascriptInterface public String termuxLinked() { return termux.termuxLinked(); }
    @JavascriptInterface public String askTermuxPermission() { return termux.askTermuxPermission(); }
    @JavascriptInterface public void openTermux() { termux.openTermux(); }
    @JavascriptInterface public String openInTermux(String cmd) {
        if (!confirm.ask("termux.open", "Open in Termux?", cmd)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return termux.openInTermux(cmd);
    }
    /* The Auto feed without Core (docs/history/reviews/APPS-REVIEW.md, "Parallel without Core"): the owner just tapped Start, and
       this asks natively whether its fixed Sandbox job shapes may run without a tap, for at most 10 hours or until it
       stops. A page can call it, but only the owner's Allow makes a grant; nothing the page passes can make one. */
    @JavascriptInterface public String beginRun() {
        String id = confirm.beginRun("Let the Auto feed run overnight?",
            "Its Sandbox jobs run without asking, for at most 10 hours or until you stop it. Anything else still asks.");
        return id.isEmpty() ? "{\"ok\":false,\"error\":\"cancelled\"}" : "{\"ok\":true}";
    }
    @JavascriptInterface public void endRun() { confirm.endRun(); }
    @JavascriptInterface public void markLinked() { termux.markLinked(); }
    @JavascriptInterface public String firstConnect(String setup, String note) { return termux.firstConnect(setup, note); }
    @JavascriptInterface public String linkLine() { return termux.linkLine(); }
    @JavascriptInterface public void termuxBattery() { termux.termuxBattery(); }
    @JavascriptInterface public String bond() { return termux.bond(); }

    @JavascriptInterface public String entries(String p) { return files.entries(p); }
    @JavascriptInterface public String makeDir(String p) {
        if (!NativeConfirm.ownPath(p) && !confirm.ask("file.write", "Create folder?", p)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return files.makeDir(p);
    }
    @JavascriptInterface public String readFile(String p) { return files.readFile(p); }
    @JavascriptInterface public String writeFile(String p, String text) {
        if (!NativeConfirm.ownPath(p) && !confirm.ask("file.write", "Write file?", p)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return files.writeFile(p, text);
    }
    @JavascriptInterface public String removePath(String p) {
        if (!NativeConfirm.ownPath(p) && !confirm.ask("file.write", "Remove path?", p)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return files.removePath(p);
    }
    @JavascriptInterface public String renamePath(String from, String to) {
        if ((!NativeConfirm.ownPath(from) || !NativeConfirm.ownPath(to)) && !confirm.ask("file.write", "Rename path?", from + " -> " + to)) return "{\"ok\":false,\"error\":\"cancelled\"}";
        return files.renamePath(from, to);
    }

    @JavascriptInterface public boolean appInstalled(String pkg) { return apps.appInstalled(pkg); }
    @JavascriptInterface public void open(String url) { apps.open(url); }
    @JavascriptInterface public void openApp(String pkg) { apps.openApp(pkg); }
    @JavascriptInterface public void openDeviceSettings(String which) { apps.openDeviceSettings(which); }

    @JavascriptInterface public void clip(String text) { device.clip(text); }
    @JavascriptInterface public void copy(String text) { device.clip(text); }
    @JavascriptInterface public void haptic() { device.haptic(); }
    @JavascriptInterface public void hapticKind(String kind) { device.haptic(kind); }
    @JavascriptInterface public void hideKeyboard() { device.hideKeyboard(); }
    @JavascriptInterface public void showKeyboard() { device.showKeyboard(); }

    @JavascriptInterface public void keepAwake(boolean on) {
        act.runOnUiThread(() -> {
            if (on) act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    @JavascriptInterface public String meshReadPage(String url) { return PageFetches.now(act, url); }
    @JavascriptInterface public void meshReadPageAsync(String id, String url) { fetches.page(id, url); }
    @JavascriptInterface public void cancelFetch(String id) { fetches.cancel(id); }
    @JavascriptInterface public void startMeshListen() { ears.start(); }
    @JavascriptInterface public void stopMeshListen() { ears.stop(); }

    @JavascriptInterface public String version() {
        try { return act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
    }
    @JavascriptInterface public String appId() { return act.getPackageName(); }

    @JavascriptInterface public String loadPlatforms() { return Platforms.load(act); }
    @JavascriptInterface public String savePlatforms(String raw) { return Platforms.save(act, raw); }

    @JavascriptInterface public String netEvidence() { return NetEvidence.poll(act); }

    @JavascriptInterface public String sysRead(String name) { return SysFiles.read(name); }
    @JavascriptInterface public int batteryTemp() { return BatteryTemp.read(act); }

    /** Deck.probe: cores is 0 in the old bytecode; memory is MemTotal and MemAvailable; zones are thermal_zone. */
    @JavascriptInterface public String probe() {
        try {
            long[] mem = meminfo();
            JSONObject o = new JSONObject();
            o.put("cores", 0);
            o.put("memTotal", mem[0]);
            o.put("memFree", mem[1]);
            o.put("zones", zones());
            return o.toString();
        } catch (Exception e) { return "{\"error\":\"probe\"}"; }
    }

    /** Deck.status: the short side in pixels, the density, and whether Termux:API is installed. */
    @JavascriptInterface public String status() {
        try {
            DisplayMetrics m = new DisplayMetrics();
            act.getWindowManager().getDefaultDisplay().getRealMetrics(m);
            boolean api = false;
            try { act.getPackageManager().getPackageInfo("com.termux.api", 0); api = true; } catch (Exception e) { }
            return new JSONObject().put("width", Math.min(m.widthPixels, m.heightPixels)).put("dpi", m.densityDpi).put("api", api).toString();
        } catch (Exception e) { return "{}"; }
    }

    @JavascriptInterface public String signalBars() {
        JSONObject o = new JSONObject();
        String kind = "none";
        int level = 0;
        try {
            ConnectivityManager cm = (ConnectivityManager) act.getSystemService("connectivity");
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities caps = (cm != null && n != null) ? cm.getNetworkCapabilities(n) : null;
            if (caps != null) {
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) kind = "wifi";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "cell";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "ethernet";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) kind = "vpn";
                if (Build.VERSION.SDK_INT >= 29) {
                    int sig = caps.getSignalStrength();
                    if (sig != Integer.MIN_VALUE) level = bars(sig);
                }
            }
            if ("wifi".equals(kind) && level == 0) {
                try {
                    WifiManager wm = (WifiManager) act.getApplicationContext().getSystemService("wifi");
                    if (wm != null && wm.getConnectionInfo() != null) {
                        int rssi = wm.getConnectionInfo().getRssi();
                        if (rssi >= -126 && rssi < 0) level = bars(rssi);
                    }
                } catch (Exception e) { }
            }
            if ("cell".equals(kind) && level == 0 && Build.VERSION.SDK_INT >= 28) {
                try {
                    TelephonyManager tm = (TelephonyManager) act.getSystemService("phone");
                    if (tm != null) {
                        SignalStrength ss = tm.getSignalStrength();
                        if (ss != null) level = Math.max(0, Math.min(4, ss.getLevel()));
                    }
                } catch (Exception e) { }
            }
            o.put("kind", kind); o.put("level", level);
        } catch (Exception e) {
            try { o.put("kind", "none"); o.put("level", 0); } catch (Exception e2) { }
        }
        return o.toString();
    }

    @JavascriptInterface public String networkName() {
        try {
            JSONObject o = new JSONObject();
            String kind = "", name = "";
            try {
                ConnectivityManager cm = (ConnectivityManager) act.getSystemService("connectivity");
                NetworkCapabilities caps = null;
                if (cm != null) {
                    Network n = cm.getActiveNetwork();
                    if (n != null) caps = cm.getNetworkCapabilities(n);
                }
                if (caps != null) {
                    if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(5)) kind = "wifi";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "cell";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "ethernet";
                    else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) kind = "vpn";
                }
            } catch (Exception e) { }
            try {
                TelephonyManager tm = (TelephonyManager) act.getSystemService("phone");
                if (tm != null) {
                    String op = tm.getNetworkOperatorName();
                    if (op == null || op.trim().isEmpty()) op = tm.getSimOperatorName();
                    if (op != null) name = op.trim();
                }
            } catch (Exception e) { }
            if ("wifi".equals(kind)) { o.put("kind", "wifi"); o.put("name", "Wi-Fi"); }
            else if ("cell".equals(kind)) { o.put("kind", "cell"); o.put("name", name.isEmpty() ? "Mobile" : name); }
            else if ("ethernet".equals(kind)) { o.put("kind", "ethernet"); o.put("name", "Ethernet"); }
            else if ("vpn".equals(kind) && !name.isEmpty()) { o.put("kind", "vpn"); o.put("name", name); }
            else if (!name.isEmpty()) { o.put("kind", kind.isEmpty() ? "cell" : kind); o.put("name", name); }
            else { o.put("kind", kind); o.put("name", "\u2014"); }
            return o.toString();
        } catch (Exception e) { return "{\"kind\":\"\",\"name\":\"\u2014\"}"; }
    }

    @JavascriptInterface public String meshConfig() {
        try (InputStream in = act.getAssets().open("www/config.json")) {
            byte[] b = new byte[4096];
            int n = 0, r;
            while (n < b.length && (r = in.read(b, n, b.length - n)) > 0) n += r;
            if (n <= 0) return "{}";
            return new String(b, 0, n, StandardCharsets.UTF_8);
        } catch (Exception e) { return "{}"; }
    }

    @JavascriptInterface public void meshSpeak(String text, String voice) {
        if (text == null) return;
        if (text.length() > 400) text = text.substring(0, 400);
        String said = text.trim();
        if (said.isEmpty()) return;
        final String line = said;
        act.runOnUiThread(() -> {
            if (tts == null) {
                pendingSpeech = line;
                ttsReady = false;
                final int generation = ++ttsGeneration;
                tts = new TextToSpeech(act, status -> {
                    if (generation != ttsGeneration || tts == null) return;
                    if (status != TextToSpeech.SUCCESS) {
                        pendingSpeech = "";
                        ttsReady = false;
                        TextToSpeech failed = tts;
                        tts = null;
                        if (failed != null) try { failed.shutdown(); } catch (Exception e) { }
                        return;
                    }
                    ttsReady = true;
                    String pending = pendingSpeech;
                    pendingSpeech = "";
                    if (!pending.isEmpty() && tts != null)
                        tts.speak(pending, TextToSpeech.QUEUE_FLUSH, null, "meridian-mesh");
                });
            } else if (ttsReady) {
                tts.speak(line, TextToSpeech.QUEUE_FLUSH, null, "meridian-mesh");
            } else {
                pendingSpeech = line;
            }
        });
    }

    @JavascriptInterface public String meshVoiceList() { return voices == null ? "[]" : voices; }

    @JavascriptInterface public String savePdf(String raw) {
        if (raw == null || raw.length() > MAX_PDF_JSON) return "fail";
        try {
            JSONObject o = new JSONObject(raw);
            String file = o.optString("file", "report.pdf").replaceAll("[^A-Za-z0-9._-]", "_");
            synchronized (this) {
                if (pendingPdf != null) return "fail";
                pendingPdf = raw;
            }
            final String name = file;
            act.runOnUiThread(() -> {
                try {
                    Intent i = new Intent("android.intent.action.CREATE_DOCUMENT").addCategory("android.intent.category.OPENABLE").setType("application/pdf");
                    i.putExtra("android.intent.extra.TITLE", name);
                    act.startActivityForResult(i, SAVE_PDF);
                } catch (Exception e) {
                    synchronized (this) { pendingPdf = null; }
                    notifyPdfSaved("fail");
                }
            });
            return "asked";
        } catch (Exception e) { return "fail"; }
    }

    static int bars(int sig) {
        if (sig >= 0 && sig <= 4) return sig;
        if (sig >= -55) return 4;
        if (sig >= -67) return 3;
        if (sig >= -80) return 2;
        if (sig >= -90) return 1;
        return 0;
    }

    static long[] meminfo() {
        long[] v = new long[2];
        try (BufferedReader r = new BufferedReader(new FileReader("/proc/meminfo"))) {
            String line;
            while ((line = r.readLine()) != null) {
                String[] p = line.trim().split("\\s+");
                long n = p.length > 1 ? Long.parseLong(p[1].replaceAll("[^0-9]", "")) : 0;
                if (line.startsWith("MemTotal:")) v[0] = n;
                else if (line.startsWith("MemAvailable:") || line.startsWith("GpuFreePagePool:") || line.startsWith("GPUReclaim:")) v[1] += n;   // PhoneTlm says why
            }
        } catch (Exception e) { }
        return v;
    }

    static JSONArray zones() {
        JSONArray a = new JSONArray();
        try {
            File[] list = new File("/sys/class/thermal").listFiles();
            if (list == null) return a;
            Arrays.sort(list);
            for (File z : list) {
                if (!z.getName().startsWith("thermal_zone")) continue;
                String raw = readSmall(new File(z, "temp"));
                if (raw.isEmpty()) continue;
                double c;
                try { c = Double.parseDouble(raw.trim()); } catch (Exception e) { continue; }
                if (c > 1000) c = c / 1000.0;
                c = Math.round(c * 10.0) / 10.0;
                String name = readSmall(new File(z, "type"));
                if (name.isEmpty()) name = z.getName();
                a.put(new JSONObject().put("name", name).put("c", c));
            }
        } catch (Exception e) { }
        return a;
    }

    static String readSmall(File f) {
        try (BufferedReader r = new BufferedReader(new FileReader(f))) {
            String s = r.readLine();
            return s == null ? "" : s.trim();
        } catch (Exception e) { return ""; }
    }

    /** Render a paginated Unicode PDF using Android's system font and text layout. */
    static byte[] pdf(String raw) {
        String title = "report";
        List<String> lines = new ArrayList<>();
        try {
            JSONObject o = new JSONObject(raw == null ? "{}" : raw);
            title = o.optString("title", "report");
            addPdfLines(lines, title);
            JSONArray rows = o.optJSONArray("lines");
            if (rows != null) for (int i = 0; i < rows.length(); i++) {
                JSONArray row = rows.optJSONArray(i);
                if (row != null && row.length() >= 2)
                    addPdfLines(lines, row.optString(0) + ": " + row.optString(1));
            }
            String head = o.optString("head", "");
            JSONArray notes = o.optJSONArray("notes");
            String notesText = o.optString("notes", "");
            if ((notes != null && notes.length() > 0) || (!notesText.isEmpty() && notes == null)) {
                if (!head.isEmpty()) addPdfLines(lines, "");
                if (!head.isEmpty()) addPdfLines(lines, head);
                if (notes != null) {
                    for (int i = 0; i < notes.length(); i++) addPdfLines(lines, notes.optString(i));
                } else {
                    addPdfLines(lines, notesText);
                }
            }
            String footer = o.optString("footer", "");
            if (!footer.isEmpty()) {
                addPdfLines(lines, "");
                addPdfLines(lines, footer);
            }
        } catch (Exception e) {
            addPdfLines(lines, raw == null ? "" : raw);
        }
        if (lines.isEmpty()) addPdfLines(lines, title);
        if (lines.size() > 500) {
            lines = new ArrayList<>(lines.subList(0, 499));
            lines.add("[Content truncated]");
        }

        PdfDocument document = new PdfDocument();
        try {
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(Color.BLACK);
            paint.setTextSize(11f);
            paint.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
            PdfDocument.Page page = null;
            Canvas canvas = null;
            int pageNumber = 0;
            float y = 52f;
            for (String source : lines) {
                if (source.isEmpty()) {
                    if (page == null || y > 748f) {
                        if (page != null) document.finishPage(page);
                        page = document.startPage(new PdfDocument.PageInfo.Builder(612, 792, ++pageNumber).create());
                        canvas = page.getCanvas();
                        y = 52f;
                    }
                    y += 14f;
                    continue;
                }
                String rest = source;
                while (!rest.isEmpty()) {
                    if (page == null || y > 748f) {
                        if (page != null) document.finishPage(page);
                        page = document.startPage(new PdfDocument.PageInfo.Builder(612, 792, ++pageNumber).create());
                        canvas = page.getCanvas();
                        y = 52f;
                    }
                    int count = paint.breakText(rest, true, 516f, null);
                    if (count <= 0) count = 1;
                    canvas.drawText(rest.substring(0, count), 48f, y, paint);
                    rest = rest.substring(count).replaceFirst("^\\s+", "");
                    y += 15f;
                }
            }
            if (page == null) {
                page = document.startPage(new PdfDocument.PageInfo.Builder(612, 792, ++pageNumber).create());
                canvas = page.getCanvas();
                canvas.drawText(title, 48f, 52f, paint);
            }
            document.finishPage(page);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            document.writeTo(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("Could not render the Parallel PDF", e);
        } finally {
            document.close();
        }
    }

    private static void addPdfLines(List<String> lines, String value) {
        String clean = String.valueOf(value == null ? "" : value).replace('\r', '\n').replace('\t', ' ')
            .replaceAll("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]", " ");
        for (String paragraph : clean.split("\n", -1)) {
            while (paragraph.length() > 180) {
                int cut = paragraph.lastIndexOf(' ', 180);
                if (cut < 40) cut = 180;
                lines.add(paragraph.substring(0, cut));
                paragraph = paragraph.substring(cut).trim();
            }
            lines.add(paragraph);
        }
    }
}
