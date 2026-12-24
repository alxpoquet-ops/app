package fr.lesminismonstres.tirelire;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Un seul écran : la page /tirelire/. Tout le reste (banque, Enedis, offres) part dans le navigateur du téléphone. */
public class Ecran extends Activity {
    private static final String HOTE = "www.les-minis-monstres.fr";
    private static final String ACCUEIL = "https://" + HOTE + "/tirelire/";
    private WebView page;

    @Override protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        page = new WebView(this);
        page.setBackgroundColor(getColor(R.color.fond));
        WebSettings r = page.getSettings();
        r.setJavaScriptEnabled(true);
        r.setDomStorageEnabled(true);
        r.setAllowFileAccess(false);
        r.setAllowContentAccess(false);
        page.addJavascriptInterface(new Pont(), "TirelireAndroid");
        page.setWebChromeClient(new WebChromeClient());
        page.setWebViewClient(new Guide());
        page.setDownloadListener((url, agent, disposition, type, taille) -> dehors(Uri.parse(url)));
        setContentView(page);
        if (etat == null || page.restoreState(etat) == null) page.loadUrl(adresse(getIntent()));
    }

    /** Le lien touché s'il est à nous, sinon l'accueil. */
    private static String adresse(Intent i) {
        Uri u = i == null ? null : i.getData();
        return u != null && chezNous(u) ? u.toString() : ACCUEIL;
    }

    private static boolean chezNous(Uri u) {
        String chemin = u.getPath();
        return "https".equals(u.getScheme()) && HOTE.equals(u.getHost()) && chemin != null
                && chemin.startsWith("/tirelire/") && !chemin.endsWith(".apk");
    }

    private void dehors(Uri u) {
        String s = u.getScheme();
        if (!"https".equals(s) && !"http".equals(s) && !"tel".equals(s) && !"mailto".equals(s)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Aucun navigateur sur ce téléphone.", Toast.LENGTH_LONG).show();
        }
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (i.getData() != null) page.loadUrl(adresse(i));
    }

    @Override public void onBackPressed() {
        if (page.canGoBack()) page.goBack(); else super.onBackPressed();
    }

    @Override protected void onResume() { super.onResume(); page.onResume(); }
    @Override protected void onPause() { page.onPause(); CookieManager.getInstance().flush(); super.onPause(); }
    @Override protected void onSaveInstanceState(Bundle etat) { super.onSaveInstanceState(etat); page.saveState(etat); }
    @Override protected void onDestroy() { page.destroy(); super.onDestroy(); }

    private class Guide extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
            if (chezNous(q.getUrl())) return false;
            dehors(q.getUrl());
            return true;
        }

        @Override public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) {
            if (!q.isForMainFrame()) return;
            v.loadDataWithBaseURL(ACCUEIL, "<!doctype html><meta name=viewport content='width=device-width'><style>:root{color-scheme:light dark}body{font:18px sans-serif;margin:0;min-height:90vh;display:grid;place-content:center;gap:16px;padding:24px;background:light-dark(#FFE3EC,#3B2138);color:light-dark(#2E2A47,#F3F0FF)}a{background:#A3315F;color:#fff;padding:14px 22px;border-radius:99px;text-decoration:none;text-align:center;font-weight:bold}</style><b>Pas de connexion</b><span>Vérifie le Wi-Fi ou la 4G, puis réessaie.</span><a href='" + ACCUEIL + "'>Réessayer</a>", "text/html", "utf-8", null);
        }

        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            finish();
            startActivity(new Intent(Ecran.this, Ecran.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
            return true;
        }
    }

    /** Ce que la page ne sait pas faire seule ici : copier, partager un lien, enregistrer un fichier. */
    private class Pont {
        @JavascriptInterface public void copier(String texte) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Tirelire", texte)));
        }

        @JavascriptInterface public void partager(String texte) {
            runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texte), null)));
        }

        /** Dans Téléchargements ; avant Android 10, par le menu de partage. */
        @JavascriptInterface public boolean enregistrer(String nom, String type, String contenu) {
            if (Build.VERSION.SDK_INT < 29) { partager(contenu); return false; }
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, nom);
            v.put(MediaStore.MediaColumns.MIME_TYPE, type);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            try {
                Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(contenu.getBytes(StandardCharsets.UTF_8)); }
                return true;
            } catch (Exception e) { partager(contenu); return false; }
        }
    }
}
