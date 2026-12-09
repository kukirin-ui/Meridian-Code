// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/LearnExport.java, whole file (lines 1-194)
package com.meridian.core.mind;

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

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 3.0.00: what the family learned in use goes to the training data every day, without the owner.
 *
 * The Caretaker's daily task "learn" reads the episodes Core got since the last export (every app's work: a command that ran,
 * a file that checked, a fix the Sandbox proved, an answer the teacher judged) and keeps only work that may train an adapter:
 * VERIFIED work (a result with evidence) and the teacher's judged answers. They are written as chat-format JSONL, one file per
 * adapter slot, to Download/meridian-train/train_slot_yyyyMMddHHmm.jsonl (the same rows Chat's Export training data writes).
 * Then Core asks Termux to run tools/learn_daily.sh from the owner's clone, which merges them into the training data
 * (tools/slot_data.py exports: no duplicates, nothing that looks like a key), commits and pushes, and tells the owner when an
 * adapter has gathered enough new rows to be worth training again. Nothing leaves the phone except through the owner's own
 * git push to the owner's private repository.
 */
public final class LearnExport {
    private LearnExport() { }

    static final String PREFS = "meridian-learn";
    static final String DIR = "Download/meridian-train/";

    /** work that may train: verified (a result with evidence), or the teacher's judged answer; failed and unknown never */
    static boolean trainable(JSONObject e) {
        return e != null && !ownWords(e.optString("app", "")) && trainable(e.optString("slot", ""), e.optString("prompt", ""), e.optString("reply", ""),
            e.optString("trust", ""), e.optString("teacher", ""), e.optDouble("reward", -1));
    }

    /**
     * 3.0.00 privacy: the owner's own words stay on the phone. Chat's episodes hold what the owner typed, so they never go
     * into the export (which ends in a git push); Parallel's and the Sandbox's work (generated code and its proof) does.
     */
    static boolean ownWords(String app) { return "chat".equals(app) || "nullcloud".equals(app); }

    static boolean trainable(String slot, String prompt, String reply, String trust, String teacher, double reward) {
        if (prompt == null || reply == null || prompt.trim().isEmpty() || reply.trim().isEmpty()) return false;
        if (slot == null || !slot.matches("[a-z][a-z-]{1,31}")) return false;
        if ("VERIFIED".equals(trust) && reward >= 1) return true;
        return reward >= 0.8 && teacher != null && !teacher.trim().isEmpty();
    }

    /** one training row, as Chat's export writes it; null when the episode may not train */
    static String line(JSONObject e) throws Exception {
        if (!trainable(e)) return null;
        JSONArray msgs = new JSONArray()
            .put(new JSONObject().put("role", "user").put("content", e.getString("prompt")))
            .put(new JSONObject().put("role", "assistant").put("content", e.getString("reply")));
        return new JSONObject().put("messages", msgs).put("slot", e.getString("slot")).put("id", e.optString("id", ""))
            .put("app", e.optString("app", "")).put("model", e.optString("model", "")).put("trust", e.optString("trust", ""))
            .put("outcome", e.optDouble("reward", 0) >= 1 ? "pass" : "teacher").toString();
    }

    /** the rows of one page, grouped by slot */
    static Map<String, StringBuilder> group(JSONArray rows, Map<String, StringBuilder> into) throws Exception {
        for (int i = 0; i < rows.length(); i++) {
            JSONObject e = rows.optJSONObject(i);
            String l = line(e);
            if (l == null) continue;
            StringBuilder b = into.get(e.getString("slot"));
            if (b == null) into.put(e.getString("slot"), b = new StringBuilder());
            b.append(l).append('\n');
        }
        return into;
    }

    /** how many episodes came in since the last export (the task's urgency) */
    static long waiting(Context c) {
        try {
            long since = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("since", 0);
            List<JSONObject> r = Mind.sql(c, "SELECT COUNT(*) FROM episode WHERE n>?", new Object[] { since }, "%n");
            return r.isEmpty() ? 0 : r.get(0).optLong("n", 0);
        } catch (Throwable t) { return 0; }
    }

    /** the daily run: export, then ask Termux to merge; returns what it did */
    static String run(Context c) throws Exception {
        SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long since = sp.getLong("since", 0), seen = 0;
        Map<String, StringBuilder> by = new LinkedHashMap<>();
        for (int page = 0; page < 200; page++) {
            JSONObject res;
            synchronized (Mind.class) { Mind.sql(c, "SELECT 1", null, "%x"); res = Mind.episodes(new JSONObject().put("since", since).put("limit", 500)); }
            JSONArray rows = res.optJSONArray("rows");
            if (rows != null) { group(rows, by); seen += rows.length(); }
            long next = res.optLong("next", since);
            if (next <= since || !res.optBoolean("more", false)) { since = Math.max(since, next); break; }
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

    /** Termux runs the owner's merge script when the clone is there (the same way the Caretaker clears session scripts) */
    static void merge(Context c) {
        try {
            Intent i = new Intent(com.meridian.core.work.WorkService.ACTION).setClass(c, com.meridian.core.work.WorkService.class)
                .putExtra("kind", "termux").putExtra("app", "core").putExtra("id", "care-learn-" + System.currentTimeMillis())
                .putExtra("script", "s=\"$HOME/300-foundation/tools/learn_daily.sh\"; [ -f \"$s\" ] && sh \"$s\" || echo \"no clone at ~/300-foundation: exported only\"");
            c.startForegroundService(i);
        } catch (Throwable ignored) { }
    }

    static final String CH = "core_learn";
    static final int NOTE = 7311;
    static final Pattern READY = Pattern.compile("(?m)^ready ([a-z][a-z-]{1,31}) (\\d+)$");

    /** the slots tools/learn_daily.sh says are worth training again ("ready <slot> <new rows>", one a line) */
    static List<String[]> ready(String out) {
        List<String[]> r = new ArrayList<>();
        if (out == null) return r;
        Matcher m = READY.matcher(out);
        while (m.find()) r.add(new String[] { m.group(1), m.group(2) });
        return r;
    }

    /** the notice text for those slots; null when none is ready */
    static String[] notice(List<String[]> ready) {
        if (ready.isEmpty()) return null;
        StringBuilder b = new StringBuilder();
        for (String[] s : ready) b.append(b.length() == 0 ? "" : ", ").append(s[0]).append(" +").append(s[1]);
        String title = ready.size() == 1 ? "The " + ready.get(0)[0] + " adapter is worth training again" : ready.size() + " adapters are worth training again";
        return new String[] { title, "New verified rows learned in use: " + b + ". They are in the training data on 300-foundation." };
    }

    /** Termux finished the merge (TermuxDone): one quiet notice when an adapter gathered enough new rows */
    public static void done(Context c, String out) {
        try {
            String[] n = notice(ready(out));
            c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("merge", out == null ? "" : out.length() > 4000 ? out.substring(out.length() - 4000) : out).apply();
            if (n == null) return;
            boolean notices = true;
            try { notices = new JSONObject(new com.meridian.core.settings.FamilyPrefs(c).json()).optBoolean("notices", true); } catch (Throwable t) { }
            if (!notices) return;
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            nm.createNotificationChannel(new NotificationChannel(CH, "Adapters worth training again", NotificationManager.IMPORTANCE_LOW));
            Intent open = new Intent(c, com.meridian.hub.HubActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pi = PendingIntent.getActivity(c, NOTE, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder b = new Notification.Builder(c, CH).setSmallIcon(app.meridian.core.R.drawable.ic_stat_meridian)
                .setContentTitle(n[0]).setContentText(n[1]).setStyle(new Notification.BigTextStyle().bigText(n[1]))
                .setContentIntent(pi).setAutoCancel(true);
            nm.notify(NOTE, b.build());
        } catch (Throwable ignored) { }
    }
}
