package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Client du cloud Micronova « Agua IOT » utilisé par Easy Connect Plus (voir poele/agua.py). */
final class AguaCloud implements Backend {
    static final Map<String, String[]> BRANDS = new LinkedHashMap<>();

    static {
        BRANDS.put("easyconnectplus", new String[]{"Easy Connect Plus", "https://remote.mcz.it", "746318"});
        BRANDS.put("easyconnect", new String[]{"Easy Connect", "https://remote.mcz.it", "354924"});
        BRANDS.put("easyconnectpoele", new String[]{"Easy Connect Poêle", "https://remote.mcz.it", "354925"});
    }

    private final String apiUrl, customerCode, email, password, appId;
    private String token, refreshToken;
    private double tokenExpires;

    AguaCloud(String email, String password, String appId, String brand) throws StoveException {
        this(email, password, appId, brand, null);
    }

    /** apiUrl remplace l'adresse du cloud (tests). */
    AguaCloud(String email, String password, String appId, String brand, String apiUrl) throws StoveException {
        String[] b = BRANDS.get(brand);
        if (b == null) throw new StoveException("Marque inconnue : " + brand);
        this.apiUrl = apiUrl != null ? apiUrl : b[1];
        this.customerCode = b[2];
        this.email = email;
        this.password = password;
        this.appId = appId;
    }

    // ------------------------------------------------------------------ HTTP
    private static final class Resp {
        int code;
        String body;

        JSONObject json() throws StoveException {
            try {
                return new JSONObject(body);
            } catch (Exception e) {
                throw new StoveException("Réponse illisible du cloud");
            }
        }
    }

    private Map<String, String> headers() {
        Map<String, String> h = new HashMap<>();
        h.put("Accept", "application/json, text/javascript, */*; q=0.01");
        h.put("Content-Type", "application/json");
        h.put("Origin", "file://");
        h.put("id_brand", "1");
        h.put("customer_code", customerCode);
        return h;
    }

    private Resp http(String method, String path, JSONObject payload, Map<String, String> headers) throws StoveException {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(apiUrl + path).openConnection();
            c.setRequestMethod(method);
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(false);
            for (Map.Entry<String, String> e : headers.entrySet()) c.setRequestProperty(e.getKey(), e.getValue());
            if (payload != null) {
                c.setDoOutput(true);
                try (OutputStream out = c.getOutputStream()) {
                    out.write(payload.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            Resp r = new Resp();
            r.code = c.getResponseCode();
            InputStream in = r.code >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            if (in != null) {
                byte[] b = new byte[8192];
                int n;
                while ((n = in.read(b)) > 0) buf.write(b, 0, n);
                in.close();
            }
            r.body = buf.toString("UTF-8");
            return r;
        } catch (java.io.IOException e) {
            throw new StoveException("Pas de connexion internet ou cloud injoignable");
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private JSONObject call(String method, String path, JSONObject payload, boolean retry) throws StoveException {
        double now = System.currentTimeMillis() / 1000.0;
        if (token == null) login();
        else if (now > tokenExpires - 30) refresh();
        Map<String, String> h = headers();
        h.put("local", "false");
        h.put("Authorization", token);
        Resp r = http(method, path, "GET".equals(method) ? null : (payload == null ? new JSONObject() : payload), h);
        if (r.code == 401 && retry) {
            login();
            return call(method, path, payload, false);
        }
        if (r.code != 200) {
            String body = r.body == null ? "" : r.body;
            throw new StoveException("Erreur du cloud " + r.code + " (" + path + ") " + body.substring(0, Math.min(150, body.length())));
        }
        return r.json();
    }

    private static double jwtExpiry(String jwt) {
        try {
            String payload = jwt.split("\\.")[1];
            String json = new String(java.util.Base64.getUrlDecoder().decode(payload), StandardCharsets.UTF_8);
            return new JSONObject(json).optDouble("exp", 0);
        } catch (Exception e) {
            return System.currentTimeMillis() / 1000.0 + 300;
        }
    }

    // -------------------------------------------------------------- connexion
    private void login() throws StoveException {
        try {
            JSONObject signup = new JSONObject()
                .put("phone_type", "Android").put("phone_id", appId).put("phone_version", "1.0")
                .put("language", "fr").put("id_app", appId).put("push_notification_token", appId)
                .put("push_notification_active", false);
            Resp s = http("POST", "/appSignup", signup, headers());
            if (s.code != 200 && s.code != 201) throw new AuthException("Inscription de l'application refusée (" + s.code + ")");

            Map<String, String> h = headers();
            h.put("local", "true");
            h.put("Authorization", appId);
            Resp r = http("POST", "/userLogin", new JSONObject().put("email", email).put("password", password), h);
            if (r.code != 200) throw new AuthException(loginError(r.body));
            JSONObject data = r.json();
            token = data.getString("token");
            refreshToken = data.optString("refresh_token", null);
            tokenExpires = jwtExpiry(token);
        } catch (org.json.JSONException e) {
            throw new StoveException("Réponse de connexion illisible");
        }
    }

    /** Message clair selon la réponse du cloud à la connexion. */
    static String loginError(String body) {
        if (body == null) body = "";
        if (body.contains("LOGIN_INVALID_PASSWORD")) {
            return "Mot de passe incorrect pour ce compte Easy Connect Plus. Utilisez « Mot de passe oublié » "
                + "dans l'appli Easy Connect Plus si besoin.";
        }
        if (body.contains("LOGIN_USER_NOT_FOUND")) {
            return "Aucun compte avec cet e-mail sur cette appli. Vérifiez l'e-mail, ou choisissez "
                + "« Easy Connect » / « Easy Connect Poêle » si c'est l'appli que vous utilisez.";
        }
        return "Connexion refusée : vérifiez l'e-mail et le mot de passe Easy Connect Plus";
    }

    private void refresh() throws StoveException {
        if (refreshToken == null) {
            login();
            return;
        }
        try {
            Resp r = http("POST", "/refreshToken", new JSONObject().put("refresh_token", refreshToken), headers());
            if (r.code != 200 && r.code != 201) {
                login();
                return;
            }
            token = r.json().getString("token");
            tokenExpires = jwtExpiry(token);
        } catch (org.json.JSONException e) {
            login();
        }
    }

    // ---------------------------------------------------------------- poêles
    @Override
    public Map<String, Boolean> onlineStatus() throws Exception {
        JSONObject data = call("POST", "/deviceList", new JSONObject(), true);
        JSONArray list = data.optJSONArray("device");
        Map<String, Boolean> out = new java.util.HashMap<>();
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject dev = list.getJSONObject(i);
            out.put(dev.getString("id_device"), dev.optBoolean("is_online", false));
        }
        return out;
    }

    @Override
    public List<Device> devices() throws Exception {
        JSONObject data = call("POST", "/deviceList", new JSONObject(), true);
        JSONArray list = data.optJSONArray("device");
        List<Device> out = new ArrayList<>();
        if (list == null) return out;
        for (int i = 0; i < list.length(); i++) {
            JSONObject dev = list.getJSONObject(i);
            JSONObject ids = new JSONObject().put("id_device", dev.get("id_device")).put("id_product", dev.get("id_product"));
            JSONObject info = call("POST", "/deviceGetInfo", ids, true).getJSONArray("device_info").getJSONObject(0);
            Device d = new Device();
            d.idDevice = dev.getString("id_device");
            d.idProduct = dev.getString("id_product");
            d.name = dev.optString("name", "Poêle");
            d.serial = dev.optString("product_serial", "");
            d.online = dev.optBoolean("is_online", false);
            d.product = dev.optString("name_product", "");
            d.mapId = info.getString("id_registers_map");
            d.mac = dev.optString("mac", info.optString("mac", ""));
            d.registers = registersMap(d);
            out.add(d);
        }
        return out;
    }

    private Map<String, JSONObject> registersMap(Device d) throws Exception {
        JSONObject payload = new JSONObject().put("id_device", d.idDevice).put("id_product", d.idProduct)
            .put("last_update", "2018-06-03T08:59:54.043");
        JSONArray maps = call("POST", "/deviceGetRegistersMap", payload, true)
            .getJSONObject("device_registers_map").getJSONArray("registers_map");
        Map<String, JSONObject> out = new LinkedHashMap<>();
        for (int i = 0; i < maps.length(); i++) {
            JSONObject m = maps.getJSONObject(i);
            if (!m.optString("id").equals(d.mapId)) continue;
            JSONArray regs = m.getJSONArray("registers");
            for (int j = 0; j < regs.length(); j++) {
                JSONObject reg = regs.getJSONObject(j);
                out.put(reg.getString("reg_key").toLowerCase(), reg);
            }
        }
        return out;
    }

    private JSONObject waitJob(String id) throws Exception {
        long deadline = System.currentTimeMillis() + 40000;
        long delay = 1000;
        while (System.currentTimeMillis() < deadline) {
            Thread.sleep(delay);
            JSONObject res = call("GET", "/deviceJobStatus/" + id, null, true);
            String status = res.optString("jobAnswerStatus");
            if ("completed".equals(status)) return res;
            if (!"waiting".equals(status)) throw new StoveException("Le poêle n'a pas répondu correctement (" + status + ")");
            delay = Math.min(delay + 1000, 5000);
        }
        throw new StoveException("Le poêle ne répond pas (délai dépassé). Est-il connecté au wifi ?");
    }

    @Override
    public Map<Integer, Integer> read(Device d) throws Exception {
        JSONObject payload = new JSONObject().put("id_device", d.idDevice).put("id_product", d.idProduct).put("BufferId", 1);
        JSONObject answer = waitJob(call("POST", "/deviceGetBufferReading", payload, true).getString("idRequest"));
        JSONObject data = answer.optJSONObject("jobAnswerData");
        Map<Integer, Integer> out = new HashMap<>();
        if (data == null) return out;
        JSONArray items = data.optJSONArray("Items"), values = data.optJSONArray("Values");
        if (items == null || values == null) return out;
        for (int i = 0; i < Math.min(items.length(), values.length()); i++) {
            out.put(items.getInt(i), values.getInt(i));
        }
        return out;
    }

    @Override
    public void write(Device d, LinkedHashMap<String, Integer> raw) throws Exception {
        JSONArray bits = new JSONArray(), endians = new JSONArray(), items = new JSONArray(), masks = new JSONArray(), values = new JSONArray();
        for (Map.Entry<String, Integer> e : raw.entrySet()) {
            JSONObject reg = d.registers.get(e.getKey());
            bits.put(8);
            endians.put("L");
            items.put(reg.getInt("offset"));
            masks.put(reg.getInt("mask"));
            values.put(e.getValue());
        }
        JSONObject payload = new JSONObject().put("id_device", d.idDevice).put("id_product", d.idProduct)
            .put("Protocol", "RWMSmaster").put("BitData", bits).put("Endianess", endians)
            .put("Items", items).put("Masks", masks).put("Values", values);
        JSONObject answer = waitJob(call("POST", "/deviceRequestWriting", payload, true).getString("idRequest"));
        JSONObject data = answer.optJSONObject("jobAnswerData");
        if (data == null || !data.has("Cmd")) throw new StoveException("Le poêle n'a pas confirmé la commande");
    }
}
