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
    static final String ALARM_CHANNEL = "alarmes";
    static final int ALARM_NOTIF_ID = 2;
    private int notifiedEpisode;
    private String notifiedNotice;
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
        NotificationChannel alarms = new NotificationChannel(ALARM_CHANNEL, "Alarmes du poêle", NotificationManager.IMPORTANCE_HIGH);
        alarms.setDescription("Alarme du poêle, allumage raté");
        nm.createNotificationChannel(alarms);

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

    /** Prévient tout de suite (son, bandeau) quand le poêle passe en alarme ou ne démarre pas. */
    private void alertIfNeeded() {
        Automation a = Engine.get(this).automation;
        Stove s = Engine.get(this).stove;
        if (a == null || s == null) return;
        String title = null, text = null;
        try {
            org.json.JSONObject info = s.alarmInfo();
            if (info != null && a.alarmEpisode > notifiedEpisode) {
                notifiedEpisode = a.alarmEpisode;
                title = "🚨 Alarme du poêle : " + info.getString("title");
                text = info.getBoolean("resettable")
                    ? "Touchez pour voir quoi faire et réarmer à distance."
                    : (info.getBoolean("safety") ? "Alarme de sécurité : vérification sur place nécessaire."
                    : "Touchez pour voir quoi faire.");
            }
        } catch (Exception ignored) {
        }
        String notice = a.notice;
        if (title == null && notice != null && (notice.startsWith("Le poêle a essayé") || notice.startsWith("Le poêle n'a pas réagi")) && !notice.equals(notifiedNotice)) {
            title = "🔥 Le poêle n'a pas démarré";
            text = "Vérifiez les granulés, la porte et le cendrier.";
        }
        notifiedNotice = notice;
        if (title == null) return;
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, ALARM_CHANNEL)
            .setSmallIcon(R.drawable.ic_flame)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_ALARM)
            .build();
        getSystemService(NotificationManager.class).notify(ALARM_NOTIF_ID, n);
    }

    private void updateNotification() {
        alertIfNeeded();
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
