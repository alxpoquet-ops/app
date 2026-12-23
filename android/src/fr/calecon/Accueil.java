package fr.calecon;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** La seule page de l'appli : elle affiche les écrans rangés dans l'APK. Rien n'est chargé depuis Internet, sauf la partie. */
public class Accueil extends Activity {
    // Domaine réservé par Google aux fichiers embarqués : il ne mène jamais sur Internet.
    private static final String HOTE = "appassets.androidplatform.net";
    private static final String DEPART = "https://" + HOTE + "/index.html";
    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ciel));
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        WebSettings r = web.getSettings();
        r.setJavaScriptEnabled(true);
        r.setDomStorageEnabled(true);
        r.setAllowFileAccess(false);
        r.setAllowContentAccess(false);
        r.setTextZoom(100);
        web.addJavascriptInterface(new Coque(), "Calecon");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
                return HOTE.equals(q.getUrl().getHost()) ? fichier(q.getUrl().getPath()) : null;
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
                if (HOTE.equals(q.getUrl().getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, q.getUrl())); } catch (RuntimeException e) { /* aucun navigateur */ }
                return true;
            }
            /** Android a fermé la page pour reprendre de la mémoire : on la rouvre, au lieu de laisser l'appli planter. */
            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate();
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(DEPART + ecran(getIntent()));
    }

    /** L'écran demandé par une notification, sinon l'accueil. */
    private static String ecran(Intent i) {
        String e = i == null ? null : i.getStringExtra("ecran");
        return e != null && e.matches("#/[a-z-]*") ? e : "#/";
    }

    private WebResourceResponse fichier(String chemin) {
        String p = chemin == null || chemin.equals("/") ? "/index.html" : chemin;
        String type = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css"
            : p.endsWith(".png") ? "image/png" : p.endsWith(".webp") ? "image/webp" : p.endsWith(".glb") ? "model/gltf-binary" : p.endsWith(".woff2") ? "font/woff2" : p.endsWith(".woff") ? "font/woff" : "application/octet-stream";
        try {
            InputStream s = getAssets().open("app" + p);
            Map<String, String> h = new HashMap<>();
            h.put("X-Content-Type-Options", "nosniff");
            return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, 200, "OK", h, s);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Absent", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
        }
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (i.hasExtra("ecran")) web.evaluateJavascript("location.hash='" + ecran(i) + "'", null);
    }
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.retour&&retour())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }
    // En arrière-plan, la page se croit cachée : elle arrête de demander des nouvelles et le facteur prend le relais.
    @Override
    protected void onStart() {
        super.onStart();
        web.onResume();
        getSystemService(NotificationManager.class).cancelAll();
        Facteur.verifier(this);
    }
    @Override
    protected void onStop() { web.onPause(); super.onStop(); }
    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }

    /** Appelée par les écrans (voir src/app/telephone.ts). */
    private final class Coque {
        @JavascriptInterface
        public void partager(String texte) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texte);
            startActivity(Intent.createChooser(i, "Envoyer l’invitation"));
        }
        @JavascriptInterface
        public void relier(String serveur, String jeton) {
            getSharedPreferences(Facteur.CARNET, Context.MODE_PRIVATE).edit().putString("serveur", serveur).putString("jeton", jeton).apply();
        }
        @JavascriptInterface
        public boolean notifications() {
            return getSharedPreferences(Facteur.CARNET, Context.MODE_PRIVATE).getBoolean("actif", false)
                && getSystemService(NotificationManager.class).areNotificationsEnabled();
        }
        @JavascriptInterface
        public void activer() {
            getSharedPreferences(Facteur.CARNET, Context.MODE_PRIVATE).edit().putBoolean("actif", true).apply();
            Facteur.embaucher(Accueil.this);
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1));
        }
        @JavascriptInterface
        public void couper() {
            getSharedPreferences(Facteur.CARNET, Context.MODE_PRIVATE).edit().putBoolean("actif", false).apply();
            Facteur.remercier(Accueil.this);
        }
    }
}
