package com.meridian.core.work;

import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;

/** The app on screen now (the last app resumed in the past 15 s), or null: the one place Core asks (the game watch, the
 *  app opener, the Caretaker). Core's helper grants it the usage-stats access it needs (GameWatch.start). */
public final class Front {
    private Front() { }

    private static String seen; private static long at;

    /** the app that came to the front last. Android tells only changes: an app that stays there says nothing, so what was seen
     *  before stands (asked for the last seconds alone, an app open for longer looked closed). null: nothing seen, or not allowed */
    public static synchronized String app(Context c) {
        try {
            UsageStatsManager u = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            long now = System.currentTimeMillis();
            UsageEvents ev = u.queryEvents(at == 0 || at > now ? now - 6 * 3_600_000L : at - 15_000, now);   /* events may come a little late */
            UsageEvents.Event e = new UsageEvents.Event();
            String last = seen;
            while (ev.hasNextEvent()) { ev.getNextEvent(e); if (e.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED) last = e.getPackageName(); }
            seen = last; if (last != null) at = now;
            return last;
        } catch (Throwable t) { return null; }
    }
}
