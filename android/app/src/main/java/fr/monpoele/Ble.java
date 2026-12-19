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

/** Écoute du thermomètre Bluetooth (BTHome, pvvx, ATC1441, Govee). */
@SuppressLint("MissingPermission")
final class Ble {
    static final ParcelUuid BTHOME = ParcelUuid.fromString("0000fcd2-0000-1000-8000-00805f9b34fb");
    static final ParcelUuid ENV = ParcelUuid.fromString("0000181a-0000-1000-8000-00805f9b34fb");
    static final int GOVEE = 0xEC88;

    private final Context ctx;
    private final Thermometer thermometer;
    private String followed = "";
    private ScanCallback followCallback;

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
        if (!a.isEnabled()) throw new Backend.StoveException("Activez le Bluetooth du téléphone");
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

    private static Double nan(double v) {
        return Double.isNaN(v) ? null : v;
    }

    /** Suit en continu le thermomètre choisi (filtré par adresse : fonctionne écran éteint). */
    synchronized void follow(String mac) {
        mac = mac == null ? "" : mac.trim().toUpperCase();
        if (mac.equals(followed) && (followCallback != null || mac.isEmpty())) return;
        stop();
        followed = mac;
        if (mac.isEmpty() || !BluetoothAdapter.checkBluetoothAddress(mac)) return;
        try {
            BluetoothLeScanner s = scanner();
            followCallback = new ScanCallback() {
                @Override
                public void onScanResult(int type, ScanResult result) {
                    double[] v = parse(result.getScanRecord());
                    if (v != null) {
                        try {
                            thermometer.update(v[0], nan(v[1]), nan(v[2]), "bluetooth");
                        } catch (IllegalArgumentException ignored) {
                        }
                    }
                }
            };
            ScanFilter filter = new ScanFilter.Builder().setDeviceAddress(mac).build();
            ScanSettings settings = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).build();
            s.startScan(Collections.singletonList(filter), settings, followCallback);
        } catch (Exception e) {
            followCallback = null;
        }
    }

    synchronized void stop() {
        if (followCallback != null) {
            try {
                scanner().stopScan(followCallback);
            } catch (Exception ignored) {
            }
            followCallback = null;
        }
    }

    /** Recherche les thermomètres compatibles pendant quelques secondes. */
    JSONArray discover(long millis) throws Exception {
        BluetoothLeScanner s = scanner();
        final Map<String, JSONObject> found = new LinkedHashMap<>();
        ScanCallback cb = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult result) {
                double[] v = parse(result.getScanRecord());
                if (v == null) return;
                try {
                    String name = result.getScanRecord() != null ? result.getScanRecord().getDeviceName() : null;
                    JSONObject o = new JSONObject().put("mac", result.getDevice().getAddress())
                        .put("name", name == null ? "" : name).put("rssi", result.getRssi())
                        .put("temperature", v[0]).put("humidity", Num.json(nan(v[1])));
                    synchronized (found) {
                        found.put(result.getDevice().getAddress(), o);
                    }
                } catch (Exception ignored) {
                }
            }
        };
        s.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
        try {
            Thread.sleep(millis);
        } finally {
            s.stopScan(cb);
        }
        JSONArray out = new JSONArray();
        synchronized (found) {
            found.values().stream()
                .sorted((a, b) -> Integer.compare(b.optInt("rssi", -200), a.optInt("rssi", -200)))
                .forEach(out::put);
        }
        return out;
    }
}
