package app.murmur.reader;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** Foreground service: keeps Murmur's process alive and the CPU awake while books are being converted. */
public class KeepAliveService extends Service {
    static final String CHANNEL = "murmur_convert";
    static final int ID = 4201;
    static boolean running = false;
    private PowerManager.WakeLock wake;

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String title = intent != null && intent.getStringExtra("title") != null ? intent.getStringExtra("title") : "Murmur";
        String text = intent != null && intent.getStringExtra("text") != null ? intent.getStringExtra("text") : "Converting books";
        int progress = intent != null ? intent.getIntExtra("progress", -1) : -1;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Converting books", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        b.setContentTitle(title).setContentText(text).setSmallIcon(android.R.drawable.stat_sys_download)
         .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(pi);
        if (progress >= 0) b.setProgress(100, progress, false); else b.setProgress(0, 0, true);
        Notification n = b.build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(ID, n);
        running = true;
        if (wake == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "murmur:convert");
            wake.acquire(12 * 60 * 60 * 1000L);   // safety limit: 12 hours
        }
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        running = false;
        if (wake != null && wake.isHeld()) wake.release();
        wake = null;
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
