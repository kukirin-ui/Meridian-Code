package com.meridian.nullcloud;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.net.Uri;
import android.os.Bundle;

import org.json.JSONObject;

import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 3.0.00: the Morning Radar. Once a day, early in the morning, NullCloud reads a short list of public feeds (RSS and Atom)
 * about what the suite is built on (llama.cpp, Termux, Android, on-device models) and puts each new item into Meridian
 * Core's shared data (namespace radar.item), where every app reads it (meridian-pulse.js ranks it against the One Knowledge
 * Tree). No model, no account, no cookie: one plain GET per feed.
 *
 * Each source is on its own: one that fails or times out does not stop the others, and the run's report (radar.meta / last)
 * says which ones failed and why. The internet switch is obeyed (com.meridian.port.Net): with this app's switch or the
 * family's master switch off, nothing is fetched and the report says so. Items older than 21 days are removed.
 *
 * When: Android does not let a periodic job choose its hour, so the job wakes every 6 hours (with a network) and runs on
 * the first wake after 05:00 of a day it has not run yet: the morning, once a day. The job is persisted (it comes back after
 * a reboot). NullCloud schedules it when it opens (MeridianStudio.radar("schedule")); "now" runs it at once.
 */
public final class NcRadar extends JobService {
    static final int JOB = 5301;
    static final Uri CORE = Uri.parse("content://com.meridian.core.data");
    static final long DAY = 24L * 3600 * 1000, KEEP = 7 * DAY;
    static final int PER_FEED = 25, READ_MS = 15000, MOST = 240;   /* MOST: every app reads the whole list in one call to Core */

    /** name, feed, area (the One Knowledge Tree's area the source is about) */
    static final String[][] FEEDS = {
        { "llama.cpp releases", "https://github.com/ggml-org/llama.cpp/releases.atom", "localai" },
        { "Termux releases", "https://github.com/termux/termux-app/releases.atom", "termux" },
        { "Termux packages", "https://github.com/termux/termux-packages/releases.atom", "termux" },
        { "whisper.cpp releases", "https://github.com/ggml-org/whisper.cpp/releases.atom", "localai" },
        { "Android Developers", "https://android-developers.googleblog.com/feeds/posts/default", "android" },
        { "Hacker News", "https://news.ycombinator.com/rss", "general" },
        { "arXiv cs.CL", "https://rss.arxiv.org/rss/cs.CL", "localai" },
        { "Phoronix", "https://www.phoronix.com/rss.php", "general" }
    };

    /* ---------------------------------------------------------------- scheduling */

    static String schedule(Context c) {
        try {
            JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return "no scheduler";
            JobInfo had = js.getPendingJob(JOB);
            if (had != null && had.isPersisted()) return "scheduled";
            js.schedule(new JobInfo.Builder(JOB, new ComponentName(c, NcRadar.class))
                .setPeriodic(6L * 3600 * 1000, 3600L * 1000)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true).build());
            return "scheduled";
        } catch (Throwable t) { return "not scheduled: " + t.getMessage(); }
    }

    @Override
    public boolean onStartJob(final JobParameters p) {
        new Thread(new Runnable() { public void run() {
            try { if (due(getApplicationContext())) collect(getApplicationContext()); rank(getApplicationContext()); } catch (Throwable ignored) { android.util.Log.w("fetch.studio", "the collection failed", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            jobFinished(p, false);
        } }, "nc-radar").start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return true; }

    /** the morning, once a day: after 05:00 and not yet today */
    static boolean due(Context c) {
        Calendar now = Calendar.getInstance();
        if (now.get(Calendar.HOUR_OF_DAY) < 5) return false;
        long last = 0;
        try { String v = list(c, "radar.meta").optString("last", ""); if (!v.isEmpty()) last = new JSONObject(v).optLong("at", 0); } catch (Throwable ignored) { android.util.Log.w("fetch.studio", "a stored record was not JSON", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        Calendar l = Calendar.getInstance(); l.setTimeInMillis(last);
        return last == 0 || l.get(Calendar.YEAR) != now.get(Calendar.YEAR) || l.get(Calendar.DAY_OF_YEAR) != now.get(Calendar.DAY_OF_YEAR);
    }

    /* ---------------------------------------------------------------- one run */

    static synchronized JSONObject collect(Context c) {
        JSONObject report = new JSONObject();
        long now = System.currentTimeMillis();
        int added = 0;
        List<String> failed = new ArrayList<String>();
        try {
            if (!com.meridian.port.Net.allowed(c, FEEDS[0][1])) {
                report.put("at", now).put("added", 0).put("offline", true).put("why", "The internet is switched off (this app or the family's master switch): nothing was fetched.");
                put(c, "radar.meta", "last", report.toString());
                return report;
            }
            java.util.Set<String> have = new java.util.HashSet<String>();
            JSONObject old = list(c, "radar.item");
            java.util.Iterator<String> it = old.keys();
            List<long[]> age = new ArrayList<long[]>(); List<String> keys = new ArrayList<String>();
            while (it.hasNext()) {
                String k = it.next(); have.add(k);
                long seen = now, at = now;
                try { JSONObject o = new JSONObject(old.getString(k)); seen = o.optLong("seen", now); at = o.optLong("at", seen); } catch (org.json.JSONException e) { android.util.Log.w("fetch.studio", "a stored item was not JSON", e); }
                if (now - seen > KEEP || now - at > KEEP) del(c, "radar.item", k);
                else { age.add(new long[] { at, keys.size() }); keys.add(k); }
            }
            /* the newest MOST stay */
            java.util.Collections.sort(age, (x, y) -> Long.compare(y[0], x[0]));
            for (int i = MOST; i < age.size(); i++) del(c, "radar.item", keys.get((int) age.get(i)[1]));
            for (String[] f : FEEDS) {
                try {
                    String r = NcNet.quickGet(f[1], READ_MS);
                    int bar = r.indexOf('|'), code = bar > 0 ? Integer.parseInt(r.substring(0, bar)) : 0;
                    if (code < 200 || code >= 300) { failed.add(f[0] + " (HTTP " + code + ")"); continue; }
                    int n = 0;
                    for (String[] item : items(r.substring(bar + 1))) {
                        if (n++ >= PER_FEED) break;
                        String key = key(item[1]);
                        long at = date(item[2], now);
                        if (have.contains(key) || now - at > KEEP) continue;   /* a feed also lists what is months old: that is no news */
                        JSONObject o = new JSONObject().put("title", item[0]).put("url", item[1]).put("at", at).put("text", item[3])
                            .put("src", f[0]).put("area", f[2]).put("seen", now);
                        put(c, "radar.item", key, o.toString()); have.add(key); added++;
                    }
                } catch (Throwable t) { failed.add(f[0] + " (" + t.getClass().getSimpleName() + ")"); }
            }
            report.put("at", now).put("added", added).put("sources", FEEDS.length).put("failed", new org.json.JSONArray(failed));
        } catch (Throwable t) {
            try { report.put("at", now).put("added", added).put("why", String.valueOf(t.getMessage())); } catch (Throwable ignored) { android.util.Log.w("fetch.studio", "a field was not written", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        }
        put(c, "radar.meta", "last", report.toString());
        return report;
    }

    /**
     * How close each new item is to the One Knowledge Tree: Core's own search, once per item, here on the collector's thread with
     * a breath between two. The best card goes into the item (near: {id, cover, score}; {} when no card is close), so no page has
     * to search for it (meridian-pulse.js radar). Core away: the rest waits for the next run.
     */
    static synchronized void rank(Context c) {
        JSONObject all = list(c, "radar.item");
        java.util.Iterator<String> it = all.keys();
        while (it.hasNext()) {
            String k = it.next();
            try {
                JSONObject o = new JSONObject(all.getString(k));
                if (o.has("near")) continue;
                Bundle b = call(c, "engine.pack", "engine", null, new JSONObject().put("op", "search").put("q", o.optString("title") + " " + o.optString("text")).toString());
                String v = b == null ? null : b.getString("v");
                if (v == null) return;
                org.json.JSONArray hits = new JSONObject(v).optJSONArray("hits");
                if (hits == null) return;
                JSONObject h = hits.optJSONObject(0);
                put(c, "radar.item", k, o.put("near", h == null ? new JSONObject() : new JSONObject().put("id", h.optString("id")).put("cover", h.optDouble("cover", 0)).put("score", h.optDouble("score", 0))).toString());
                Thread.sleep(80);
            } catch (org.json.JSONException e) { android.util.Log.w("fetch.studio", "an item was not ranked", e); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); return; }
        }
    }

    /* ---------------------------------------------------------------- the feed, without a parser library */

    static final Pattern ENTRY = Pattern.compile("<(item|entry)\\b[\\s\\S]*?</\\1>", Pattern.CASE_INSENSITIVE);
    static final Pattern TITLE = Pattern.compile("<title[^>]*>([\\s\\S]*?)</title>", Pattern.CASE_INSENSITIVE);
    static final Pattern LINK_HREF = Pattern.compile("<link[^>]*href=\"([^\"]+)\"", Pattern.CASE_INSENSITIVE);
    static final Pattern LINK = Pattern.compile("<link[^>]*>([\\s\\S]*?)</link>", Pattern.CASE_INSENSITIVE);
    static final Pattern DATE = Pattern.compile("<(updated|published|pubDate|dc:date)[^>]*>([\\s\\S]*?)</\\1>", Pattern.CASE_INSENSITIVE);
    static final Pattern TEXT = Pattern.compile("<(summary|description|content)[^>]*>([\\s\\S]*?)</\\1>", Pattern.CASE_INSENSITIVE);

    /** title, link, date, a short text: one per item or entry */
    static List<String[]> items(String xml) {
        List<String[]> out = new ArrayList<String[]>();
        Matcher m = ENTRY.matcher(xml);
        while (m.find()) {
            String e = m.group();
            String title = clean(first(TITLE, e, 1)), link = first(LINK_HREF, e, 1);
            if (link.isEmpty()) link = clean(first(LINK, e, 1));
            if (title.isEmpty() || !link.startsWith("http")) continue;
            String text = clean(first(TEXT, e, 2));
            out.add(new String[] { title.length() > 200 ? title.substring(0, 200) : title, link, clean(first(DATE, e, 2)), text.length() > 300 ? text.substring(0, 300) : text });
        }
        return out;
    }
    static String first(Pattern p, String s, int g) { Matcher m = p.matcher(s); return m.find() ? m.group(g) : ""; }
    static String clean(String s) {
        s = s.replace("<![CDATA[", "").replace("]]>", "");
        s = s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", "\"").replaceAll("&#39;", "'").replaceAll("&amp;", "&");
        return s.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
    }
    static long date(String s, long dflt) {
        String[] fmts = { "yyyy-MM-dd'T'HH:mm:ssXXX", "yyyy-MM-dd'T'HH:mm:ss'Z'", "EEE, dd MMM yyyy HH:mm:ss Z", "EEE, dd MMM yyyy HH:mm:ss zzz" };
        for (String f : fmts) {
            try {
                java.text.SimpleDateFormat d = new java.text.SimpleDateFormat(f, java.util.Locale.US);
                if (f.endsWith("'Z'")) d.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
                return d.parse(s).getTime();
            } catch (Throwable ignored) { /* This date pattern did not match; the next pattern is tried. https://developer.android.com/reference/java/text/DateFormat#parse(java.lang.String) */ }
        }
        return dflt;
    }
    static String key(String url) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(url.getBytes("UTF-8"));
            StringBuilder b = new StringBuilder(); for (int i = 0; i < 10; i++) b.append(String.format("%02x", h[i]));
            return b.toString();
        } catch (Throwable t) { return Integer.toHexString(url.hashCode()); }
    }

    /* ---------------------------------------------------------------- Core's shared data */

    static Bundle call(Context c, String method, String ns, String k, String v) {
        Bundle x = new Bundle(); if (k != null) x.putString("k", k); if (v != null) x.putString("v", v);
        try { return c.getContentResolver().call(CORE, method, ns, x); } catch (Throwable t) { return null; }
    }
    static void put(Context c, String ns, String k, String v) { call(c, "put", ns, k, v); }
    static void del(Context c, String ns, String k) { call(c, "del", ns, k, null); }
    static JSONObject list(Context c, String ns) {
        Bundle b = call(c, "list", ns, null, null);
        try { return new JSONObject(b == null || b.getString("v") == null ? "{}" : b.getString("v")); } catch (Throwable t) { return new JSONObject(); }
    }
}
