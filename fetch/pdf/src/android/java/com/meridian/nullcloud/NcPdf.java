package com.meridian.nullcloud;

import android.content.Context;
import android.database.Cursor;
import android.graphics.pdf.PdfRenderer;
import android.graphics.pdf.content.PdfPageTextContent;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;

import java.io.File;
import meridian.fetch.pdf.Pages;
import java.util.List;

/** PDF text on the phone, with Android's own PDF reader (text needs Android 15 or newer). */
final class NcPdf {
    static final int MAX_PAGES = Pages.MAX_PAGES;
    static final int MAX_CHARS = Pages.MAX_CHARS;
    static final long MAX_BYTES = Pages.MAX_BYTES;

    static final class Result {
        String text = "";
        int pages;
        String error;
        boolean truncated;
    }

    static String[] meta(Context ctx, Uri u) {
        String name = "document";
        long size = -1;
        Cursor c = null;
        try {
            c = ctx.getContentResolver().query(u, null, null, null, null);
            if (c != null && c.moveToFirst()) {
                int i = c.getColumnIndex("_display_name");
                if (i >= 0 && c.getString(i) != null) name = c.getString(i);
                int j = c.getColumnIndex("_size");
                if (j >= 0) size = c.getLong(j);
            }
        } catch (Throwable ignored) {
            android.util.Log.w("fetch.pdf", "the row was not read", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */
        } finally {
            if (c != null) try { c.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        }
        return new String[]{name, String.valueOf(size)};
    }

    static Result extract(Context ctx, Uri u, File f) {
        Result r = new Result();
        if (Pages.tooOld(Build.VERSION.SDK_INT) != null) {
            r.error = Pages.tooOld(Build.VERSION.SDK_INT);
            return r;
        }
        ParcelFileDescriptor fd = null;
        PdfRenderer pr = null;
        StringBuilder sb = new StringBuilder();
        boolean cut = false;
        try {
            fd = f != null ? ParcelFileDescriptor.open(f, 0x10000000) : ctx.getContentResolver().openFileDescriptor(u, "r");
            if (fd == null) throw new java.io.IOException("No PDF file descriptor.");
            long bytes = fd.getStatSize();
            if (Pages.tooBig(bytes) != null) {
                r.truncated = true;
                r.error = Pages.tooBig(bytes);
                return r;
            }
            pr = new PdfRenderer(fd);
            int n = pr.getPageCount();
            r.pages = n;
            int[] order = Pages.order(n);
            for (int k = 0; k < order.length && !cut; k++) {
                int i = order[k];
                if (sb.length() >= MAX_CHARS) { cut = true; break; }
                PdfRenderer.Page pg = pr.openPage(i);
                try {
                    List<PdfPageTextContent> parts = pg.getTextContents();
                    if (parts != null) for (PdfPageTextContent t : parts) {
                        String s = t.getText();
                        if (s == null || s.length() == 0) continue;
                        int room = MAX_CHARS - sb.length();
                        if (room <= 0 || s.length() > room) {
                            if (room > 0) sb.append(s, 0, room);
                            cut = true;
                            break;
                        }
                        sb.append(s);
                        if (sb.length() < MAX_CHARS) sb.append('\n');
                    }
                } finally {
                    pg.close();
                }
                if (cut) break;
                if (sb.length() < MAX_CHARS) sb.append('\n');
            }
            if (n > MAX_PAGES) cut = true;
            r.text = sb.length() > MAX_CHARS ? sb.substring(0, MAX_CHARS) : sb.toString();
            if (sb.length() > MAX_CHARS) cut = true;
            r.truncated = cut;
            if (!r.truncated && Pages.scan(r.text, false) != null) r.error = Pages.scan(r.text, r.truncated);
        } catch (Throwable t) {
            String partial = sb.length() > MAX_CHARS ? sb.substring(0, MAX_CHARS) : sb.toString();
            if (partial.trim().length() >= 20) {
                r.text = partial;
                r.truncated = true;
                r.error = "Could not finish reading that PDF. The text kept here is incomplete.";
            } else {
                r.error = "Could not read that PDF.";
            }
        } finally {
            if (pr != null) try { pr.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
            if (fd != null) try { fd.close(); } catch (Throwable ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        }
        return r;
    }
}
