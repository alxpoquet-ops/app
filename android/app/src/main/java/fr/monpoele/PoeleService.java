package fr.monpoele;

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

/** Service permanent : garde le programme et le thermomètre actifs, même appli fermée. */
public class PoeleService extends Service {
    static final String CHANNEL = "poele";
    static final int NOTIF_ID = 1;
    private Api api;
    private PowerManager.WakeLock wakeLock;
    private String lastText = "";

    static void start(Context ctx) {
        Intent i = new Intent(ctx, PoeleService.class);
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i);
        else ctx.startService(i);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Poêle", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("État du poêle et du programme");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);

        Notification n = build("Démarrage…");
        if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(NOTIF_ID, n);

        PowerManager pm = getSystemService(PowerManager.class);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MonPoele:boucle");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire();

        Engine engine = Engine.get(this);
        engine.onUpdate = this::updateNotification;
        api = new Api(this, engine);
        try {
            api.start(fi.iki.elonen.NanoHTTPD.SOCKET_READ_TIMEOUT, true);
        } catch (Exception e) {
            // Port déjà pris (ancienne instance) : l'interface utilisera celle-ci.
        }
    }

    private Notification build(String text) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_flame)
            .setContentTitle("Mon Poêle")
            .setContentText(text)
            .setContentIntent(pi)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build();
    }

    private void updateNotification() {
        String text = Engine.get(this).summary();
        if (text.equals(lastText)) return;
        lastText = text;
        getSystemService(NotificationManager.class).notify(NOTIF_ID, build(text));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (api != null) api.stop();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
