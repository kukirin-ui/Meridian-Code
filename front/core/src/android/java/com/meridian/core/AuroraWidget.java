package com.meridian.core;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

import meridian.checks.health.Glance;
import meridian.checks.health.PortProbe;
import meridian.bus.ports.Ports;

/**
 * Core's home-screen widget (M6): "Ask Aurora" (opens her window where she lives, AuroraOpen), the phone's temperature
 * (hardware/battery BatteryTemp) and the main model's state (care/health PortProbe on the generated main-model port), in plain words from
 * care/health Glance. Android refreshes it every 30 minutes and a tap on it refreshes it; the readings are taken off the
 * main thread.
 */
public class AuroraWidget extends AppWidgetProvider {
    static final int MAIN_PORT = Ports.named("main");
    static final String REFRESH = "com.meridian.core.WIDGET_REFRESH";

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { refresh(c, m, ids); }

    @Override public void onReceive(Context c, Intent i) {
        super.onReceive(c, i);
        if (REFRESH.equals(i.getAction())) {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            refresh(c, m, m.getAppWidgetIds(new android.content.ComponentName(c, AuroraWidget.class)));
        }
    }

    void refresh(final Context c, final AppWidgetManager m, final int[] ids) {
        final PendingResult done = goAsync();
        new Thread(() -> {
            try {
                String temp = Glance.temperature(meridian.hardware.battery.BatteryTemp.read(c));
                String model = Glance.model(PortProbe.probe(PortProbe.JDK, MAIN_PORT, "Main model", false));
                for (int id : ids) m.updateAppWidget(id, views(c, temp, model));
            } catch (Exception ignored) {
                android.util.Log.w("front.core", "the widget was not updated", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */
            } finally { done.finish(); }
        }, "meridian-widget").start();
    }

    /** a resource by name: the build makes no R class (tools/build/build-app.sh compiles the Java before aapt2 links) */
    static int res(Context c, String type, String name) { return c.getResources().getIdentifier(name, type, c.getPackageName()); }

    static RemoteViews views(Context c, String temp, String model) {
        RemoteViews v = new RemoteViews(c.getPackageName(), res(c, "layout", "widget_aurora"));
        v.setTextViewText(res(c, "id", "w_temp"), temp);
        v.setTextViewText(res(c, "id", "w_model"), model);
        v.setOnClickPendingIntent(res(c, "id", "w_ask"), PendingIntent.getActivity(c, 0, new Intent(c, AuroraOpen.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        v.setOnClickPendingIntent(res(c, "id", "w_info"), PendingIntent.getBroadcast(c, 1, new Intent(REFRESH).setPackage(c.getPackageName()), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        return v;
    }
}
