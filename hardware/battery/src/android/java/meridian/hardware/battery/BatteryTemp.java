package meridian.hardware.battery;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;

/** The page's batteryTemp, moved unchanged from the old shared Sys.batteryTemp (Chat's SysRead.batteryTemp): tenths of a degree, -1000 when unknown. */
public final class BatteryTemp {
    private BatteryTemp() { }

    public static int read(Context c) {
        try {
            Intent i = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            return i != null ? i.getIntExtra("temperature", -1000) : -1000;
        } catch (Throwable t) { return -1000; }
    }
}
