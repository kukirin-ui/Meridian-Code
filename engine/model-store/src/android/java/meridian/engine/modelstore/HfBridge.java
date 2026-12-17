package meridian.engine.modelstore;

import android.app.ActivityManager;
import android.content.Context;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Predicate;
import meridian.core.secrets.Secrets;
import meridian.front.shell.Page;


/**
 * The page's hfSearch and hfFiles, written in Java from the old shell's smali (Deck.hfSearch, hfFiles, hfDir,
 * hfNetBlocked; the runnables J and K; a.b's total memory): each on its own thread, answered as an hf-search or hf-files
 * event with the old words.
 */
public final class HfBridge {
    final Context ctx; final Page page; final Secrets keys;
    final BooleanSupplier vpnActive;
    final Predicate<String> networkAllowed;

    public HfBridge(Context ctx, Page page, Secrets keys, BooleanSupplier vpnActive, Predicate<String> networkAllowed) {
        this.ctx = ctx; this.page = page; this.keys = keys; this.vpnActive = vpnActive; this.networkAllowed = networkAllowed;
    }

    boolean blocked(boolean vpnOnly) { return vpnOnly && (vpnActive == null || !vpnActive.getAsBoolean()); }
    boolean onlineAllowed() { try { return networkAllowed != null && networkAllowed.test(HfClient.BASE); } catch (Throwable ignored) { return false; } }
    String token() { return keys == null ? "" : keys.hfToken(); }

    /** hfDir: the app's models/hf folder (no backup) */
    File dir() { File m = new File(ctx.getNoBackupFilesDir(), "models"); m.mkdirs(); File h = new File(m, "hf"); h.mkdirs(); return h; }

    long ram() {
        try { ActivityManager am = (ActivityManager) ctx.getSystemService("activity"); ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo(); if (am != null) am.getMemoryInfo(mi); return mi.totalMem; } catch (Exception e) { return 0; }
    }

    public void search(final String q, final boolean vpnOnly) {
        new Thread(() -> {
            if (!onlineAllowed()) { page.event("hf-search", "ok", Boolean.FALSE, "message", "Meridian's app, family or hard-offline network gate is closed; nothing was sent."); return; }
            if (blocked(vpnOnly)) { page.event("hf-search", "ok", Boolean.FALSE, "message", "VPN-only is on and no VPN is active; nothing was sent."); return; }
            try {
                List<Map<String, Object>> r = HfClient.search(HfClient.BASE, q, token());
                page.event("hf-search", "ok", Boolean.TRUE, "repos", new org.json.JSONArray(new ArrayList<Object>(r)));
            } catch (Exception e) { page.event("hf-search", "ok", Boolean.FALSE, "message", "Hugging Face search failed: " + e.getMessage()); }
        }, "hf-search").start();
    }

    public void files(final String repo, final boolean vpnOnly) {
        new Thread(() -> {
            if (!onlineAllowed()) { page.event("hf-files", "repo", repo, "ok", Boolean.FALSE, "message", "Meridian's app, family or hard-offline network gate is closed; nothing was sent."); return; }
            if (blocked(vpnOnly)) { page.event("hf-files", "repo", repo, "ok", Boolean.FALSE, "message", "VPN-only is on and no VPN is active."); return; }
            try {
                List<Object> f = HfClient.filesJson(HfClient.BASE, HfClient.files(HfClient.BASE, repo, token(), ram()), dir());
                page.event("hf-files", "repo", repo, "ok", Boolean.TRUE, "files", new org.json.JSONArray(f));
            } catch (Exception e) { page.event("hf-files", "repo", repo, "ok", Boolean.FALSE, "message", "Could not list files: " + e.getMessage()); }
        }, "hf-files").start();
    }
}
