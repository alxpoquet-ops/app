package fr.monpoele;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.util.ArrayList;
import java.util.List;

/** Écran de l'appli : affiche l'interface servie par le service local. */
public class MainActivity extends Activity {
    static final String URL = "http://127.0.0.1:" + BuildConfig.PORT + "/";
    private WebView web;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.parseColor("#1b1b1f"));
        getWindow().setNavigationBarColor(Color.parseColor("#1b1b1f"));
        PoeleService.start(this);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#121214"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                // Le service démarre encore : on réessaie.
                if (req.isForMainFrame()) handler.postDelayed(() -> view.loadUrl(URL), 400);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("127.0.0.1".equals(u.getHost())) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, u));
                return true;
            }
        });
        // Android 15 dessine l'appli sous la barre d'état et la barre de navigation :
        // on réserve leur place (et celle du clavier) pour que rien ne passe dessous.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#1b1b1f"));
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        handler.postDelayed(() -> web.loadUrl(URL), 300);

        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.refreshState && refreshState()", null);
    }

    @Override
    public void onBackPressed() {
        moveTaskToBack(true);
    }

    private boolean batteryExempt() {
        PowerManager pm = getSystemService(PowerManager.class);
        return pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    /** Fonctions appelables depuis l'interface (window.AndroidApp). */
    final class Bridge {
        @JavascriptInterface
        public boolean batteryExempt() {
            return MainActivity.this.batteryExempt();
        }

        @JavascriptInterface
        @SuppressLint("BatteryLife")
        public void requestBattery() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                }
            });
        }

        /** "ok" si le Bluetooth est autorisé, sinon demande l'autorisation et renvoie "asked". */
        @JavascriptInterface
        public String requestBluetooth() {
            if (Ble.permitted(MainActivity.this)) return "ok";
            List<String> perms = new ArrayList<>();
            if (Build.VERSION.SDK_INT >= 31) {
                perms.add(Manifest.permission.BLUETOOTH_SCAN);
                perms.add(Manifest.permission.BLUETOOTH_CONNECT);
            } else {
                perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
            }
            runOnUiThread(() -> requestPermissions(perms.toArray(new String[0]), 2));
            return "asked";
        }

        /** Ouvre Easy Connect Plus (ou le Play Store si elle n'est pas installée) : "opened" ou "store". */
        @JavascriptInterface
        public String openStoveApp() {
            Intent launch = null;
            Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            for (android.content.pm.ResolveInfo ri : getPackageManager().queryIntentActivities(main, 0)) {
                String pkg = ri.activityInfo.packageName;
                String label = String.valueOf(ri.loadLabel(getPackageManager()));
                if (pkg.startsWith("com.micronovasrl") && label.toLowerCase(java.util.Locale.ROOT).contains("easy connect")) {
                    launch = getPackageManager().getLaunchIntentForPackage(pkg);
                    if (label.toLowerCase(java.util.Locale.ROOT).contains("plus")) break;
                }
            }
            final Intent target = launch;
            runOnUiThread(() -> {
                try {
                    if (target != null) {
                        startActivity(target);
                    } else {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://search?q=Easy%20Connect%20Plus%20Micronova&c=apps")));
                    }
                } catch (Exception e) {
                    startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://play.google.com/store/search?q=Easy%20Connect%20Plus%20Micronova&c=apps")));
                }
            });
            return target != null ? "opened" : "store";
        }

        @JavascriptInterface
        public void openWifiSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
                } catch (Exception e) {
                    startActivity(new Intent(Settings.ACTION_WIRELESS_SETTINGS));
                }
            });
        }

        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }
    }
}
