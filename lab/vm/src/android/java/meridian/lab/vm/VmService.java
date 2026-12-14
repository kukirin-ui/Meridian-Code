package meridian.lab.vm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Keeps Parallel's process alive while its VM runs: a foreground service of type specialUse (Android 14+ needs a type;
 * none of the others describes a virtual machine, https://developer.android.com/develop/background-work/services/fg-service-types#special-use).
 * Start boots the prepared guest on VmLab's worker; the notification says what the VM is doing and has Stop; when the VM
 * ends, for any reason, the service stops itself.
 */
public final class VmService extends Service {
    static final String START = "meridian.lab.vm.START", STOP = "meridian.lab.vm.STOP";
    static final String CH = "meridian-vm";
    static final int NOTE = 7311;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Lab lab = VmLab.get(this);
        if (intent != null && STOP.equals(intent.getAction())) {
            if (VmLab.WORK.run(() -> lab.machine.stop()) != null) lab.console.note("Busy: the stop could not be queued; try again.");
            return START_NOT_STICKY;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.createNotificationChannel(new NotificationChannel(CH, "Android VM", NotificationManager.IMPORTANCE_LOW));
        if (Build.VERSION.SDK_INT >= 34) startForeground(NOTE, note("Starting the VM"), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(NOTE, note("Starting the VM"));
        lab.machine.watch((p, why) -> {
            if (p == Machine.Phase.STOPPED || p == Machine.Phase.FAILED) {
                lab.machine.watch(null);
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
            } else if (nm != null) {
                nm.notify(NOTE, note(p == Machine.Phase.RUNNING ? "The VM is running" : p == Machine.Phase.STOPPING ? "Stopping the VM" : "Starting the VM"));
            }
        });
        String full = VmLab.WORK.run(() -> lab.machine.start(lab.spec()));
        if (full != null) {
            lab.console.note("Busy: the start could not be queued (" + full + ").");
            lab.machine.watch(null);
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private Notification note(String text) {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        Notification.Builder b = new Notification.Builder(this, CH).setSmallIcon(getApplicationInfo().icon)
            .setContentTitle("Android VM · " + Guest.NAME).setContentText(text).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(null, "Stop",
                PendingIntent.getService(this, 1, new Intent(this, VmService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)).build());
        if (open != null) b.setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE));
        return b.build();
    }
}
