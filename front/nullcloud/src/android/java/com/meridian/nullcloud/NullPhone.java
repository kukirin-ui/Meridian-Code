package com.meridian.nullcloud;

import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.os.Build;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import meridian.front.shell.Links;
import meridian.front.shell.Page;
import meridian.phone.apps.AppsBridge;
import meridian.phone.deviceactions.DeviceBridge;
import org.json.JSONObject;

/**
 * window.MeridianPhone for NullCloud. The methods the page still calls go to the station that already owns them.
 * The old token, server and request methods are not here: the page does not call them (FamilyAsk replaced that server).
 */
public final class NullPhone {
    final Activity act;
    final Page page;
    final AppsBridge apps;
    final DeviceBridge device;
    final NcBridge bridge;
    volatile boolean pageReady;

    public NullPhone(Activity act, WebView web, Page page, NcBridge bridge) {
        this.act = act;
        this.page = page;
        this.bridge = bridge;
        this.apps = new AppsBridge(act);
        this.device = new DeviceBridge(act, web);
    }

    @JavascriptInterface public void haptic() { device.haptic(); }
    @JavascriptInterface public void hapticKind(String kind) { device.haptic(kind); }
    @JavascriptInterface public void copy(String text) { device.clip(text); }
    @JavascriptInterface public void hideKeyboard() { device.hideKeyboard(); }

    @JavascriptInterface public String version() {
        try {
            String n = act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName;
            return n == null ? "" : n;
        } catch (Exception e) { return ""; }
    }

    /** only a Meridian app, as the old bridge did */
    @JavascriptInterface public void openApp(String pkg) {
        if (pkg == null || !pkg.startsWith("com.meridian.")) return;
        apps.openApp(pkg);
    }

    /** https and mailto only (Links.allowOpen, the old NavGuard.allowOpen) */
    @JavascriptInterface public void openUrl(String url) {
        if (!Links.allowOpen(url)) return;
        final String u = url.trim();
        act.runOnUiThread(() -> {
            try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Exception e) { }
        });
    }

    @JavascriptInterface public void share(String text) {
        final String body = text == null ? "" : text;
        act.runOnUiThread(() -> {
            try {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, body);
                act.startActivity(Intent.createChooser(i, null));
            } catch (Exception e) { }
        });
    }

    /** the page is up: deliver a share that opened the app */
    @JavascriptInterface public void ready() {
        act.runOnUiThread(() -> { pageReady = true; deliverShare(); });
    }

    /** The old MainActivity.c: text becomes window.ncShared, a PDF is read, and the intent is consumed once. */
    public void deliverShare() {
        if (!pageReady) return;
        Intent in = act.getIntent();
        if (in == null || !Intent.ACTION_SEND.equals(in.getAction())) return;
        String type = in.getType();
        if (type == null) type = "";
        if (type.startsWith("text/")) {
            CharSequence sharedText = in.getCharSequenceExtra(Intent.EXTRA_TEXT);
            CharSequence sharedSubject = in.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
            String text = sharedText == null ? "" : sharedText.toString();
            String subject = sharedSubject == null ? "" : sharedSubject.toString();
            page.call("window.ncShared && window.ncShared(" + JSONObject.quote(text) + "," + JSONObject.quote(subject) + ")");
        } else if ("application/pdf".equalsIgnoreCase(type)) {
            Uri u = stream(in);
            if (u != null && bridge != null) bridge.pdfFromUri(act, u);
        } else {
            return;
        }
        in.setAction(Intent.ACTION_MAIN);
    }

    @SuppressWarnings("deprecation")
    static Uri stream(Intent in) {
        Uri u = null;
        if (Build.VERSION.SDK_INT >= 33) u = in.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        else u = in.getParcelableExtra(Intent.EXTRA_STREAM);
        if (u != null) return u;
        ClipData clip = in.getClipData();
        if (clip == null || clip.getItemCount() == 0) return null;
        return clip.getItemAt(0).getUri();
    }

    /** the family's one link line (phone/termux-jobs PageJob.linkLine), bringing the owner back to NullCloud */
    @JavascriptInterface public String linkLine() { return meridian.phone.termuxjobs.PageJob.linkLine(act.getPackageName() + "/" + act.getClass().getName()); }
}
