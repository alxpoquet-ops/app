package fr.maison.applis;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.CipherInputStream;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONObject;

/**
 * Les mises à jour des vraies applis : le poêle, et celle-ci. On regarde à l'ouverture. Android demande un accord la première
 * fois ; ensuite (Android 12 et plus), tout se fait sans rien demander. Un fichier signé par quelqu'un d'autre est refusé.
 */
final class Mises {
    private static final String TELECOMMANDE = "fr.monpoele.telecommande", PILOTE = "fr.monpoele";
    private static final String SIGNATURE_POELE = "5fc29421f8c7d4275146905d9b9263edf51f9c9de3317b1a60905f8a3c21d1f9";
    private static final String TAG = "Applis";
    private static final int ACCORD = 7;
    private static Mises courante;

    private final Accueil ecran;
    private final PackageManager pm;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService fil = Executors.newSingleThreadExecutor();
    private final Map<String, File> pretes = new ConcurrentHashMap<>();
    private volatile String aOuvrir;
    private volatile boolean enCours;
    private long derniere;

    Mises(Accueil e) { ecran = e; pm = e.getPackageManager(); courante = this; }
    void fermer() { fil.shutdown(); if (courante == this) courante = null; }

    private interface Travail { void faire() throws Exception; }
    private void lancer(Travail t) {
        if (fil.isShutdown()) return;
        fil.execute(() -> { try { t.faire(); } catch (Exception e) { Log.w(TAG, "mise à jour remise à plus tard", e); } });
    }

    private long version(String paquet) {
        try { PackageInfo i = pm.getPackageInfo(paquet, 0); return Build.VERSION.SDK_INT >= 28 ? i.getLongVersionCode() : i.versionCode; }
        catch (PackageManager.NameNotFoundException e) { return -1; }
    }

    /** À l'ouverture : ce qui a changé est pris, et installé tout de suite si Android le permet sans question. */
    void verifier() {
        if (derniere > 0 && SystemClock.elapsedRealtime() - derniere < 5 * 60_000L) return;
        derniere = SystemClock.elapsedRealtime();
        lancer(() -> {
            JSONObject c = reglages();
            String moi = ecran.getPackageName();
            if (c.optLong("moi") > version(moi)) prendre(moi, adresseDe(c, moi), false);
            if (pretes.containsKey(moi) && !sansQuestion(moi)) main.post(this::demanderPourMoi);
            long derniere = -1;
            for (String paquet : new String[] {TELECOMMANDE, PILOTE}) {
                long ici = version(paquet);
                if (ici < 0) continue;
                if (derniere < 0) derniere = versionPoele(c);
                if (derniere <= ici) continue;
                File f = prendre(paquet, adresseDe(c, paquet), false);
                // Celui qui pilote le poêle redémarre en se mettant à jour : seulement quand on touche sa case, jamais dans le dos.
                if (f != null && paquet.equals(TELECOMMANDE) && sansQuestion(paquet)) installer(paquet, f, true);
            }
        });
    }

    /** L'appli elle-même se remplace quand on la quitte, pour ne pas se fermer sous les doigts. */
    void enPartant() {
        String moi = ecran.getPackageName();
        File f = pretes.get(moi);
        if (f != null && sansQuestion(moi)) lancer(() -> installer(moi, f, true));
    }

    private void demanderPourMoi() {
        String moi = ecran.getPackageName();
        File f = pretes.get(moi);
        if (f == null || !ecran.surAccueil() || ecran.isDestroyed()) return;
        SharedPreferences s = ecran.getSharedPreferences("mises", Context.MODE_PRIVATE);
        if (s.getLong("demande", 0) > System.currentTimeMillis() - 86_400_000L) return; // une fois par jour au plus
        s.edit().putLong("demande", System.currentTimeMillis()).apply();
        if (pm.canRequestPackageInstalls()) lancer(() -> installer(moi, f, false));
        else reglageAndroid();
    }

    /** La case Poêle : ouvre l'appli du poêle. Si elle manque ou si une version attend, on l'installe d'abord. */
    void poele() {
        String paquet = version(TELECOMMANDE) >= 0 ? TELECOMMANDE : version(PILOTE) >= 0 ? PILOTE : null;
        if (paquet != null && !pretes.containsKey(paquet)) { ouvrir(paquet); return; }
        if (enCours) return;
        aOuvrir = paquet == null ? TELECOMMANDE : paquet;
        if (pm.canRequestPackageInstalls()) installerEtOuvrir(); else reglageAndroid();
    }

    private void reglageAndroid() {
        try { ecran.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ecran.getPackageName())), ACCORD); }
        catch (RuntimeException e) { Log.w(TAG, "réglage introuvable", e); finir(); }
    }

    /** Retour du réglage Android « Autoriser cette source ». */
    void accord(int code) {
        if (code != ACCORD) return;
        boolean oui = pm.canRequestPackageInstalls();
        if (aOuvrir != null) { if (oui) installerEtOuvrir(); else finir(); return; }
        File f = pretes.get(ecran.getPackageName());
        if (oui && f != null) lancer(() -> installer(ecran.getPackageName(), f, false));
    }

    private void installerEtOuvrir() {
        String paquet = aOuvrir;
        enCours = true;
        ecran.avancement(4);
        lancer(() -> {
            try {
                File f = pretes.get(paquet);
                if (f == null) f = prendre(paquet, adresseDe(reglages(), paquet), true);
                if (f == null) { finir(); return; }
                installer(paquet, f, false);
            } catch (Exception e) { finir(); throw e; }
        });
    }

    /** Fini, ou refusé : si l'appli est là, on l'ouvre quand même. */
    private void finir() {
        enCours = false;
        ecran.avancement(0);
        String p = aOuvrir;
        aOuvrir = null;
        main.post(() -> {
            if (p == null || ecran.isDestroyed()) return;
            if (version(p) >= 0) ouvrir(p); else android.widget.Toast.makeText(ecran, "Le poêle n’a pas pu s’installer.", android.widget.Toast.LENGTH_LONG).show();
        });
    }

    private void ouvrir(String paquet) {
        Intent i = pm.getLaunchIntentForPackage(paquet);
        if (i != null) ecran.startActivity(i);
    }

    // ---- Télécharger et contrôler

    private JSONObject reglages() throws Exception {
        return new JSONObject(lire(ecran.getString(R.string.site) + Accueil.DOSSIER + "appli/telephone.json?" + System.currentTimeMillis()));
    }
    private String adresseDe(JSONObject c, String paquet) throws Exception {
        if (paquet.equals(ecran.getPackageName())) return ecran.getString(R.string.site) + Accueil.DOSSIER + "appli/applis.bin?" + c.optLong("moi");
        return ecran.getString(R.string.poele) + c.getJSONObject("poele").getString(paquet);
    }
    /** Le numéro de la dernière version, lu dans le code publié avec elle. */
    private long versionPoele(JSONObject c) throws Exception {
        Matcher m = Pattern.compile("versionCode\\s+(\\d+)").matcher(lire(ecran.getString(R.string.poele) + c.getJSONObject("poele").getString("version")));
        return m.find() ? Long.parseLong(m.group(1)) : -1;
    }

    private static HttpURLConnection appeler(String u) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(u).openConnection();
        h.setConnectTimeout(15_000);
        h.setReadTimeout(30_000);
        h.setUseCaches(false);
        if (h.getResponseCode() != 200) { int c = h.getResponseCode(); h.disconnect(); throw new IOException("réponse " + c); }
        return h;
    }
    private static String lire(String u) throws IOException {
        HttpURLConnection h = appeler(u);
        try (InputStream s = h.getInputStream()) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = s.read(b)) > 0 && o.size() < 500_000; ) o.write(b, 0, n);
            return o.toString("UTF-8");
        } finally { h.disconnect(); }
    }

    private File prendre(String paquet, String u, boolean montrer) throws Exception {
        File d = new File(ecran.getCacheDir(), "apk");
        d.mkdirs();
        File f = new File(d, paquet + ".apk");
        HttpURLConnection h = appeler(u);
        try (InputStream s = ouvrirFlux(h.getInputStream(), paquet); OutputStream o = new FileOutputStream(f)) {
            byte[] b = new byte[32768];
            long total = h.getContentLength(), lu = 0;
            for (int n; (n = s.read(b)) > 0; ) {
                o.write(b, 0, n);
                if ((lu += n) > 60_000_000) throw new IOException("fichier trop gros");
                if (montrer && total > 0) ecran.avancement((int) (5 + 75 * lu / total));
            }
        } finally { h.disconnect(); }
        if (!sain(f, paquet)) { f.delete(); Log.w(TAG, "fichier refusé : " + paquet); return null; }
        pretes.put(paquet, f);
        return f;
    }

    /** Notre propre fichier est chiffré sur le site (il porte vos prénoms) : 16 octets de départ, puis de l'AES-CTR. */
    private InputStream ouvrirFlux(InputStream s, String paquet) throws Exception {
        if (!paquet.equals(ecran.getPackageName())) return s;
        byte[] depart = new byte[16];
        new DataInputStream(s).readFully(depart);
        Cipher c = Cipher.getInstance("AES/CTR/NoPadding");
        byte[] cle = new byte[16];
        for (int i = 0; i < 16; i++) cle[i] = (byte) Integer.parseInt(ecran.getString(R.string.cle).substring(2 * i, 2 * i + 2), 16);
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(cle, "AES"), new IvParameterSpec(depart));
        return new CipherInputStream(s, c);
    }

    /** Le bon nom, plus récent que l'installé, et signé par la bonne clé. */
    @SuppressWarnings("deprecation")
    private boolean sain(File f, String paquet) throws Exception {
        PackageInfo i = pm.getPackageArchiveInfo(f.getPath(), PackageManager.GET_SIGNATURES);
        if (i == null || !paquet.equals(i.packageName)) return false;
        long v = Build.VERSION.SDK_INT >= 28 ? i.getLongVersionCode() : i.versionCode;
        if (v <= version(paquet) || i.signatures == null || i.signatures.length != 1) return false;
        String attendue = paquet.equals(ecran.getPackageName()) ? empreinte(pm.getPackageInfo(paquet, PackageManager.GET_SIGNATURES).signatures[0]) : SIGNATURE_POELE;
        return attendue.equals(empreinte(i.signatures[0]));
    }
    private static String empreinte(Signature s) throws Exception {
        StringBuilder t = new StringBuilder();
        for (byte o : MessageDigest.getInstance("SHA-256").digest(s.toByteArray())) t.append(String.format("%02x", o));
        return t.toString();
    }

    // ---- Installer

    /** Android 12 et plus : une appli que nous avons installée se remplace sans question. */
    private boolean sansQuestion(String paquet) {
        if (Build.VERSION.SDK_INT < 31 || !pm.canRequestPackageInstalls()) return false;
        try { return ecran.getPackageName().equals(pm.getInstallSourceInfo(paquet).getInstallingPackageName()); }
        catch (PackageManager.NameNotFoundException e) { return false; }
    }

    private void installer(String paquet, File f, boolean silence) throws IOException {
        PackageInstaller pi = pm.getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(paquet);
        p.setSize(f.length());
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int n = pi.createSession(p);
        try (PackageInstaller.Session s = pi.openSession(n)) {
            try (InputStream i = new FileInputStream(f); OutputStream o = s.openWrite("appli", 0, f.length())) {
                byte[] b = new byte[65536];
                for (int k; (k = i.read(b)) > 0; ) o.write(b, 0, k);
                s.fsync(o);
            }
            Intent r = new Intent(ecran, Recu.class).putExtra("paquet", paquet).putExtra("silence", silence);
            s.commit(PendingIntent.getBroadcast(ecran, n, r, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        } catch (IOException | RuntimeException e) { pi.abandonSession(n); throw e; }
        if (!silence) ecran.avancement(90);
    }

    /** La réponse d'Android à une installation. */
    public static final class Recu extends BroadcastReceiver {
        @Override
        @SuppressWarnings("deprecation")
        public void onReceive(Context c, Intent i) {
            int etat = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            String paquet = i.getStringExtra("paquet");
            boolean silence = i.getBooleanExtra("silence", false);
            Mises m = courante;
            Log.i(TAG, "installation " + paquet + " : " + etat + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            if (etat == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent question = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (silence || m == null || question == null) c.getPackageManager().getPackageInstaller().abandonSession(i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1));
                else m.ecran.startActivity(question);
                return;
            }
            if (m == null) return;
            if (etat == PackageInstaller.STATUS_SUCCESS) { File f = m.pretes.remove(paquet); if (f != null) f.delete(); }
            if (!silence && paquet != null && paquet.equals(m.aOuvrir)) m.finir();
        }
    }
}
