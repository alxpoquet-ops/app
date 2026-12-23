package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Thermomètre Shelly lu par Internet, sans dépendre du Bluetooth du téléphone : une passerelle Shelly branchée à la
 * maison relaie le thermomètre, l'appli lit la mesure sur le compte Shelly, où que soit le téléphone.
 * La clé reste dans shelly.json (jamais renvoyée ni exportée) et n'est envoyée qu'à un serveur *.shelly.cloud.
 * Même logique que poele/shelly.py.
 */
final class ShellyCloud {
    static final long POLL_MS = 120_000, RETRY_MS = 300_000;
    static final long CLOCK_SLACK_MS = 600_000; // avance d'horloge tolérée entre le cloud et nous

    /** Envoi du formulaire (remplacé dans les tests) : {code HTTP, corps}. */
    interface Http {
        Object[] post(String url, String form) throws IOException;
    }

    static final class Sensor {
        String id, code, updated, mark;
        double temperature;
        Double humidity, battery;
        boolean online;

        JSONObject json() throws JSONException {
            return new JSONObject().put("id", id).put("code", code).put("temperature", temperature)
                .put("humidity", Num.json(humidity)).put("battery", Num.json(battery)).put("online", online);
        }
    }

    private final Store store;
    private final Thermometer thermometer;
    private final Http http;
    private JSONObject conf;
    private String lastMark;
    private volatile String error;
    private long nextPoll;

    ShellyCloud(Store store, Thermometer thermometer) {
        this(store, thermometer, ShellyCloud::post);
    }

    ShellyCloud(Store store, Thermometer thermometer, Http http) {
        this.store = store;
        this.thermometer = thermometer;
        this.http = http;
        this.conf = store.object("shelly");
    }

    static String normalizeServer(String server) {
        String host = (server == null ? "" : server).trim().toLowerCase(Locale.ROOT).replaceFirst("^https?://", "");
        host = host.split("/", 2)[0].split(":", 2)[0];
        if (!host.matches("[a-z0-9-]+(\\.[a-z0-9-]+)*\\.shelly\\.cloud")) {
            throw new IllegalArgumentException("Adresse du serveur incorrecte : elle ressemble à « shelly-12-eu.shelly.cloud »");
        }
        return host;
    }

    private static Double number(JSONObject parent, String block, String key) {
        JSONObject o = parent == null ? null : parent.optJSONObject(block);
        Object v = o == null ? null : o.opt(key);
        return v instanceof Number ? ((Number) v).doubleValue() : null;
    }

    /** Les appareils du compte qui mesurent une température. */
    static List<Sensor> parseSensors(JSONObject body) {
        List<Sensor> out = new ArrayList<>();
        JSONObject data = body == null ? null : body.optJSONObject("data");
        JSONObject devices = data == null ? null : data.optJSONObject("devices_status");
        if (devices == null) return out;
        for (Iterator<String> it = devices.keys(); it.hasNext(); ) {
            String key = it.next();
            JSONObject st = devices.optJSONObject(key);
            Double temp = number(st, "temperature:0", "tC");
            if (temp == null || temp < -40 || temp > 80) continue;
            JSONObject info = st.optJSONObject("_dev_info");
            if (info == null) info = new JSONObject();
            Sensor s = new Sensor();
            s.id = info.isNull("id") ? key : String.valueOf(info.opt("id"));
            s.code = info.optString("code", "");
            s.temperature = temp;
            s.humidity = number(st, "humidity:0", "rh");
            s.battery = number(st.optJSONObject("devicepower:0"), "battery", "percent");
            s.online = info.optBoolean("online", true);
            s.updated = st.isNull("_updated") ? null : st.optString("_updated");
            // tout ce qui bouge quand le capteur envoie une nouvelle mesure
            s.mark = s.updated + "|" + st.opt("serial") + "|" + st.opt("ts") + "|" + temp + "|" + s.humidity + "|" + number(st, "reporter", "rssi");
            out.add(s);
        }
        out.sort((a, b) -> {
            boolean x = a.code.startsWith("SBHT"), y = b.code.startsWith("SBHT");
            return x != y ? (x ? -1 : 1) : a.id.compareTo(b.id);
        });
        return out;
    }

    /** Date « 2026-12-23 07:59:18 » du cloud (heure universelle) → millisecondes, ou null. */
    static Long parseUpdated(String text) {
        try {
            return java.time.LocalDateTime.parse(text.trim().replace(' ', 'T')).toInstant(java.time.ZoneOffset.UTC).toEpochMilli();
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Heure de la mesure, ou null si rien ne prouve qu'elle est nouvelle : le cloud répète la dernière valeur connue
     * même si la passerelle est débranchée.
     */
    static Long measuredAt(Sensor s, String lastMark, long now) {
        Long at = parseUpdated(s.updated);
        if (at != null && at > now + CLOCK_SLACK_MS) at = null; // horloge douteuse : on se fie aux changements
        if (lastMark == null) return at == null ? null : Long.valueOf(Math.min(at, now));
        return Objects.equals(s.mark, lastMark) ? null : Long.valueOf(now);
    }

    private static Object[] post(String url, String form) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(12000);
            c.setReadTimeout(12000);
            c.setInstanceFollowRedirects(false); // la clé ne doit pas suivre une redirection
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            try (OutputStream out = c.getOutputStream()) {
                out.write(form.getBytes(StandardCharsets.UTF_8));
            }
            int code = c.getResponseCode();
            StringBuilder b = new StringBuilder();
            InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
            if (in != null) {
                try (java.io.Reader r = new java.io.InputStreamReader(in, StandardCharsets.UTF_8)) {
                    char[] buf = new char[4096];
                    int n;
                    while ((n = r.read(buf)) > 0) b.append(buf, 0, n);
                }
            }
            return new Object[]{code, b.toString()};
        } finally {
            c.disconnect();
        }
    }

    private List<Sensor> fetch(String server, String key) throws Backend.StoveException {
        Object[] res;
        try {
            res = http.post("https://" + server + "/device/all_status", "auth_key=" + URLEncoder.encode(key, "UTF-8"));
        } catch (IOException e) {
            throw new Backend.StoveException("Serveur Shelly injoignable");
        }
        int code = (Integer) res[0];
        if (code == 401 || code == 403) {
            throw new Backend.StoveException("Clé Shelly refusée : recopiez la clé et l'adresse du serveur depuis l'appli Shelly "
                + "(la clé change avec le mot de passe)");
        }
        if (code == 429) throw new Backend.StoveException("Shelly demande de patienter, nouvel essai dans quelques minutes");
        JSONObject body;
        try {
            body = new JSONObject((String) res[1]);
        } catch (JSONException e) {
            body = new JSONObject();
        }
        if (code != 200 || !body.optBoolean("isok")) throw new Backend.StoveException("Réponse inattendue de Shelly (code " + code + ")");
        return parseSensors(body);
    }

    /** Réglages reçus d'un autre téléphone. */
    synchronized void reload() {
        conf = store.object("shelly");
        lastMark = null;
        error = null;
        nextPoll = 0;
    }

    private synchronized boolean has(String key) {
        return !conf.optString(key, "").isEmpty();
    }

    boolean configured() {
        return has("server") && has("key");
    }

    boolean active() {
        return configured() && has("device");
    }

    synchronized JSONObject state() throws JSONException {
        return new JSONObject().put("configured", configured()).put("server", conf.optString("server"))
            .put("device", conf.optString("device")).put("error", error == null ? JSONObject.NULL : error);
    }

    /** Vérifie la clé, l'enregistre et renvoie les thermomètres du compte. */
    JSONArray connect(String serverText, String keyText) throws Exception {
        String server = normalizeServer(serverText), key = keyText == null ? "" : keyText.trim();
        if (key.isEmpty()) key = conf.optString("key", "");
        if (key.isEmpty()) throw new IllegalArgumentException("Collez la clé d'autorisation de l'appli Shelly");
        List<Sensor> sensors = fetch(server, key);
        String device = server.equals(conf.optString("server")) ? conf.optString("device") : "";
        JSONArray out = new JSONArray();
        boolean known = false;
        for (Sensor s : sensors) {
            known |= s.id.equals(device);
            out.put(s.json());
        }
        if (!known) device = sensors.size() == 1 ? sensors.get(0).id : "";
        save(new JSONObject().put("server", server).put("key", key).put("device", device));
        use(sensors, System.currentTimeMillis());
        return out;
    }

    void select(String device) throws Exception {
        if (!configured()) throw new IllegalArgumentException("Connectez d'abord le compte Shelly");
        save(new JSONObject(conf.toString()).put("device", device));
    }

    void forget() {
        save(new JSONObject());
    }

    private synchronized void save(JSONObject c) {
        conf = c;
        lastMark = null;
        error = null;
        nextPoll = 0;
        store.save("shelly", c);
    }

    /** Appelé à chaque tour de boucle ; ne lit le compte que toutes les 2 min (5 min après une erreur). */
    void poll(long now) {
        if (!active() || now < nextPoll) return;
        try {
            use(fetch(conf.optString("server"), conf.optString("key")), now);
        } catch (Backend.StoveException e) {
            error = e.getMessage();
        }
        nextPoll = now + (error == null ? POLL_MS : RETRY_MS);
    }

    private synchronized void use(List<Sensor> sensors, long now) {
        error = null;
        if (!active()) return;
        Sensor s = null;
        for (Sensor x : sensors) if (x.id.equals(conf.optString("device"))) s = x;
        if (s == null) {
            error = "Le thermomètre n'apparaît plus sur le compte Shelly";
            return;
        }
        Long at = measuredAt(s, lastMark, now);
        lastMark = s.mark;
        if (at != null) thermometer.update(s.temperature, s.humidity, s.battery, "shelly", at);
        else if (!s.online) error = "La passerelle Shelly est hors ligne : vérifiez qu'elle est branchée et connectée au Wi-Fi";
    }
}
