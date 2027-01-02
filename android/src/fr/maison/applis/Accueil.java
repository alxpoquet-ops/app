package fr.maison.applis;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Un seul écran : l'accueil, et les applis posées par-dessus. Chaque appli garde sa page ouverte : y revenir est immédiat.
 * Tout vient du site, donc toujours la dernière version. Le poêle, lui, est une vraie appli que Mises installe et met à jour.
 */
public class Accueil extends Activity {
    static final String DOSSIER = "/wp-content/plugins/applis/";
    /** Au retour dans l'appli, les pages sont reprises à neuf : c'est ce qui les met à jour. Celle qu'on avait sous les yeux
     *  attend plus longtemps, pour ne pas perdre ce qu'on était en train d'écrire. */
    private static final long ABSENCE = 60_000L, LONGUE_ABSENCE = 20 * 60_000L;

    private final class Appli {
        final String id, url, racine;
        final FrameLayout boite;
        final WebView page;
        final ImageView voile;
        final int couleur;
        int fond, essais;
        boolean refusee; // le site a répondu « trop de demandes »
        Appli(String id, String url, int couleur) {
            this.id = id; this.url = url; this.couleur = fond = couleur;
            String sans = url.split("[?#]")[0];
            racine = sans.substring(0, sans.lastIndexOf('/') + 1);
            boite = new FrameLayout(Accueil.this);
            boite.setBackgroundColor(couleur);
            page = nouvelle(racine, this);
            boite.addView(page);
            voile = new ImageView(Accueil.this);
            voile.setBackgroundColor(couleur);
            voile.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
            voile.setClickable(true); // rien ne passe au travers pendant l'ouverture
            int dessin = getResources().getIdentifier("dessin_" + id, "drawable", getPackageName());
            if (dessin != 0) voile.setImageResource(dessin);
            boite.addView(voile);
        }
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, Appli> ouvertes = new LinkedHashMap<>();
    private FrameLayout cadre;
    private WebView accueil;
    private Appli devant;
    private String site;
    private long partie;
    private static long dernierePanne;
    Mises mises;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        site = getString(R.string.site);
        cadre = new FrameLayout(this);
        pleinEcran();
        setContentView(cadre);
        accueil = nouvelle(site + DOSSIER + "appli/", null);
        accueil.addJavascriptInterface(new Coque(), "Applis");
        cadre.addView(accueil);
        teinter(getColor(R.color.fond));
        accueil.loadUrl(site + DOSSIER + "appli/index.html");
        mises = new Mises(this);
        if (b != null && b.containsKey("id")) ouvrir(b.getString("id"), b.getString("url"), b.getInt("couleur"), false);
        else notification(getIntent());
    }

    // ---- L'écran

    private void pleinEcran() {
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else cadre.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        if (Build.VERSION.SDK_INT >= 29) { getWindow().setNavigationBarContrastEnforced(false); getWindow().setStatusBarContrastEnforced(false); }
        cadre.setOnApplyWindowInsetsListener((v, i) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets m = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(m.left, m.top, m.right, m.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
    }

    /** La couleur derrière l'heure et la barre du bas, et des icônes lisibles dessus. */
    private void teinter(int c) {
        cadre.setBackgroundColor(c);
        boolean clair = Color.luminance(c) > .4f;
        if (Build.VERSION.SDK_INT >= 30) {
            int les = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController w = cadre.getWindowInsetsController();
            if (w != null) w.setSystemBarsAppearance(clair ? les : 0, les);
            else cadre.post(() -> { WindowInsetsController x = cadre.getWindowInsetsController(); if (x != null) x.setSystemBarsAppearance(clair ? les : 0, les); });
        } else {
            int les = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR, v = cadre.getSystemUiVisibility();
            cadre.setSystemUiVisibility(clair ? v | les : v & ~les);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView nouvelle(String racine, Appli a) {
        WebView w = new WebView(this);
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        w.setBackgroundColor(a == null ? getColor(R.color.fond) : a.couleur);
        WebSettings r = w.getSettings();
        r.setJavaScriptEnabled(true);
        r.setDomStorageEnabled(true);
        r.setAllowFileAccess(false);
        r.setAllowContentAccess(false);
        r.setTextZoom(100);
        if (racine.equals(site + DOSSIER + "menage/")) w.addJavascriptInterface(new Ponts.Menage(this), "Calecon");
        if (racine.equals(site + "/tirelire/")) w.addJavascriptInterface(new Ponts.Tirelire(this), "TirelireAndroid");
        w.setWebChromeClient(new WebChromeClient());
        w.setDownloadListener((url, agent, disposition, type, taille) -> dehors(Uri.parse(url)));
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
                String u = q.getUrl().toString();
                if (u.startsWith(racine) && !u.split("[?#]")[0].endsWith(".apk")) return false;
                dehors(q.getUrl());
                return true;
            }
            @Override
            public void onPageCommitVisible(WebView v, String url) { if (a != null) decouvrir(a); }
            @Override
            public void onPageFinished(WebView v, String url) { if (a != null) decouvrir(a); }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) {
                if (!q.isForMainFrame()) return;
                if (a != null) a.refusee = false;
                String retour = a == null ? site + DOSSIER + "appli/index.html" : a.url;
                v.loadDataWithBaseURL(retour, "<!doctype html><meta name=viewport content='width=device-width'><style>body{font:700 20px sans-serif;margin:0;height:100vh;display:grid;place-content:center;gap:20px;text-align:center;background:#fff;color:#2E2A47}a{background:#2E2A47;color:#fff;padding:16px 28px;border-radius:99px;text-decoration:none}</style>Pas de réseau<a href='" + retour + "'>Réessayer</a>", "text/html", "utf-8", null);
            }
            /** Le site demande parfois de ralentir : on garde le dessin à l'écran et on redemande. */
            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest q, WebResourceResponse e) {
                if (!q.isForMainFrame() || (e.getStatusCode() != 429 && e.getStatusCode() < 500)) return;
                if (a == null) { main.postDelayed(v::reload, 2500); return; }
                a.refusee = ++a.essais < 6;
                if (a.refusee) main.postDelayed(() -> { if (ouvertes.get(a.id) == a) { a.refusee = false; v.loadUrl(a.url); } }, 1200L * a.essais);
            }
            /** Android a fermé les pages pour reprendre de la mémoire : on les rouvre, au lieu de planter. */
            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                long t = SystemClock.elapsedRealtime();
                long attente = t - dernierePanne < 60_000 ? 5000 : 0; // deux fois de suite : on souffle un peu
                dernierePanne = t;
                main.postDelayed(() -> { if (!isFinishing() && !isDestroyed()) recreate(); }, attente);
                return true;
            }
        });
        return w;
    }

    void dehors(Uri u) {
        String s = u.getScheme();
        if (!"https".equals(s) && !"http".equals(s) && !"tel".equals(s) && !"mailto".equals(s)) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (ActivityNotFoundException e) { Toast.makeText(this, "Aucun navigateur sur ce téléphone.", Toast.LENGTH_LONG).show(); }
    }

    // ---- Ouvrir, fermer

    private void ouvrir(String id, String url, int couleur, boolean anime) {
        if (id == null || url == null || !url.startsWith(site + "/")) return;
        Appli a = ouvertes.get(id);
        if (a == null) {
            a = new Appli(id, url, couleur);
            ouvertes.put(id, a);
            cadre.addView(a.boite);
            a.page.loadUrl(url);
            Appli celle = a;
            main.postDelayed(() -> decouvrir(celle), 8000);
        } else if (url.contains("#") && !url.equals(a.page.getUrl())) a.page.loadUrl(url);
        if (devant == a) return;
        if (devant != null) cacher(devant);
        devant = a;
        setRequestedOrientation("menage".equals(id) ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        teinter(a.fond);
        a.page.onResume();
        a.boite.animate().cancel();
        a.boite.setVisibility(View.VISIBLE);
        a.boite.bringToFront();
        a.boite.setAlpha(anime ? 0 : 1);
        a.boite.setScaleX(anime ? .94f : 1);
        a.boite.setScaleY(anime ? .94f : 1);
        if (anime) a.boite.animate().alpha(1).scaleX(1).scaleY(1).setDuration(160).start();
        a.page.requestFocus();
        accueil.onPause();
    }

    private void decouvrir(Appli a) {
        if (a.refusee || a.voile.getParent() == null || a.voile.getTag() != null || isDestroyed()) return;
        a.voile.setTag("parti");
        a.voile.animate().alpha(0).setDuration(200).withEndAction(() -> a.boite.removeView(a.voile)).start();
        a.page.evaluateJavascript("(()=>{for(const m of document.querySelectorAll('meta[name=theme-color]'))if(!m.media||matchMedia(m.media).matches)return m.content;return''})()", c -> {
            try { a.fond = Color.parseColor(c.replace("\"", "")); } catch (RuntimeException e) { return; }
            if (devant == a) teinter(a.fond);
        });
    }

    private void cacher(Appli a) { a.page.onPause(); a.boite.setVisibility(View.GONE); }

    void rentrer() {
        Appli a = devant;
        if (a == null) return;
        devant = null;
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        accueil.onResume();
        teinter(getColor(R.color.fond));
        a.page.onPause();
        a.boite.animate().alpha(0).scaleX(.94f).scaleY(.94f).setDuration(130).withEndAction(() -> { if (devant != a) a.boite.setVisibility(View.GONE); }).start();
        accueil.requestFocus();
        CookieManager.getInstance().flush();
    }

    private void jeter(Appli a) { cadre.removeView(a.boite); a.boite.removeAllViews(); a.page.destroy(); }

    @Override
    public void onBackPressed() {
        Appli a = devant;
        if (a == null) { moveTaskToBack(true); return; }
        // L'appli dit si elle a encore un écran à fermer. Sans réponse, on rentre quand même.
        boolean[] repondu = {false};
        Runnable tant_pis = () -> { if (!repondu[0] && devant == a) { repondu[0] = true; rentrer(); } };
        main.postDelayed(tant_pis, 500);
        a.page.evaluateJavascript("window.retour?retour():/^#?(accueil)?$/.test(location.hash)?false:null", r -> {
            if (repondu[0] || devant != a) return;
            repondu[0] = true;
            if ("true".equals(r)) return;
            if ("null".equals(r) && a.page.canGoBack()) a.page.goBack(); else rentrer();
        });
    }

    /** Une nouvelle du ménage a été touchée : on ouvre le bon écran. */
    private void notification(Intent i) {
        String e = i == null ? null : i.getStringExtra("ecran");
        if (e != null && e.matches("#/[a-z-]*")) ouvrir("menage", site + DOSSIER + "menage/index.html" + e, 0xFF8CCBF4, false);
    }
    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); notification(i); }

    @Override
    protected void onStart() {
        super.onStart();
        long absence = partie > 0 ? SystemClock.elapsedRealtime() - partie : 0;
        if (absence > ABSENCE) {
            for (Appli a : new ArrayList<>(ouvertes.values())) if (a != devant) { ouvertes.remove(a.id); jeter(a); }
            if (devant != null && absence > LONGUE_ABSENCE) devant.page.reload();
            accueil.reload();
        }
        if (devant == null) accueil.onResume(); else devant.page.onResume();
        getSystemService(NotificationManager.class).cancelAll();
        Facteur.verifier(this);
        mises.verifier();
    }
    @Override
    protected void onStop() {
        partie = SystemClock.elapsedRealtime();
        (devant == null ? accueil : devant.page).onPause();
        CookieManager.getInstance().flush();
        mises.enPartant();
        super.onStop();
    }
    @Override
    protected void onSaveInstanceState(Bundle b) {
        super.onSaveInstanceState(b);
        if (devant != null) { b.putString("id", devant.id); b.putString("url", devant.url); b.putInt("couleur", devant.couleur); }
    }
    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        mises.fermer();
        for (Appli a : ouvertes.values()) jeter(a);
        ouvertes.clear();
        cadre.removeAllViews();
        accueil.destroy();
        super.onDestroy();
    }
    @Override
    protected void onActivityResult(int code, int r, Intent d) { super.onActivityResult(code, r, d); mises.accord(code); }

    void avancement(int p) { main.post(() -> { if (!isDestroyed()) accueil.evaluateJavascript("window.avancement&&avancement(" + p + ")", null); }); }
    boolean surAccueil() { return devant == null; }

    /** Appelée par la page d'accueil (appli/appli.js). */
    private final class Coque {
        @JavascriptInterface
        public void ouvrir(String id, String url, String couleur) {
            int c;
            try { c = Color.parseColor(couleur); } catch (RuntimeException e) { c = Color.WHITE; }
            int fond = c;
            main.post(() -> { if (!isDestroyed()) Accueil.this.ouvrir(id, url, fond, true); });
        }
        @JavascriptInterface
        public void poele() { main.post(() -> { if (!isDestroyed()) mises.poele(); }); }
    }
}
