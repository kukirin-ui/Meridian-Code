package com.meridian.core.work;

import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;

/** The app on screen now (the last app resumed in the past 15 s), or null: the one place Core asks (the game watch, the
 *  app opener, the Caretaker). Core's helper grants it the usage-stats access it needs (GameWatch.start). */
public final class Front {
    private Front() { }

    public static String app(Context c) {
        try {
            UsageStatsManager u = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            long now = System.currentTimeMillis();
            UsageEvents ev = u.queryEvents(now - 15000, now);
            UsageEvents.Event e = new UsageEvents.Event();
            String last = null;
            while (ev.hasNextEvent()) { ev.getNextEvent(e); if (e.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED) last = e.getPackageName(); }
            return last;
        } catch (Throwable t) { return null; }
    }
}
