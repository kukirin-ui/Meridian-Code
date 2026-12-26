package com.meridian.nullcloud;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.DownloadManager;
import com.meridian.shell.NativeConfirm;
import android.content.ClipData;
import android.content.BroadcastReceiver;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.IntentFilter;
import android.app.PendingIntent;
import android.os.Bundle;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import meridian.front.shell.Page;
import meridian.kernel.tasks.Tasks;

/** NullCloud v16 bridge, exposed to the page as window.NC. Everything runs on this phone. */
public final class NcBridge {
    static final int REQ_MODEL = 0x2b;
    static final int REQ_PDF = 0x2c;
    static final int REQ_TERMUX = 0x2d;
    static final String RUN_COMMAND = "com.termux.permission.RUN_COMMAND";

    final Activity a;
    final NativeConfirm confirm;
    /** the app's one native confirm; NullShell clears the 10-minute allow when the app goes to the background */
    public NativeConfirm confirm() { return confirm; }
    final Page page;
    final Tasks.Pool pool;
    final Map<String, HttpURLConnection> live = new HashMap<String, HttpURLConnection>();
    final Set<String> cancelled = new HashSet<String>();
    final Set<String> pending = new HashSet<String>();
    BroadcastReceiver jobReceiver;
    boolean receiverRegistered;
    boolean permissionPending;
    volatile boolean closed;
    String pendingScript;
    boolean pendingBg;
    String pendingJob;
    static final String JOB_ACTION = "com.meridian.nullcloud.JOB";
    static final AtomicInteger JOB_SEQ = new AtomicInteger(100);
    final String sessionId = UUID.randomUUID().toString();

    public NcBridge(Activity a, Page page, Tasks.Pool pool) {
        this.a = a;
        this.confirm = com.meridian.shell.ConfirmDialog.on(a);
        this.page = page;
        this.pool = pool;
        try {
            jobReceiver = new BroadcastReceiver() {
                public void onReceive(Context c, Intent i) {
                    if (!sessionId.equals(i.getStringExtra("ncSession"))) return;
                    String id = i.getStringExtra("ncJob");
                    Bundle r = i.getBundleExtra("result");
                    JSONObject o = new JSONObject();
                    try {
                        o.put("code", r == null ? -1 : r.getInt("exitCode", -1));
                        o.put("out", r == null ? "" : nz(r.getString("stdout", "")));
                        o.put("err", r == null ? "" : nz(r.getString("stderr", "")));
                        o.put("errmsg", r == null ? "" : nz(r.getString("errmsg", "")));
                    } catch (Throwable ignored) { }
                    cb("ncJob", q(id), q(o.toString()));
                }
            };
            IntentFilter f = new IntentFilter(JOB_ACTION);
            if (Build.VERSION.SDK_INT >= 33)
                a.registerReceiver(jobReceiver, f, "com.meridian.permission.FAMILY_RUN", null, 4);
            else
                a.registerReceiver(jobReceiver, f, "com.meridian.permission.FAMILY_RUN", null);
            receiverRegistered = true;
        } catch (Throwable ignored) { }
    }

    static String q(String s) { return JSONObject.quote(s == null ? "" : s); }

    void cb(String fn, String... args) {
        if (closed) return;
        try {
            StringBuilder sb = new StringBuilder("window.").append(fn).append(" && window.").append(fn).append('(');
            for (int i = 0; i < args.length; i++) { if (i > 0) sb.append(','); sb.append(args[i]); }
            sb.append(')');
            page.call(sb.toString());
        } catch (Throwable ignored) { }
    }

    static final String BUSY = "NullCloud is busy: try again in a moment.";

    /**
     * Runs job on NullCloud's pool; when the pool refuses it (full, or shut down with the page) busy runs instead, on the
     * calling thread, and answers the page. No thread is ever started outside the pool, so the pool's limit holds.
     * Source: https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html ("Rejected tasks")
     */
    void bg(Runnable job, Runnable busy) {
        if (closed) return;
        if (pool == null || pool.run(job) != null) busy.run();
    }

    /** Release Activity-owned callbacks and sockets before the shared shell destroys its WebView. */
    public void close() {
        if (closed) return;
        closed = true;
        synchronized (live) {
            for (HttpURLConnection c : live.values()) {
                if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
            }
            live.clear();
            cancelled.clear();
            pending.clear();
        }
        if (receiverRegistered && jobReceiver != null) {
            try { a.unregisterReceiver(jobReceiver); } catch (IllegalArgumentException ignored) { }
            receiverRegistered = false;
        }
        synchronized (this) {
            pendingScript = null;
            pendingJob = null;
            permissionPending = false;
        }
    }

    // ---------------------------------------------------------------- device

    @JavascriptInterface
    public String device() {
        JSONObject o = new JSONObject();
        try {
            o.put("manufacturer", nz(Build.MANUFACTURER));
            o.put("brand", nz(Build.BRAND));
            o.put("model", nz(Build.MODEL));
            o.put("device", nz(Build.DEVICE));
            o.put("hardware", nz(Build.HARDWARE));
            o.put("board", nz(Build.BOARD));
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("release", nz(Build.VERSION.RELEASE));
            String soc = "", socMaker = "";
            if (Build.VERSION.SDK_INT >= 31) {
                try { soc = nz(Build.SOC_MODEL); socMaker = nz(Build.SOC_MANUFACTURER); } catch (Throwable ignored) { }
            }
            o.put("soc", soc);
            o.put("socMaker", socMaker);
            long total = 0, avail = 0;
            try {
                ActivityManager am = (ActivityManager) a.getSystemService("activity");
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                total = mi.totalMem;
                avail = mi.availMem;
            } catch (Throwable ignored) { }
            o.put("ramBytes", total);
            o.put("ramFree", avail);
            o.put("cores", Runtime.getRuntime().availableProcessors());
        } catch (Throwable ignored) { }
        return o.toString();
    }

    static String nz(String s) { return s == null ? "" : s; }

    /** when a link was copied, by the clipboard's description alone: its text is not read, so Android has nothing to tell the
     *  owner. "" when there is none or Android cannot say (before Android 12, or still working it out) */
    @JavascriptInterface
    public String clipLink() {
        try {
            ClipboardManager cm = (ClipboardManager) a.getSystemService("clipboard");
            android.content.ClipDescription d = cm == null || android.os.Build.VERSION.SDK_INT < 31 ? null : cm.getPrimaryClipDescription();
            if (d == null || d.getClassificationStatus() != android.content.ClipDescription.CLASSIFICATION_COMPLETE) return "";
            return d.getConfidenceScore(android.view.textclassifier.TextClassifier.TYPE_URL) >= 0.5f ? Long.toString(d.getTimestamp()) : "";
        } catch (Throwable t) {
            return "";
        }
    }

    @JavascriptInterface
    public String clip() {
        try {
            ClipboardManager cm = (ClipboardManager) a.getSystemService("clipboard");
            if (cm == null || !cm.hasPrimaryClip()) return "";
            ClipData cd = cm.getPrimaryClip();
            if (cd == null || cd.getItemCount() == 0) return "";
            CharSequence cs = cd.getItemAt(0).getText();
            if (cs == null) cs = cd.getItemAt(0).coerceToText(a);
            return cs == null ? "" : cs.toString();
        } catch (Throwable t) {
            return "";
        }
    }

    @JavascriptInterface
    public String installed(String pkg) {
        try {
            a.getPackageManager().getPackageInfo(pkg, 0);
            return "1";
        } catch (Throwable t) {
            return "";
        }
    }

    @JavascriptInterface
    public void setPref(String k, String v) {
        if (k == null || !k.matches("[a-zA-Z0-9_]{1,40}")) return;
        a.getSharedPreferences("nullcloud", 0).edit().putString("v16_" + k, v == null ? "" : v).apply();
    }

    @JavascriptInterface
    public String getPref(String k) {
        if (k == null) return "";
        return a.getSharedPreferences("nullcloud", 0).getString("v16_" + k, "");
    }

    // ---------------------------------------------------------------- web page fetch

    @JavascriptInterface
    public void fetch(final String id, final String url) {
        synchronized (live) { cancelled.remove(id); pending.add(id); }
        bg(new Runnable() { public void run() {
            if (closed) return;
            JSONObject o = new JSONObject();
            try {
                NcNet.Page p = NcNet.get(url, a, new NcNet.ConnectionObserver() {
                    public void opened(HttpURLConnection c) {
                        synchronized (live) {
                            if (closed || cancelled.contains(id)) c.disconnect();
                            else live.put(id, c);
                        }
                    }
                    public void closed(HttpURLConnection c) {
                        synchronized (live) { if (live.get(id) == c) live.remove(id); }
                    }
                    public boolean cancelled() {
                        synchronized (live) { return closed || NcBridge.this.cancelled.contains(id); }
                    }
                });
                o.put("status", p.status);
                o.put("url", p.url);
                o.put("type", p.type);
                if (p.pdfFile != null) {
                    NcPdf.Result r = NcPdf.extract(a, null, p.pdfFile);
                    o.put("kind", "pdf");
                    o.put("text", r.text);
                    o.put("pages", r.pages);
                    o.put("truncated", r.truncated || p.truncated);
                    if (r.error != null) o.put("error", r.error);
                    try { p.pdfFile.delete(); } catch (Throwable ignored) { }
                } else {
                    o.put("kind", "html");
                    o.put("html", p.body);
                    o.put("truncated", p.truncated);
                }
            } catch (Throwable t) {
                try { o.put("status", 0); o.put("error", String.valueOf(t.getMessage())); } catch (Throwable ignored) { }
            }
            synchronized (live) { cancelled.remove(id); pending.remove(id); }
            cb("ncFetched", q(id), o.toString());
        }}, () -> {
            synchronized (live) { cancelled.remove(id); pending.remove(id); }
            cb("ncFetched", q(id), "{\"status\":0,\"busy\":true,\"error\":" + JSONObject.quote(BUSY) + "}");
        });
    }

    // ---------------------------------------------------------------- model server (llama-server, OpenAI style)

    @JavascriptInterface
    public String health(String url) {
        if (!NcNet.isLocal(url)) return "0";
        return NcNet.quickGet(url, 1500);
    }

    @JavascriptInterface
    public void llm(final String id, final String endpoint, final String body) {
        if (!NcNet.isLocal(endpoint)) { cb("ncLlmDone", q(id), "0", q("Only a model on this phone is allowed.")); return; }
        synchronized (live) { cancelled.remove(id); pending.add(id); }
        bg(new Runnable() { public void run() {
            if (closed) return;
            int code = 0;
            String err = "";
            HttpURLConnection c = null;
            try {
                synchronized (live) {
                    if (closed || cancelled.contains(id)) throw new java.io.IOException("Request cancelled.");
                }
                c = NcNet.open(endpoint, 5000, 900000);
                synchronized (live) {
                    if (closed || cancelled.contains(id)) throw new java.io.IOException("Request cancelled.");
                    live.put(id, c);
                }
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setRequestProperty("Accept", "text/event-stream");
                OutputStream os = c.getOutputStream();
                os.write(body.getBytes("UTF-8"));
                os.close();
                code = c.getResponseCode();
                java.io.InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                if (in != null) {
                    java.io.Reader rd = new java.io.InputStreamReader(in, "UTF-8");
                    char[] buf = new char[4096];
                    int n;
                    while ((n = rd.read(buf)) > 0) {
                        cb("ncTok", q(id), q(new String(buf, 0, n)));
                    }
                    rd.close();
                }
            } catch (Throwable t) {
                err = t.getClass().getSimpleName() + ": " + t.getMessage();
            } finally {
                synchronized (live) {
                    if (live.get(id) == c) live.remove(id);
                    cancelled.remove(id);
                    pending.remove(id);
                }
                if (c != null) try { c.disconnect(); } catch (Throwable ignored) { /* A failure from disconnect during cleanup must not hide the call's own outcome. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            }
            cb("ncLlmDone", q(id), String.valueOf(code), q(err));
        }}, () -> {
            synchronized (live) { cancelled.remove(id); pending.remove(id); }
            cb("ncLlmDone", q(id), "0", q(BUSY));
        });
    }

    @JavascriptInterface
    public void stop(String id) {
        final HttpURLConnection c;
        synchronized (live) {
            if (!pending.contains(id)) return;
            cancelled.add(id);
            c = live.remove(id);
        }
        if (c == null) return;
        try { c.disconnect(); } catch (Throwable ignored) { /* A failure from disconnect during cleanup must not hide the call's own outcome. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
    }

    // ---------------------------------------------------------------- pick a model / pick a PDF

    @JavascriptInterface
    public void pickModel() {
        a.runOnUiThread(new Runnable() { public void run() {
            try {
                Intent i = new Intent("android.intent.action.OPEN_DOCUMENT");
                i.addCategory("android.intent.category.OPENABLE");
                i.setType("*/*");
                a.startActivityForResult(i, REQ_MODEL);
            } catch (Throwable t) {
                cb("ncModel", q("{\"error\":\"No file picker on this phone.\"}"));
            }
        }});
    }

    @JavascriptInterface
    public void pickPdf() {
        a.runOnUiThread(new Runnable() { public void run() {
            try {
                Intent i = new Intent("android.intent.action.OPEN_DOCUMENT");
                i.addCategory("android.intent.category.OPENABLE");
                i.setType("application/pdf");
                a.startActivityForResult(i, REQ_PDF);
            } catch (Throwable t) {
                cb("ncPdfText", q("{\"error\":\"No file picker on this phone.\"}"));
            }
        }});
    }

    /** The shell's activity result. True when the picker was ours. */
    public boolean onResult(Activity act, int req, int res, Intent data) {
        final NcBridge b = this;
        if (b.closed || (req != REQ_MODEL && req != REQ_PDF)) return false;
        final Uri u = (res == -1 && data != null) ? data.getData() : null;
        if (req == REQ_MODEL) {
            JSONObject o = new JSONObject();
            try {
                if (u == null) o.put("cancel", true);
                else {
                    String[] meta = NcPdf.meta(act, u);
                    o.put("name", meta[0]);
                    o.put("size", Long.parseLong(meta[1]));
                    o.put("path", pathOf(u, meta[0]));
                    o.put("uri", u.toString());
                }
            } catch (Throwable ignored) { }
            b.cb("ncModel", q(o.toString()));
        } else {
            if (u == null) { b.cb("ncPdfText", q("{\"cancel\":true}")); return true; }
            pdfFromUri(act, u);
        }
        return true;
    }

    /** Also used for PDFs shared into NullCloud. */
    public void pdfFromUri(final Activity act, final Uri u) {
        final NcBridge b = this;
        if (b.closed) return;
        b.bg(new Runnable() { public void run() {
            if (b.closed) return;
            JSONObject o = new JSONObject();
            try {
                String[] meta = NcPdf.meta(act, u);
                NcPdf.Result r = NcPdf.extract(act, u, null);
                o.put("name", meta[0]);
                o.put("text", r.text);
                o.put("pages", r.pages);
                o.put("truncated", r.truncated);
                if (r.error != null) o.put("error", r.error);
            } catch (Throwable t) {
                try { o.put("error", "Could not read that PDF."); } catch (Throwable ignored) { }
            }
            b.cb("ncPdfText", q(o.toString()));
        }}, () -> b.cb("ncPdfText", q("{\"busy\":true,\"error\":" + JSONObject.quote(BUSY) + "}")));
    }

    /** Turns a picked document into a real path that Termux can open. Best effort. */
    static String pathOf(Uri u, String name) {
        try {
            String auth = u.getAuthority();
            String id = DocumentsContract.getDocumentId(u);
            if (id != null) {
                if (id.startsWith("raw:")) return id.substring(4);
                if ("com.android.externalstorage.documents".equals(auth)) {
                    int c = id.indexOf(':');
                    String vol = id.substring(0, c), rel = id.substring(c + 1);
                    return ("primary".equalsIgnoreCase(vol) ? "/storage/emulated/0/" : "/storage/" + vol + "/") + rel;
                }
            }
            if ("com.android.providers.downloads.documents".equals(auth) && name != null && name.length() > 0)
                return "/storage/emulated/0/Download/" + name;
        } catch (Throwable ignored) { }
        return "";
    }

    // ---------------------------------------------------------------- download a model

    @JavascriptInterface
    public String download(String url, String name) {
        try {
            if (url == null) return "err:bad url";
            Uri source = Uri.parse(url);
            if (!"https".equalsIgnoreCase(source.getScheme()) || source.getHost() == null
                    || !"huggingface.co".equalsIgnoreCase(source.getHost())
                    || source.getUserInfo() != null || (source.getPort() != -1 && source.getPort() != 443))
                return "err:bad url";
            if (name == null || !name.matches("[A-Za-z0-9._-]{3,160}")) return "err:bad name";
            if (!writeOk(new java.io.File(android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS), "MeridianModels/" + name), "Download a model?", name)) return "err:cancelled";
            NcNet.check(a, url);
            DownloadManager dm = (DownloadManager) a.getSystemService("download");
            if (dm == null) return "err:download service unavailable";
            DownloadManager.Request r = new DownloadManager.Request(source);
            r.setDestinationInExternalPublicDir("Download", "MeridianModels/" + name);
            r.setNotificationVisibility(1);
            r.setTitle(name);
            r.setDescription("NullCloud model");
            r.setAllowedOverMetered(true);
            r.setAllowedOverRoaming(true);
            long id = dm.enqueue(r);
            return String.valueOf(id);
        } catch (Throwable t) {
            return "err:" + t.getMessage();
        }
    }

    @JavascriptInterface
    public String dlStatus(String id) {
        JSONObject o = new JSONObject();
        Cursor c = null;
        try {
            DownloadManager dm = (DownloadManager) a.getSystemService("download");
            c = dm.query(new DownloadManager.Query().setFilterById(Long.parseLong(id)));
            if (c != null && c.moveToFirst()) {
                o.put("status", c.getInt(c.getColumnIndex("status")));
                o.put("done", c.getLong(c.getColumnIndex("bytes_so_far")));
                o.put("total", c.getLong(c.getColumnIndex("total_size")));
                o.put("reason", c.getInt(c.getColumnIndex("reason")));
            } else o.put("status", -1);
        } catch (Throwable t) {
            try { o.put("status", -1); } catch (Throwable ignored) { }
        } finally {
            if (c != null) try { c.close(); } catch (Throwable ignored) { }
        }
        return o.toString();
    }

    @JavascriptInterface
    public void dlCancel(String id) {
        try {
            DownloadManager dm = (DownloadManager) a.getSystemService("download");
            dm.remove(Long.parseLong(id));
        } catch (Throwable ignored) { }
    }

    // ---------------------------------------------------------------- Termux

    /** Runs a bash script in Termux. bg=false opens a visible Termux session (for installs). */
    @JavascriptInterface
    public String termux(String script, boolean bg) {
        try { a.getPackageManager().getPackageInfo("com.termux", 0); } catch (Throwable t) { return "no-termux"; }
        if (script == null || script.length() == 0) return "err:empty command";
        /* a script runs with Termux's rights and can write anywhere Termux can: never a way around the confirm */
        if (confirm == null || !confirm.pass(confirm.job(script), "Run in Termux?", script)) return "err:cancelled";
        if (a.checkSelfPermission(RUN_COMMAND) != 0) return askPermission(script, bg, null);
        return send(script, bg);
    }

    /** Background Termux job whose output comes back as window.ncJob(id, {code,out,err,errmsg}). */
    @JavascriptInterface
    public String termuxJob(String id, String script) {
        try { a.getPackageManager().getPackageInfo("com.termux", 0); } catch (Throwable t) { return "no-termux"; }
        if (id == null || id.length() == 0 || id.length() > 128 || script == null || script.length() == 0) return "err:bad job";
        if (confirm == null || !confirm.pass(confirm.job(script), "Run in Termux?", script)) return "err:cancelled";
        if (a.checkSelfPermission(RUN_COMMAND) != 0) return askPermission(script, true, id);
        return sendJob(id, script);
    }

    String askPermission(String script, boolean bg, String job) {
        synchronized (this) {
            if (closed) return "blocked";
            if (permissionPending) return "blocked";
            pendingScript = script;
            pendingBg = bg;
            pendingJob = job;
            permissionPending = true;
        }
        a.runOnUiThread(() -> {
            if (closed) {
                synchronized (NcBridge.this) {
                    pendingScript = null;
                    pendingJob = null;
                    permissionPending = false;
                }
                return;
            }
            try { a.requestPermissions(new String[]{RUN_COMMAND}, REQ_TERMUX); }
            catch (RuntimeException e) {
                synchronized (NcBridge.this) {
                    pendingScript = null;
                    pendingJob = null;
                    permissionPending = false;
                }
                cb("ncTermuxResult", q("blocked"), q(job == null ? "" : job));
            }
        });
        return "asking";
    }

    String sendJob(String id, String script) {
        try {
            Intent ri = new Intent(JOB_ACTION);
            ri.setPackage(a.getPackageName());
            ri.putExtra("ncJob", id);
            ri.putExtra("ncSession", sessionId);
            PendingIntent pi = PendingIntent.getBroadcast(a, JOB_SEQ.incrementAndGet(), ri, 0x02000000 | 0x08000000);
            Intent i = new Intent("com.termux.RUN_COMMAND");
            i.setClassName("com.termux", "com.termux.app.RunCommandService");
            i.putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash");
            i.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[]{"-lc", script});
            i.putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home");
            i.putExtra("com.termux.RUN_COMMAND_BACKGROUND", true);
            i.putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pi);
            a.startForegroundService(i);
            return "sent";
        } catch (Throwable t) {
            return "blocked";
        }
    }

    String send(String script, boolean bg) {
        try {
            Intent i = new Intent("com.termux.RUN_COMMAND");
            i.setClassName("com.termux", "com.termux.app.RunCommandService");
            i.putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash");
            i.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[]{"-lc", script});
            i.putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home");
            i.putExtra("com.termux.RUN_COMMAND_BACKGROUND", bg);
            if (!bg) i.putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", "0");
            a.startForegroundService(i);
            return "sent";
        } catch (Throwable t) {
            return "blocked";
        }
    }

    /** The shell's permission result for Termux. */
    public boolean onPerm(Activity act, int req, int[] grants) {
        NcBridge b = this;
        if (b.closed || req != REQ_TERMUX) return false;
        boolean ok = grants != null && grants.length > 0 && grants[0] == 0;
        String s, job;
        boolean bg;
        synchronized (b) {
            s = b.pendingScript;
            job = b.pendingJob;
            bg = b.pendingBg;
            b.pendingScript = null;
            b.pendingJob = null;
            b.permissionPending = false;
        }
        String r = !ok || s == null ? "denied" : (job != null ? b.sendJob(job, s) : b.send(s, bg));
        b.cb("ncTermuxResult", q(r), q(job == null ? "" : job));
        return true;
    }

    /** a write NullCloud makes for its page: ALLOW inside its own folders (files, cache, its external files), CONFIRM
     *  outside them, DENY for a path that escapes; the decision is NativeConfirm's, on the canonical path */
    boolean writeOk(java.io.File target, String title, String what) {
        java.util.List<java.io.File> own = new java.util.ArrayList<>();
        own.add(a.getFilesDir()); own.add(a.getCacheDir());
        java.io.File ext = a.getExternalFilesDir(null); if (ext != null) own.add(ext);
        return confirm != null && confirm.pass(com.meridian.shell.NativeConfirm.write(own, target), title, what);
    }

    // ---------------------------------------------------------------- save a result as a file (Download/NullCloud)

    @JavascriptInterface
    public String saveText(String name, String text) {
        try {
            if (Build.VERSION.SDK_INT < 29) return "err:export requires Android 10 or later";
            if (name == null || !name.matches("[\\w .()-]{1,120}\\.(md|txt)")) return "err:bad name";
            /* NativeConfirm decides on the real target: Download/NullCloud is outside the app's own folders, so it asks */
            if (!writeOk(new java.io.File(android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS), "NullCloud/" + name), "Save to Downloads?", name)) return "err:cancelled";
            ContentValues v = new ContentValues();
            v.put("_display_name", name);
            v.put("mime_type", name.endsWith(".md") ? "text/markdown" : "text/plain");
            v.put("relative_path", "Download/NullCloud");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri u = a.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (u == null) return "err:no storage";
            /* the row exists before the bytes do (pending, so no other app sees it half written); a write that fails takes it
               back out of Downloads, a finished one is published */
            try (OutputStream os = a.getContentResolver().openOutputStream(u)) {
                if (os == null) throw new java.io.IOException("no stream for " + u);
                os.write((text == null ? "" : text).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            } catch (java.io.IOException | RuntimeException e) {
                try { a.getContentResolver().delete(u, null, null); } catch (RuntimeException gone) { android.util.Log.w("NcBridge", "could not remove the unfinished " + u, gone); }
                throw e;
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (a.getContentResolver().update(u, done, null, null) != 1) {
                /* not published: a pending row is never seen by other apps and MediaStore deletes it later; take it out now */
                try { a.getContentResolver().delete(u, null, null); } catch (RuntimeException gone) { android.util.Log.w("NcBridge", "could not remove the unpublished " + u, gone); }
                return "err:the file was not published";
            }
            /* MediaStore may give the file another name when one is taken ("x (1).md"): report the name it has */
            String saved = name;
            try (android.database.Cursor c = a.getContentResolver().query(u, new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) saved = c.getString(0);
            }
            return "Download/NullCloud/" + saved;
        } catch (Throwable t) {
            return "err:" + t.getMessage();
        }
    }

    // ---------------------------------------------------------------- Meridian family: Chat's brain

    /** The model Meridian Chat is running for the whole family, or "" when Chat is not linked. */
    @JavascriptInterface
    public String brain() {
        return NcFamily.brain(a);
    }

    @JavascriptInterface
    public String openApp(String pkg, String text) {
        return NcFamily.open(a, pkg, text);
    }
}
