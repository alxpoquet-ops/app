package fr.slimenage;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Passe environ tous les quarts d'heure, appli fermée, et affiche ce que l'autre slime a fait. */
public class Facteur extends JobService {
    static final String CARNET = "slimenage";
    private static final String CANAL = "nouvelles";
    private static final int TOURNEE = 1;

    static void embaucher(Context c) {
        c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(TOURNEE, new ComponentName(c, Facteur.class))
            .setPeriodic(15 * 60_000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    }
    static void remercier(Context c) { c.getSystemService(JobScheduler.class).cancel(TOURNEE); }

    @Override
    public boolean onStartJob(JobParameters p) {
        new Thread(() -> {
            try { relever(); } catch (IOException | JSONException | RuntimeException e) { android.util.Log.w("Slimenage", "tournée manquée", e); }
            jobFinished(p, false);
        }).start();
        return true;
    }
    @Override
    public boolean onStopJob(JobParameters p) { return false; }

    private void relever() throws IOException, JSONException {
        SharedPreferences carnet = getSharedPreferences(CARNET, MODE_PRIVATE);
        String serveur = carnet.getString("serveur", "");
        String jeton = carnet.getString("jeton", "");
        if (serveur.isEmpty() || jeton.isEmpty() || !getSystemService(NotificationManager.class).areNotificationsEnabled()) return;
        HttpURLConnection h = (HttpURLConnection) new URL(serveur).openConnection();
        try {
            h.setConnectTimeout(15_000);
            h.setReadTimeout(20_000);
            h.setRequestMethod("POST");
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "text/plain");
            h.getOutputStream().write(new JSONObject().put("op", "notif").put("jeton", jeton).toString().getBytes(StandardCharsets.UTF_8));
            if (h.getResponseCode() != 200) return;
            ByteArrayOutputStream tout = new ByteArrayOutputStream();
            try (InputStream s = h.getInputStream()) {
                byte[] b = new byte[8192];
                for (int n; (n = s.read(b)) > 0 && tout.size() < 200_000; ) tout.write(b, 0, n);
            }
            JSONArray liste = new JSONObject(tout.toString("UTF-8")).optJSONArray("liste");
            for (int i = 0; liste != null && i < liste.length(); i++) afficher(liste.getJSONObject(i));
        } finally {
            h.disconnect();
        }
    }

    private void afficher(JSONObject n) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CANAL, "Nouvelles de la maison", NotificationManager.IMPORTANCE_DEFAULT));
        String tag = n.optString("tag", "nouvelle");
        Intent ouvrir = new Intent(this, Accueil.class).putExtra("ecran", n.optString("url", "/#/").replaceFirst("^/(?!#)", "#/").replaceFirst("^/#", "#"));
        PendingIntent geste = PendingIntent.getActivity(this, tag.hashCode(), ouvrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String corps = n.optString("corps");
        nm.notify(tag, 1, new Notification.Builder(this, CANAL).setSmallIcon(R.drawable.badge).setColor(0xFF2F6BE0)
            .setContentTitle(n.optString("titre")).setContentText(corps).setStyle(new Notification.BigTextStyle().bigText(corps))
            .setContentIntent(geste).setAutoCancel(true).build());
    }
}
