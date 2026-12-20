package com.meridian.core.learn;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.MediaStore;

import com.meridian.core.episodes.EpisodesApi;
import com.meridian.core.mind.AndroidDb;
import meridian.library.mind.Split;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import meridian.library.learnexport.LearnRows;

/**
 * The Caretaker's daily "learn" task on the phone (LearnRows decides what may train): the episodes since the last export,
 * to Download/meridian-train/train_<slot>_<yyyyMMddHHmm>.jsonl through MediaStore, then Termux merges them from the owner's
 * clone (commit, push to the owner's private repository); its answer comes back through WorkService's hooks (done), and an
 * adapter worth training again becomes one quiet notice. Nothing leaves the phone except through the owner's own git push.
 */
public final class LearnExport {
    private LearnExport() { }

    public static final String PREFS = "meridian-learn", DIR = "Download/meridian-train/", JOB = "care-learn-";
    static final String CH = "core_learn";
    static final int NOTE = 7311;

    /** how many episodes came in since the last export (the task's urgency) */
    public static long waiting(Context c) {
        try {
            long since = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("since", 0);
            List<Map<String, Object>> r;
            r = AndroidDb.get(c, Split.LEARNING).rows("SELECT COUNT(*) AS n FROM episode WHERE n>?", since);
            return r.isEmpty() ? 0 : ((Number) r.get(0).get("n")).longValue();
        } catch (Throwable t) { return 0; }
    }
    public static long lastAt(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("at", 0); }

    /** the daily run: export, then ask Termux to merge; returns what it did */
    @SuppressWarnings("unchecked")
    public static String run(Context c) throws Exception {
        SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long since = sp.getLong("since", 0), seen = 0;
        Map<String, StringBuilder> by = new LinkedHashMap<>();
        for (int page = 0; page < 200; page++) {
            Map<String, Object> in = new LinkedHashMap<>(); in.put("since", (double) since); in.put("limit", 500.0);
            Map<String, Object> res;
            res = EpisodesApi.store(c).episodes(in);
            Object rows = res.get("rows");
            if (rows instanceof List) { LearnRows.group((List<Object>) rows, by); seen += ((List<Object>) rows).size(); }
            long next = res.get("next") instanceof Number ? ((Number) res.get("next")).longValue() : since;
            if (next <= since || !Boolean.TRUE.equals(res.get("more"))) { since = Math.max(since, next); break; }
            since = next;
        }
        String stamp = new SimpleDateFormat("yyyyMMddHHmm", Locale.ROOT).format(new Date());
        int files = 0, lines = 0;
        for (Map.Entry<String, StringBuilder> en : by.entrySet()) {
            write(c, "train_" + en.getKey() + "_" + stamp + ".jsonl", en.getValue().toString());
            files++;
            for (int i = 0; i < en.getValue().length(); i++) if (en.getValue().charAt(i) == '\n') lines++;
        }
        sp.edit().putLong("since", since).putLong("at", System.currentTimeMillis()).apply();
        merge(c);
        return lines + " rows that may train, from " + seen + " new episodes, in " + files + " file" + (files == 1 ? "" : "s") + "; Termux asked to merge them";
    }

    /** Download/meridian-train/<name> through MediaStore (no storage permission needed for Core's own files) */
    static void write(Context c, String name, String text) throws Exception {
        ContentResolver cr = c.getContentResolver();
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream");
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, DIR);
        Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (u == null) throw new IllegalStateException("Android did not create " + DIR + name);
        try (OutputStream o = cr.openOutputStream(u)) {
            if (o == null) throw new IllegalStateException("cannot write " + DIR + name);
            o.write(text.getBytes(StandardCharsets.UTF_8));
        }
    }

    /** Termux runs the owner's merge script when the clone is there */
    static void merge(Context c) {
        try {
            Intent i = new Intent(com.meridian.core.work.WorkService.ACTION).setClass(c, com.meridian.core.work.WorkService.class)
                .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", JOB + System.currentTimeMillis()).putExtra("script", LearnRows.MERGE_SCRIPT)
                .putExtra(meridian.core.work.TermuxJobClass.EXTRA, meridian.core.work.TermuxJobClass.Kind.UPKEEP.govKind);
            c.startForegroundService(i);
        } catch (Throwable ignored) { }
    }

    /** Termux finished the merge (WorkService's hooks, job id JOB...): one quiet notice when an adapter gathered enough new rows.
     *  notices: the owner's family preference; open: what the notice opens (Core's page) */
    public static void done(Context c, String out, boolean notices, Intent open) {
        try {
            c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("merge", out == null ? "" : out.length() > 4000 ? out.substring(out.length() - 4000) : out).apply();
            String[] n = LearnRows.notice(LearnRows.ready(out));
            if (n == null || !notices) return;
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            nm.createNotificationChannel(new NotificationChannel(CH, "Adapters worth training again", NotificationManager.IMPORTANCE_LOW));
            Notification.Builder b = new Notification.Builder(c, CH).setSmallIcon(android.R.drawable.stat_notify_sync)
                .setContentTitle(n[0]).setContentText(n[1]).setStyle(new Notification.BigTextStyle().bigText(n[1])).setAutoCancel(true);
            if (open != null) b.setContentIntent(PendingIntent.getActivity(c, NOTE, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            nm.notify(NOTE, b.build());
        } catch (Throwable ignored) { }
    }
}
