package com.meridian.port;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** 2.5.0: opens the system file picker for the import file and hands its text to Port. Declared in each app's manifest. */
public class PickActivity extends Activity {
    private static final int MAX = 64 * 1024 * 1024;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b != null) return;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        try { startActivityForResult(i, 7); } catch (Throwable t) { Port.deliver(null); finish(); }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        String text = null;
        Uri u = data == null ? null : data.getData();
        if (res == RESULT_OK && u != null) {
            InputStream in = null;
            try {
                in = getContentResolver().openInputStream(u);
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                byte[] buf = new byte[65536];
                int n;
                while (in != null && (n = in.read(buf)) > 0 && o.size() <= MAX) o.write(buf, 0, n);
                if (o.size() <= MAX) text = o.toString("UTF-8");
            } catch (Throwable t) { text = null; }
            finally { try { if (in != null) in.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ } }
        }
        Port.deliver(text);
        finish();
    }
}
