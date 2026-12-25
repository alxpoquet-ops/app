package fr.monpoele;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.ParcelUuid;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Écoute du thermomètre Bluetooth (BTHome, pvvx, ATC1441, Govee).
 *
 * Le Shelly BLU H&T Display n'émet qu'une fois par minute (fixé dans l'appareil, pour sa pile) : on prend chaque
 * émission. Android rend muette une écoute laissée ouverte plus de 30 min, on écoute donc par courtes séances : à fond
 * jusqu'à entendre une mesure, puis 45 s de repos en attendant la suivante. Chaque séance est une écoute neuve :
 * Bluetooth coupé puis remis, autorisation donnée après coup… tout repart seul.
 */
@SuppressLint("MissingPermission")
final class Ble {
    static final ParcelUuid BTHOME = ParcelUuid.fromString("0000fcd2-0000-1000-8000-00805f9b34fb");
    static final ParcelUuid ENV = ParcelUuid.fromString("0000181a-0000-1000-8000-00805f9b34fb");
    static final int GOVEE = 0xEC88;
    static final long LISTEN_MS = 100_000, PAUSE_MS = 45_000, RETRY_MS = 60_000, RETRY_PLUGGED_MS = 2_000;
    static final long DISCOVER_MS = 70_000, DISCOVER_EXTRA_MS = 4_000;

    private final Context ctx;
    private final Thermometer thermometer;
    private final Object lock = new Object();
    private String followed = "";
    private Thread worker;
    private volatile String status; // problème à montrer à l'utilisateur, null si tout va bien

    Ble(Context ctx, Thermometer thermometer) {
        this.ctx = ctx.getApplicationContext();
        this.thermometer = thermometer;
    }

    static boolean permitted(Context ctx) {
        if (Build.VERSION.SDK_INT >= 31) {
            return ctx.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED;
        }
        return ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private BluetoothLeScanner scanner() throws Backend.StoveException {
        BluetoothManager m = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter a = m == null ? null : m.getAdapter();
        if (a == null) throw new Backend.StoveException("Ce téléphone n'a pas de Bluetooth");
        if (!a.isEnabled()) throw new Backend.StoveException("Le Bluetooth du téléphone est coupé : activez-le");
        if (!permitted(ctx)) throw new Backend.StoveException("Autorisez l'accès au Bluetooth (« Appareils à proximité »)");
        BluetoothLeScanner s = a.getBluetoothLeScanner();
        if (s == null) throw new Backend.StoveException("Bluetooth indisponible");
        return s;
    }

    static double[] parse(ScanRecord r) {
        if (r == null) return null;
        byte[] d = r.getServiceData(BTHOME);
        if (d != null) return Thermometer.parseBthome(d);
        d = r.getServiceData(ENV);
        if (d != null) return Thermometer.parseEnv(d);
        d = r.getManufacturerSpecificData(GOVEE);
        // Données fabricant sans l'identifiant (comme dans la version serveur).
        return d != null ? Thermometer.parseGovee(d) : null;
    }

    private static boolean encrypted(ScanRecord r) {
        return r != null && Thermometer.bthomeEncrypted(r.getServiceData(BTHOME));
    }

    private static Double nan(double v) {
        return Double.isNaN(v) ? null : v;
    }

    /** Problème en cours (Bluetooth coupé, thermomètre hors de portée…), null si tout va bien ou si rien n'est choisi. */
    String status() {
        return status;
    }

    /** Thermomètre à suivre ("" : aucun). Peut être appelé à chaque tour de boucle. */
    void follow(String mac) {
        mac = mac == null ? "" : mac.trim().toUpperCase(java.util.Locale.ROOT);
        if (!BluetoothAdapter.checkBluetoothAddress(mac)) mac = "";
        synchronized (lock) {
            if (mac.equals(followed) && (mac.isEmpty() || worker != null && worker.isAlive())) return;
            followed = mac;
            status = null;
            lock.notifyAll(); // l'ancienne écoute s'arrête
            if (mac.isEmpty()) return;
            final String target = mac;
            worker = new Thread(() -> listen(target), "thermometre-ble");
            worker.setDaemon(true);
            worker.start();
        }
    }

    /** Téléphone branché (celui de la maison) : inutile d'économiser la batterie. */
    private boolean plugged() {
        android.content.Intent i = ctx.registerReceiver(null, new android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED));
        return i != null && i.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED, 0) != 0;
    }

    private void listen(String mac) {
        while (true) {
            long pause;
            try {
                boolean heard = session(mac);
                pause = heard ? PAUSE_MS : plugged() ? RETRY_PLUGGED_MS : RETRY_MS;
            } catch (Exception e) {
                status = e.getMessage() == null ? "Bluetooth indisponible" : e.getMessage();
                pause = RETRY_MS;
            }
            synchronized (lock) {
                if (!mac.equals(followed)) return;
                try {
                    lock.wait(pause);
                } catch (InterruptedException e) {
                    return;
                }
                if (!mac.equals(followed) || Thread.currentThread() != worker) return;
            }
        }
    }

    /** Une séance d'écoute ; vrai si une mesure a été reçue. */
    private boolean session(String mac) throws Exception {
        BluetoothLeScanner s = scanner();
        final boolean[] seen = new boolean[2]; // {mesure reçue, capteur chiffré}
        final int[] failure = {0};
        ScanCallback cb = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult result) {
                double[] v = parse(result.getScanRecord());
                try {
                    if (v != null) thermometer.update(v[0], nan(v[1]), nan(v[2]), "bluetooth");
                } catch (IllegalArgumentException e) {
                    return;
                }
                synchronized (lock) {
                    if (v != null) seen[0] = true;
                    else if (encrypted(result.getScanRecord())) seen[1] = true;
                    if (seen[0] || seen[1]) lock.notifyAll();
                }
            }

            @Override
            public void onScanFailed(int code) {
                synchronized (lock) {
                    failure[0] = code;
                    lock.notifyAll();
                }
            }
        };
        // Filtré par adresse : obligatoire pour recevoir quelque chose écran éteint.
        ScanFilter filter = new ScanFilter.Builder().setDeviceAddress(mac).build();
        s.startScan(Collections.singletonList(filter),
            new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
        try {
            long end = System.currentTimeMillis() + LISTEN_MS;
            synchronized (lock) {
                while (!seen[0] && !seen[1] && failure[0] == 0 && mac.equals(followed)) {
                    long left = end - System.currentTimeMillis();
                    if (left <= 0) break;
                    lock.wait(left);
                }
            }
        } finally {
            try {
                s.stopScan(cb);
            } catch (Exception ignored) {
            }
        }
        if (!mac.equals(followed)) return false;
        if (failure[0] != 0) throw new Backend.StoveException("Écoute Bluetooth refusée par le téléphone (code " + failure[0] + ") : coupez puis remettez le Bluetooth");
        if (seen[0]) status = null;
        else if (seen[1]) status = Thermometer.ENCRYPTED_TEXT;
        else status = "Thermomètre hors de portée du téléphone";
        return seen[0];
    }

    /** Recherche les thermomètres (jusqu'à 70 s : certains n'émettent qu'une fois par minute). */
    JSONArray discover() throws Exception {
        BluetoothLeScanner s = scanner();
        final Map<String, JSONObject> found = new LinkedHashMap<>();
        final long[] end = {System.currentTimeMillis() + DISCOVER_MS};
        final int[] failure = {0};
        ScanCallback cb = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult result) {
                ScanRecord r = result.getScanRecord();
                double[] v = parse(r);
                boolean locked = encrypted(r);
                if (v == null && (r == null || r.getServiceData(BTHOME) == null)) return;
                try {
                    String name = r != null ? r.getDeviceName() : null, mac = result.getDevice().getAddress();
                    synchronized (found) {
                        JSONObject old = found.get(mac);
                        if (old != null && v == null && !old.isNull("temperature")) return;
                        if ((name == null || name.isEmpty()) && old != null) name = old.optString("name");
                        found.put(mac, new JSONObject().put("mac", mac).put("name", name == null ? "" : name)
                            .put("rssi", result.getRssi()).put("encrypted", locked)
                            .put("temperature", v == null ? JSONObject.NULL : (Object) v[0])
                            .put("humidity", v == null ? JSONObject.NULL : Num.json(nan(v[1]))));
                        if (v != null || locked) end[0] = Math.min(end[0], System.currentTimeMillis() + DISCOVER_EXTRA_MS);
                    }
                } catch (Exception ignored) {
                }
            }

            @Override
            public void onScanFailed(int code) {
                failure[0] = code;
                end[0] = 0;
            }
        };
        s.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
        try {
            while (System.currentTimeMillis() < end[0]) Thread.sleep(300);
        } finally {
            try {
                s.stopScan(cb);
            } catch (Exception ignored) {
            }
        }
        if (failure[0] != 0) throw new Backend.StoveException("Recherche refusée par le téléphone (code " + failure[0] + ") : coupez puis remettez le Bluetooth");
        JSONArray out = new JSONArray();
        synchronized (found) {
            found.values().stream()
                .sorted((a, b) -> Integer.compare(b.optInt("rssi", -200), a.optInt("rssi", -200)))
                .forEach(out::put);
        }
        return out;
    }
}
