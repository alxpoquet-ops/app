package fr.monpoele;

import android.content.Context;
import android.net.wifi.WifiManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import fi.iki.elonen.NanoHTTPD;

/** Petit serveur web local : sert l'interface et la même API que la version serveur. */
final class Api extends NanoHTTPD {
    static final int PORT = 8765;
    private final Engine engine;
    private final Context ctx;

    Api(Context ctx, Engine engine) {
        this(ctx, engine, PORT);
    }

    /** ctx peut être null (tests) : pas de fichiers d'interface ni de wifi. */
    Api(Context ctx, Engine engine, int port) {
        super(port);
        this.ctx = ctx == null ? null : ctx.getApplicationContext();
        this.engine = engine;
        if (port != 0) engine.duo.port = port;
    }

    private static final class HttpError extends Exception {
        final Response.IStatus status;

        HttpError(Response.IStatus status, String m) {
            super(m);
            this.status = status;
        }
    }

    @Override
    public Response serve(IHTTPSession session) {
        String path = session.getUri();
        String remote = session.getRemoteIpAddress();
        boolean local = remote == null || remote.equals("127.0.0.1") || remote.equals("::1") || remote.startsWith("0:0:0:0:0:0:0:1");
        try {
            boolean duo = path.equals("/api/duo/hello") || path.equals("/api/duo/pair") || path.equals("/api/duo/tunnel");
            if (!local && !duo && !path.startsWith("/api/thermometre/push")) {
                throw new HttpError(Response.Status.FORBIDDEN, "Accès réservé au téléphone");
            }
            if (!path.startsWith("/api/")) return file(path);
            JSONObject body = new JSONObject();
            if (session.getMethod() == Method.POST || session.getMethod() == Method.PUT) {
                Map<String, String> files = new HashMap<>();
                session.parseBody(files);
                String raw = files.get(session.getMethod() == Method.PUT ? "content" : "postData");
                if (raw != null && session.getMethod() == Method.PUT) raw = new String(java.nio.file.Files.readAllBytes(new java.io.File(raw).toPath()), java.nio.charset.StandardCharsets.UTF_8);
                if (raw != null && !raw.trim().isEmpty()) body = new JSONObject(raw);
            }
            if (path.startsWith("/api/duo")) return json(Response.Status.OK, duo(path, body));
            JSONObject query = new JSONObject();
            for (Map.Entry<String, List<String>> e : session.getParameters().entrySet()) {
                if (!e.getValue().isEmpty()) query.put(e.getKey(), e.getValue().get(0));
            }
            if (path.startsWith("/api/thermometre/push") && !query.has("token") && session.getHeaders().containsKey("x-token")) {
                query.put("token", session.getHeaders().get("x-token"));
            }
            if (engine.duo.remoteApp && !path.equals("/api/session")) {
                Duo.Reply r = engine.duo.call(session.getMethod().name(), path, query, body);
                return json(status(r.code, r.code == 200 ? "OK" : "Erreur"), r.body);
            }
            return json(Response.Status.OK, route(session.getMethod(), path, query, body));
        } catch (Exception e) {
            return error(status(codeOf(e), "Erreur"), message(e));
        }
    }

    private static int codeOf(Exception e) {
        if (e instanceof HttpError) return ((HttpError) e).status.getRequestStatus();
        if (e instanceof SecurityException) return 403;
        if (e instanceof Stove.WriteLimitException) return 429;
        if (e instanceof IllegalArgumentException || e instanceof org.json.JSONException) return 400;
        if (e instanceof Backend.StoveException) return 502;
        if (e instanceof Duo.Unreachable) return 503;
        return 500;
    }

    private static String message(Exception e) {
        return String.valueOf(e.getMessage());
    }

    /** Demande venue de l'autre téléphone par le tunnel chiffré. */
    private Duo.Reply fromPeer(String method, String path, JSONObject query, JSONObject body) {
        try {
            Object out;
            if (path.equals("/api/duo/digest")) out = engine.digest();
            else out = route(Method.valueOf(method), path, query, body);
            return new Duo.Reply(200, out.toString());
        } catch (Exception e) {
            String m = message(e);
            try {
                m = new JSONObject().put("detail", m).toString();
            } catch (org.json.JSONException ignored) {
            }
            return new Duo.Reply(codeOf(e), m);
        }
    }

    /** Deux téléphones : association, liaison, et qui pilote. */
    private Object duo(String path, JSONObject body) throws Exception {
        Duo duo = engine.duo;
        switch (path) {
            case "/api/duo":
                return duo.state();
            case "/api/duo/code":
                if (body.optBoolean("cancel")) {
                    duo.cancelCode();
                    return duo.state();
                }
                return duo.newCode();
            case "/api/duo/link":
                return duo.link(body.optString("code"), body.optString("address"));
            case "/api/duo/unlink":
                duo.unlink();
                return duo.state();
            case "/api/duo/move":
                return duo.move(body.optString("code"), body.optString("address"), body.optBoolean("replace"));
            case "/api/duo/resume":
                duo.resume();
                return duo.state();
            case "/api/duo/forget":
                duo.forgetPeers();
                return duo.state();
            case "/api/duo/hello":
                JSONObject h = duo.hello();
                if (h == null) throw new HttpError(Response.Status.FORBIDDEN, "Accès réservé au téléphone");
                return h;
            case "/api/duo/pair":
                return duo.pair(body);
            case "/api/duo/tunnel":
                return duo.tunnel(body, this::fromPeer);
            default:
                throw new HttpError(Response.Status.NOT_FOUND, "Introuvable");
        }
    }

    private Object state() throws Exception {
        return new JSONObject().put("stove", engine.stove.state()).put("automation", engine.automation.state())
            .put("efficiency", engine.automation.efficiencyState()).put("demo", engine.demo)
            .put("shelly", engine.shelly.state())
            .put("bluetooth", engine.ble == null || engine.ble.status() == null ? JSONObject.NULL : engine.ble.status());
    }

    private Object route(Method m, String path, JSONObject query, JSONObject body) throws Exception {
        if (path.equals("/api/session") && engine.duo.remoteApp) {
            return new JSONObject().put("auth_required", false).put("authenticated", true).put("demo", false)
                .put("platform", "android").put("needs_setup", false).put("role", engine.duo.role());
        }
        if (!engine.duo.pilot() && !path.equals("/api/session")) {
            throw new HttpError(Response.Status.CONFLICT, "Ce téléphone est en veille : l'autre pilote le poêle");
        }
        Stove stove = engine.stove;
        Automation auto = engine.automation;
        switch (path) {
            case "/api/session":
                return new JSONObject().put("auth_required", false).put("authenticated", true).put("demo", engine.demo)
                    .put("platform", "android").put("needs_setup", engine.duo.pilot() && engine.needsSetup).put("role", engine.duo.role());
            case "/api/state":
                engine.markLive(); // appli ouverte : lectures plus fréquentes
                return state();
            case "/api/power":
                auto.userPower(body.getBoolean("on"), body.optBoolean("now", false));
                return state();
            case "/api/alarm/reset":
                auto.userResetAlarm(body.optBoolean("relight", false));
                return state();
            case "/api/dosage": {
                JSONObject reg = null;
                JSONArray list = stove.dosageRegisters();
                JSONArray air = stove.airRegisters();
                for (int i = 0; i < air.length(); i++) list.put(air.get(i));
                for (int i = 0; i < list.length(); i++) {
                    if (list.getJSONObject(i).getString("key").equals(body.optString("key"))) reg = list.getJSONObject(i);
                }
                if (reg == null) throw new IllegalArgumentException("Réglage de dosage inconnu pour ce poêle");
                double value = body.getDouble("value");
                if (!reg.isNull("min")) value = Math.max(reg.getDouble("min"), value);
                if (!reg.isNull("max")) value = Math.min(reg.getDouble("max"), value); // limites du fabricant
                java.util.LinkedHashMap<String, Double> w = new java.util.LinkedHashMap<>();
                w.put(reg.getString("key"), value);
                stove.write(w);
                auto.combustion.userSet(reg.getString("key"), value);  // votre choix devient la référence
                return state();
            }
            case "/api/combustion/feedback": {
                String text = auto.combustion.feedback(body.optString("kind"));
                JSONObject st = (JSONObject) state();
                return st.put("message", text);
            }
            case "/api/purge":
                auto.combustion.startPurge(true);
                return state();
            case "/api/parameters":
                return stove.parameters(auto.eco().optBoolean("combustion_auto", true));
            case "/api/target":
                auto.userSetTarget(body.getDouble("value"));
                return state();
            case "/api/power-level":
                auto.userPowerLevel(body.getInt("value"));
                return state();
            case "/api/wifi/check":
                stove.checkOnline(true);
                try {
                    stove.refresh();
                } catch (Backend.StoveException e) {
                    stove.error = e.getMessage();
                }
                return state();
            case "/api/efficiency/cleaned":
                auto.markCleaned();
                return state();
            case "/api/refresh":
                stove.refresh();
                return state();
            case "/api/absence":
                auto.userAbsence(body.getBoolean("on"));
                return state();
            case "/api/override/cancel":
                auto.cancelOverride();
                return state();
            case "/api/settings":
                if (m == Method.PUT) saveSettings(auto, body);
                return auto.settings;
            case "/api/history":
                return auto.historyView();
            case "/api/journal":
                return auto.journalCopy();
            case "/api/registers":
                return stove.allRegisters();
            case "/api/account":
                if (m == Method.PUT) saveAccount(body);
                JSONObject acc = engine.account();
                return new JSONObject().put("email", acc.optString("email")).put("brand", acc.optString("brand", "easyconnectplus"))
                    .put("device", acc.optString("device")).put("demo", engine.demo)
                    .put("password_set", !acc.optString("password").isEmpty()).put("needs_setup", engine.needsSetup);
            case "/api/thermometre":
                String token = engine.store.secret("thermometer_token", false);
                return engine.thermometer.state().put("token", token).put("shelly", engine.shelly.state())
                    .put("push_url", "http://" + wifiIp() + ":" + PORT + "/api/thermometre/push?token=" + token + "&temperature=");
            case "/api/shelly":
                return shelly(auto, body);
            case "/api/thermometre/scan":
                if (engine.ble == null) throw new HttpError(Response.Status.SERVICE_UNAVAILABLE, "Bluetooth indisponible");
                return engine.ble.discover();
            case "/api/thermometre/push":
                return push(query, body);
            default:
                throw new HttpError(Response.Status.NOT_FOUND, "Introuvable");
        }
    }

    /** Compte Shelly : {server, key} pour connecter, {device} pour choisir, {forget} pour oublier. */
    private JSONObject shelly(Automation auto, JSONObject body) throws Exception {
        ShellyCloud cloud = engine.shelly;
        org.json.JSONArray sensors = new org.json.JSONArray();
        if (body.optBoolean("forget")) {
            cloud.forget();
        } else if (!body.optString("device").isEmpty()) {
            cloud.select(body.getString("device"));
            cloud.poll(System.currentTimeMillis());
        } else {
            sensors = cloud.connect(body.optString("server"), body.optString("key"));
        }
        if (cloud.active() && !auto.therm().optBoolean("enabled")) {
            JSONObject settings = new JSONObject(auto.settings.toString());
            settings.getJSONObject("thermometer").put("enabled", true);
            auto.updateSettings(settings);
        }
        engine.requestRefresh();
        return cloud.state().put("sensors", sensors).put("settings", auto.settings);
    }

    private void saveSettings(Automation auto, JSONObject body) throws Exception {
        JSONObject settings = new JSONObject(auto.settings.toString());
        try {
            if (body.has("program")) settings.put("program", Automation.validateProgram(body.getJSONObject("program")));
            if (body.has("thermometer")) {
                JSONObject t = body.getJSONObject("thermometer");
                settings.put("thermometer", new JSONObject()
                    .put("enabled", t.optBoolean("enabled"))
                    .put("mode", "onoff".equals(t.optString("mode")) ? "onoff" : "offset")
                    .put("hysteresis", Math.max(0.1, Math.min(3.0, t.optDouble("hysteresis", 0.5))))
                    .put("min_on_minutes", Math.max(0, t.optInt("min_on_minutes", 45)))
                    .put("min_off_minutes", Math.max(0, t.optInt("min_off_minutes", 30)))
                    .put("max_age_minutes", Math.max(5, t.optInt("max_age_minutes", 30)))
                    .put("ble_mac", t.optString("ble_mac", "").trim().toUpperCase(Locale.ROOT))
                    .put("name", t.optString("name", "Thermomètre")));
            }
            if (body.has("economy")) settings.put("economy", validateEconomy(body.getJSONObject("economy")));
        } catch (Exception e) {
            throw new IllegalArgumentException("Réglage invalide : " + e.getMessage());
        }
        auto.updateSettings(settings);
        engine.outdoorDue();
        engine.requestRefresh();
    }

    private static double clamp(double v, double lo, double hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    static JSONObject validateEconomy(JSONObject e) throws Exception {
        double kgMin = clamp(e.optDouble("kg_per_hour_min", 0.6), 0.1, 3);
        String city = e.optString("city", "").trim();
        if (city.length() > 60) city = city.substring(0, 60);
        return new JSONObject()
            .put("auto_power", e.optBoolean("auto_power", true))
            .put("anticipate", e.optBoolean("anticipate", true))
            .put("preheat_minutes", (int) clamp(e.optDouble("preheat_minutes", 90), 0, 360))
            .put("min_pause_minutes", (int) clamp(e.optDouble("min_pause_minutes", 60), 0, 240))
            .put("pause_drop", clamp(e.optDouble("pause_drop", 2), 0, 6))
            .put("kg_per_hour_min", kgMin)
            .put("kg_per_hour_max", clamp(e.optDouble("kg_per_hour_max", 2.0), kgMin, 5))
            .put("bag_price", clamp(e.optDouble("bag_price", 7), 0, 50))
            .put("bag_kg", clamp(e.optDouble("bag_kg", 15), 5, 30))
            .put("flue_alert", clamp(e.optDouble("flue_alert", 15), 5, 60))
            .put("clean_shutdown", e.optBoolean("clean_shutdown", true))
            .put("burnout_minutes", (int) clamp(e.optDouble("burnout_minutes", 15), 0, 45))
            .put("mild_cycle", e.optBoolean("mild_cycle", true))
            .put("mild_overshoot", clamp(e.optDouble("mild_overshoot", 0.5), 0.3, 3))
            .put("mild_minutes", (int) clamp(e.optDouble("mild_minutes", 30), 5, 120))
            .put("boost_air", e.optBoolean("boost_air", true))
            .put("purge", e.optBoolean("purge", true))
            .put("purge_hours", clamp(e.optDouble("purge_hours", 2), 1, 8))
            .put("purge_minutes", (int) clamp(e.optDouble("purge_minutes", 15), 5, 30))
            .put("combustion_auto", e.optBoolean("combustion_auto", true))
            .put("fast_heat", e.optBoolean("fast_heat", false))
            .put("city", city);
    }

    private void saveAccount(JSONObject body) throws Exception {
        JSONObject acc = engine.account();
        boolean demo = body.optBoolean("demo", false);
        String email = body.optString("email", "").trim();
        if (!demo && email.isEmpty()) throw new IllegalArgumentException("Indiquez l'e-mail du compte Easy Connect Plus");
        String brand = body.optString("brand", "easyconnectplus");
        if (!AguaCloud.BRANDS.containsKey(brand)) brand = "easyconnectplus";
        acc.put("demo", demo).put("email", email).put("brand", brand).put("device", body.optString("device", "").trim());
        String password = body.optString("password", "");
        if (!password.isEmpty()) acc.put("password", password);
        if (!demo && acc.optString("password").isEmpty()) throw new IllegalArgumentException("Indiquez le mot de passe");
        engine.store.save("account", acc);
        engine.configure();
        if (!demo) {
            // Vérifie tout de suite les identifiants pour afficher une erreur claire.
            try {
                engine.stove.connect();
            } catch (Backend.AuthException e) {
                throw new IllegalArgumentException(e.getMessage());
            }
        }
    }

    private Object push(JSONObject p, JSONObject body) throws Exception {
        for (java.util.Iterator<String> it = body.keys(); it.hasNext(); ) {
            String k = it.next();
            p.put(k, body.get(k));
        }
        String token = p.optString("token", "");
        if (!token.equals(engine.store.secret("thermometer_token", false))) throw new HttpError(Response.Status.FORBIDDEN, "Jeton invalide");
        String temp = first(p, "temperature", "temp", "t");
        if (temp == null) throw new IllegalArgumentException("Paramètre « temperature » manquant");
        String hum = first(p, "humidity", "hum", "h");
        String bat = first(p, "battery", "bat");
        engine.thermometer.update(Double.parseDouble(temp), hum == null ? null : Double.parseDouble(hum),
            bat == null ? null : Double.parseDouble(bat), p.optString("source", "http"));
        return new JSONObject().put("ok", true).put("temperature", engine.thermometer.temperature);
    }

    private static String first(JSONObject p, String... keys) {
        for (String k : keys) if (p.has(k) && !p.isNull(k)) return p.optString(k);
        return null;
    }

    @SuppressWarnings("deprecation")
    private String wifiIp() {
        try {
            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
            int ip = wm.getConnectionInfo().getIpAddress();
            if (ip != 0) return String.format(Locale.ROOT, "%d.%d.%d.%d", ip & 0xff, ip >> 8 & 0xff, ip >> 16 & 0xff, ip >> 24 & 0xff);
        } catch (Exception ignored) {
        }
        return "IP-DU-TELEPHONE";
    }

    // ------------------------------------------------------------- réponses
    private static Response.IStatus status(int code, String text) {
        return new Response.IStatus() {
            @Override
            public String getDescription() {
                return code + " " + text;
            }

            @Override
            public int getRequestStatus() {
                return code;
            }
        };
    }

    private static Response json(Response.IStatus status, Object o) {
        Response r = newFixedLengthResponse(status, "application/json; charset=utf-8", o.toString());
        r.addHeader("Cache-Control", "no-store");
        return r;
    }

    private static Response error(Response.IStatus status, String message) {
        try {
            return json(status, new JSONObject().put("detail", message == null ? "Erreur" : message));
        } catch (Exception e) {
            return newFixedLengthResponse(status, "text/plain", "Erreur");
        }
    }

    private Response file(String path) throws Exception {
        String asset;
        if (path.equals("/") || path.equals("/index.html")) asset = "index.html";
        else if (path.equals("/sw.js")) asset = "sw.js";
        else if (path.equals("/manifest.webmanifest")) asset = "manifest.webmanifest";
        else if (path.startsWith("/static/") && !path.contains("..")) asset = path.substring("/static/".length());
        else throw new HttpError(Response.Status.NOT_FOUND, "Introuvable");
        InputStream in;
        try {
            in = ctx.getAssets().open("www/" + asset);
        } catch (java.io.IOException e) {
            throw new HttpError(Response.Status.NOT_FOUND, "Introuvable");
        }
        String mime = asset.endsWith(".html") ? "text/html; charset=utf-8"
            : asset.endsWith(".js") ? "application/javascript; charset=utf-8"
            : asset.endsWith(".css") ? "text/css; charset=utf-8"
            : asset.endsWith(".svg") ? "image/svg+xml"
            : asset.endsWith(".png") ? "image/png"
            : asset.endsWith(".webmanifest") ? "application/manifest+json" : "application/octet-stream";
        Response r = newChunkedResponse(Response.Status.OK, mime, in);
        r.addHeader("Cache-Control", "no-cache");
        return r;
    }
}
