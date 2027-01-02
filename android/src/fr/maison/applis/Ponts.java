package fr.maison.applis;

import android.Manifest;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Ce que les pages ne savent pas faire seules. Mêmes noms que dans leurs anciennes applis : elles n'ont rien à changer. */
final class Ponts {
    private Ponts() {}

    private static void envoyer(Accueil ecran, String texte) {
        ecran.runOnUiThread(() -> ecran.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texte), null)));
    }

    /** window.Calecon (le ménage). */
    static final class Menage {
        private final Accueil ecran;
        Menage(Accueil e) { ecran = e; }
        private SharedPreferences carnet() { return ecran.getSharedPreferences(Facteur.CARNET, Context.MODE_PRIVATE); }
        @JavascriptInterface
        public String nom() { return ecran.getString(R.string.nom_menage); }
        @JavascriptInterface
        public void partager(String texte) { envoyer(ecran, texte); }
        @JavascriptInterface
        public void relier(String serveur, String jeton) {
            carnet().edit().putString("serveur", serveur.startsWith("/") ? ecran.getString(R.string.site) + serveur : serveur).putString("jeton", jeton).apply();
        }
        @JavascriptInterface
        public boolean notifications() {
            return carnet().getBoolean("actif", false) && ecran.getSystemService(NotificationManager.class).areNotificationsEnabled();
        }
        @JavascriptInterface
        public void activer() {
            carnet().edit().putBoolean("actif", true).apply();
            Facteur.embaucher(ecran);
            if (Build.VERSION.SDK_INT >= 33 && ecran.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                ecran.runOnUiThread(() -> ecran.requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1));
        }
        @JavascriptInterface
        public void couper() { carnet().edit().putBoolean("actif", false).apply(); Facteur.remercier(ecran); }
    }

    /** window.TirelireAndroid. */
    static final class Tirelire {
        private final Accueil ecran;
        Tirelire(Accueil e) { ecran = e; }
        @JavascriptInterface
        public void copier(String texte) {
            ecran.runOnUiThread(() -> ecran.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Tirelire", texte)));
        }
        @JavascriptInterface
        public void partager(String texte) { envoyer(ecran, texte); }
        /** Dans Téléchargements ; avant Android 10, par le menu de partage. */
        @JavascriptInterface
        public boolean enregistrer(String nom, String type, String contenu) {
            if (Build.VERSION.SDK_INT < 29) { partager(contenu); return false; }
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, nom);
            v.put(MediaStore.MediaColumns.MIME_TYPE, type);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            try {
                Uri u = ecran.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                try (OutputStream o = ecran.getContentResolver().openOutputStream(u)) { o.write(contenu.getBytes(StandardCharsets.UTF_8)); }
                return true;
            } catch (Exception e) { partager(contenu); return false; }
        }
    }
}
