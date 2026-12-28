package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.SecureRandom;
import java.util.Iterator;
import java.util.UUID;

/** Petit stockage JSON dans le dossier privé de l'appli. */
final class Store {
    private final File dir;

    Store(File dir) {
        this.dir = dir;
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
    }

    synchronized String read(String name) {
        try {
            File f = new File(dir, name + ".json");
            if (!f.exists()) return null;
            return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    JSONObject object(String name) {
        try {
            String s = read(name);
            return s == null ? new JSONObject() : new JSONObject(s);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    JSONArray array(String name) {
        try {
            String s = read(name);
            return s == null ? new JSONArray() : new JSONArray(s);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    synchronized void save(String name, Object json) {
        try {
            File tmp = new File(dir, name + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(json.toString().getBytes(StandardCharsets.UTF_8));
            }
            //noinspection ResultOfMethodCallIgnored
            tmp.renameTo(new File(dir, name + ".json"));
        } catch (Exception ignored) {
        }
    }

    synchronized void delete(String name) {
        //noinspection ResultOfMethodCallIgnored
        new File(dir, name + ".json").delete();
    }

    // ------------------------------------------------------------ réglages
    static JSONObject defaultSettings() {
        try {
            return new JSONObject("{"
                + "\"program\":{\"enabled\":false,\"slots\":["
                + "{\"id\":\"matin\",\"enabled\":true,\"days\":[0,1,2,3,4],\"start\":\"06:30\",\"end\":\"08:30\",\"temp\":20},"
                + "{\"id\":\"soir\",\"enabled\":true,\"days\":[0,1,2,3,4],\"start\":\"17:30\",\"end\":\"22:30\",\"temp\":21},"
                + "{\"id\":\"weekend\",\"enabled\":true,\"days\":[5,6],\"start\":\"08:00\",\"end\":\"23:00\",\"temp\":21}],"
                + "\"outside\":{\"mode\":\"off\",\"temp\":17}},"
                + "\"thermometer\":{\"enabled\":false,\"mode\":\"offset\",\"hysteresis\":0.5,\"min_on_minutes\":45,"
                + "\"min_off_minutes\":30,\"max_age_minutes\":30,\"ble_mac\":\"\",\"name\":\"Thermomètre salon\"},"
                + "\"economy\":{\"auto_power\":true,\"anticipate\":true,\"preheat_minutes\":90,"
                + "\"min_pause_minutes\":60,\"pause_drop\":2,\"kg_per_hour_min\":0.6,"
                + "\"kg_per_hour_max\":2.0,\"bag_price\":7.0,\"bag_kg\":15,\"flue_alert\":15,\"city\":\"\","
                + "\"clean_shutdown\":true,\"burnout_minutes\":15,\"mild_cycle\":true,\"mild_overshoot\":0.5,\"mild_minutes\":30,\"boost_air\":true,"
                + "\"purge\":true,\"purge_hours\":2,\"purge_minutes\":15,\"combustion_auto\":true,\"fast_heat\":false}}");
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    static JSONObject merge(JSONObject defaults, JSONObject values) {
        try {
            JSONObject out = new JSONObject(defaults.toString());
            Iterator<String> keys = values.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                Object v = values.get(k);
                Object d = out.opt(k);
                if (d instanceof JSONObject && v instanceof JSONObject) {
                    out.put(k, merge((JSONObject) d, (JSONObject) v));
                } else {
                    out.put(k, v);
                }
            }
            return out;
        } catch (JSONException e) {
            return defaults;
        }
    }

    /** Réglages d'anciennes versions, devenus inutiles (arrêt anticipé, préchauffage appris). */
    static final String[] OBSOLETE_ECONOMY = {"early_stop", "max_early_stop_minutes", "max_preheat_minutes"};

    JSONObject settings() {
        JSONObject s = merge(defaultSettings(), object("settings"));
        JSONObject eco = s.optJSONObject("economy");
        if (eco != null) for (String old : OBSOLETE_ECONOMY) eco.remove(old);
        JSONArray done = array("migrations");
        if (!done.toString().contains("\"purge_2h\"")) {
            // ancien défaut 3 h : le conduit s'encrasse, décrassage toutes les 2 h
            try {
                if (eco != null && eco.optDouble("purge_hours", 2) == 3) {
                    eco.put("purge_hours", 2);
                    save("settings", s);
                }
                save("migrations", done.put("purge_2h"));
            } catch (Exception ignored) {
            }
        }
        if (!done.toString().contains("\"mild_05\"")) {
            // anciens défauts (1 °C, 20 min à puissance mini) : la pièce restait trop chaude
            try {
                if (eco != null && eco.optDouble("mild_overshoot") == 1 && eco.optInt("mild_minutes") == 20) {
                    eco.put("mild_overshoot", 0.5).put("mild_minutes", 30);
                    save("settings", s);
                }
                save("migrations", done.put("mild_05"));
            } catch (Exception ignored) {
            }
        }
        return s;
    }

    void saveSettings(JSONObject s) {
        save("settings", merge(defaultSettings(), s));
    }

    synchronized String secret(String name, boolean uuid) {
        JSONObject secrets = object("secrets");
        String v = secrets.optString(name, "");
        if (v.isEmpty()) {
            if (uuid) {
                v = UUID.randomUUID().toString();
            } else {
                byte[] b = new byte[18];
                new SecureRandom().nextBytes(b);
                v = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(b);
            }
            try {
                secrets.put(name, v);
            } catch (JSONException ignored) {
            }
            save("secrets", secrets);
        }
        return v;
    }
}
