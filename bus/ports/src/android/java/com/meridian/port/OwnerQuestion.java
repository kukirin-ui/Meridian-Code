package com.meridian.port;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;

/**
 * One question to the owner, as a notification: Allow and Don't allow, or a written answer. The one way every part without a screen
 * asks (front/shell EngineService for the Coder, peer/online for an agent outside). Only one question of an asker is open at a time;
 * a button of an older one does nothing. Swiped away is no. Allow needs the phone unlocked. Used on the main thread.
 */
public final class OwnerQuestion {
    public interface Said { void said(String id, boolean yes, String text); }
    private static final int SHOWN = 3500;
    private final Context c; private final String channel, name, about, waiting, action; private final int note;
    private BroadcastReceiver taps; private String open = ""; private Said to; private String more = ""; private java.util.List<String> offered = new java.util.ArrayList<>();

    /** channel: its id, the name and what it is for, as Android's settings show them; note: the notification's own number */
    public OwnerQuestion(Context c, String channel, String name, String about, int note, String waiting) {
        this.c = c; this.channel = channel; this.name = name; this.about = about; this.note = note; this.waiting = waiting; action = "com.meridian.OWNER." + channel;
    }

    /** may a question be shown: notifications allowed for the app, and this channel not switched off */
    public boolean can() {
        NotificationManager n = notes(); if (n == null || !n.areNotificationsEnabled()) return false;
        NotificationChannel h = channel(n); return h != null && h.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }
    public void show(String id, boolean answer, String title, String text, Said said) { show(id, answer, title, text, "", said); }
    /** longer: a second yes that reaches further, in its own words ("" for none); it comes back as the text */
    public void show(String id, boolean answer, String title, String text, String longer, Said said) {
        NotificationManager n = notes(); if (n == null) { said.said(id, false, ""); return; }
        listen(); channel(n); open = id; to = said; more = longer;
        String cut = text.length() > SHOWN ? text.substring(0, SHOWN) + "\n… " + (text.length() - SHOWN) + " more characters. Tap to open the app: there it stands whole, with Allow under it." : text;
        Notification.Builder b = new Notification.Builder(c, channel).setSmallIcon(c.getApplicationInfo().icon).setContentTitle(title)
            .setContentText(text.isEmpty() ? waiting : text.split("\n", 2)[0]).setStyle(new Notification.BigTextStyle().bigText(cut))
            .setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(true);
        if (answer) {
            Notification.Action.Builder a = new Notification.Action.Builder(null, "Answer", tap(id, "answer", 3, true)).addRemoteInput(new RemoteInput.Builder("text").setLabel("Your answer").build());
            b.addAction(locked(a).build());
        } else {
            if (text.length() <= SHOWN) b.addAction(locked(new Notification.Action.Builder(null, "Allow", tap(id, "yes", 1, false))).build());
            if (text.length() <= SHOWN && !longer.isEmpty()) b.addAction(locked(new Notification.Action.Builder(null, longer, tap(id, "more", 8, false))).build());
            b.addAction(new Notification.Action.Builder(null, "Don't allow", tap(id, "no", 2, false)).build());
        }
        Intent app = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (app != null) b.setContentIntent(PendingIntent.getActivity(c, note * 10 + 5, app, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        b.setDeleteIntent(tap(id, "no", 4, false));
        try { n.notify(note, b.build()); } catch (RuntimeException e) { Log.w("MeridianOwner", "the question could not be shown", e); end(id, false, ""); }
    }
    /** words of an agent with the answers it offers and a written one; answer false: only to read, a tap opens `goes`. No button here allows anything */
    public void tell(String id, String title, String text, boolean answer, java.util.List<String> offers, Intent goes, Said said) {
        NotificationManager n = notes(); if (n == null) { said.said(id, false, ""); return; }
        listen(); channel(n); open = id; to = said; offered = offers;
        Notification.Builder b = new Notification.Builder(c, channel).setSmallIcon(c.getApplicationInfo().icon).setContentTitle(title).setContentText(text.split("\n", 2)[0]).setStyle(new Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_MESSAGE).setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(answer).setAutoCancel(!answer);
        if (answer) {
            for (int i = 0; i < Math.min(2, offers.size()); i++) b.addAction(locked(new Notification.Action.Builder(null, offers.get(i), tap(id, "offer" + i, 6 + i, false))).build());
            b.addAction(locked(new Notification.Action.Builder(null, "Write", tap(id, "answer", 3, true)).addRemoteInput(new RemoteInput.Builder("text").setLabel("Your answer").build())).build());
        }
        if (goes != null) b.setContentIntent(PendingIntent.getActivity(c, note * 10 + 5, goes, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        b.setDeleteIntent(tap(id, "no", 4, false));
        try { n.notify(note, b.build()); } catch (RuntimeException e) { Log.w("MeridianOwner", "the words could not be shown", e); end(id, false, ""); }
    }
    public void drop() { open = ""; to = null; NotificationManager n = notes(); if (n != null) n.cancel(note); }
    public void close() {
        drop();
        try { if (taps != null) c.unregisterReceiver(taps); } catch (RuntimeException e) { Log.w("MeridianOwner", "the receiver was gone already", e); }
        taps = null;
    }

    private void end(String id, boolean yes, String text) { Said s = to; drop(); if (s != null) s.said(id, yes, text); }
    private NotificationManager notes() { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }
    private NotificationChannel channel(NotificationManager n) {
        NotificationChannel h = n.getNotificationChannel(channel);
        if (h != null) return h;
        h = new NotificationChannel(channel, name, NotificationManager.IMPORTANCE_HIGH); h.setDescription(about); n.createNotificationChannel(h);
        return n.getNotificationChannel(channel);
    }
    /** a change is allowed only by the one who can unlock the phone (Android 12 and newer ask for it; below, onReceive checks) */
    private static Notification.Action.Builder locked(Notification.Action.Builder a) { if (Build.VERSION.SDK_INT >= 31) a.setAuthenticationRequired(true); return a; }
    private PendingIntent tap(String id, String what, int code, boolean typed) {
        Intent i = new Intent(action).setPackage(c.getPackageName()).putExtra("id", id).putExtra("what", what);
        return PendingIntent.getBroadcast(c, note * 10 + code, i, PendingIntent.FLAG_UPDATE_CURRENT | (typed && Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : typed ? 0 : PendingIntent.FLAG_IMMUTABLE));
    }
    private void listen() {
        if (taps != null) return;
        taps = new BroadcastReceiver() {
            @Override public void onReceive(Context x, Intent i) {
                String id = i.getStringExtra("id"), what = i.getStringExtra("what");
                if (id == null || !id.equals(open)) return;
                KeyguardManager k = (KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE);
                if (!"no".equals(what) && k != null && k.isDeviceLocked()) return;
                Bundle t = RemoteInput.getResultsFromIntent(i); CharSequence s = t == null ? null : t.getCharSequence("text");
                String offer = "offer0".equals(what) && offered.size() > 0 ? offered.get(0) : "offer1".equals(what) && offered.size() > 1 ? offered.get(1) : "";
                end(id, "yes".equals(what) || "more".equals(what), "more".equals(what) ? more : !offer.isEmpty() ? offer : s == null ? "" : s.toString());
            }
        };
        IntentFilter f = new IntentFilter(action);
        if (Build.VERSION.SDK_INT >= 33) c.registerReceiver(taps, f, Context.RECEIVER_NOT_EXPORTED); else c.registerReceiver(taps, f, "com.meridian.permission.FAMILY_PREFS", null);   /* older Androids know no "not exported": only the family's own */
    }
}
