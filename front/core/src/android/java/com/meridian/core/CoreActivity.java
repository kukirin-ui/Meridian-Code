package com.meridian.core;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Hosts Core's page (assets/www/index.html). The page talks to Java only through MeridianCore.call and MeridianCore.start.
 * The method bodies are not connected yet: every call answers {"ok":false,"why":"not connected"}. The owner wires the
 * real methods (health, roster, setup, care, learn, survival, net, about). With ?mock=1 the page never asks this class.
 */
public class CoreActivity extends Activity {
    private WebView web;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "MeridianCore");
        web.loadUrl("file:///android_asset/www/index.html");
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    private final class Bridge {
        @JavascriptInterface public String call(String method, String argsJson) {
            return "{\"ok\":false,\"why\":\"not connected\"}";
        }

        @JavascriptInterface public void start(final String method, final String argsJson, final String cb) {
            final String answer = call(method, argsJson);
            runOnUiThread(() -> {
                if (web == null || cb == null || !cb.matches("[A-Za-z0-9_]+")) return;
                String q = answer.replace("\\", "\\\\").replace("'", "\\'");
                web.evaluateJavascript("window['" + cb + "'] && window['" + cb + "']('" + q + "')", null);
            });
        }
    }
}
