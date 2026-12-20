package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.locks.ReentrantLock;

/** État du poêle et commandes (voir poele/stove.py). */
final class Stove {
    static final Set<String> STATUS_OFF = new HashSet<>(Arrays.asList("OFF", "FINAL CLEANING", "CLEANING FINAL", "FINAL CLEAN", "STOP", "SHUT OFF", "0", "6"));
    static final Set<String> STATUS_IDLE = new HashSet<>(Arrays.asList("ECO STOP", "STANDBY", "STAND BY", "STAND-BY", "7"));
    static final Set<String> STATUS_ALARM = new HashSet<>(Arrays.asList("ALARM", "ALLARM", "MEMORY ALARM", "ALARM MEMORY", "ALARM MEM.", "MEM.ALM", "MEM. ALARM", "MEM-ALARM", "M. ALLARM", "8", "9"));
    static final Set<String> STATUS_STARTING = new HashSet<>(Arrays.asList("IGNITION", "AWAITING FLAME", "STARTING", "PRELOAD", "PREHEATING", "CHECK UP", "IGNITION FAILED", "1", "2", "3"));
    static final Set<String> STATUS_CLEANING = new HashSet<>(Arrays.asList("CLEANING", "BRAZIER CLEANING", "5"));
    static final String[] ROOM_GET = {"temp_air_get", "temp_air2_get", "temp_air_palm_get", "temp_air_palm2_get"};
    static final String[] ROOM_SET = {"temp_air_set", "temp_air2_set", "temp_air_palm_set"};
    static final String[][] EXTRA = {
        {"temp_gas_flue_get", "Fumées", "°C"}, {"real_power_get", "Puissance réelle", ""}, {"temp_water_get", "Eau", "°C"},
        {"pres_h2o_get", "Pression eau", "bar"}, {"pellet_level_get", "Niveau pellets", ""},
        {"giri_estrattore_get", "Extracteur", "tr/min"}, {"ore_lavoro_tot_get", "Heures de fonctionnement", "h"}};

    interface Listener {
        void afterRefresh();
    }

    static final class WriteLimitException extends Backend.StoveException {
        WriteLimitException(String m) {
            super(m);
        }
    }

    final Backend backend;
    final Store store;
    final String language = "FRE";
    final int eepromLimit;
    final String deviceName;
    final ReentrantLock net = new ReentrantLock();
    final List<Listener> listeners = new ArrayList<>();
    static final int WRITE_TRIES = 3;
    long writeRetryDelayMs = 4000;
    Runnable refreshRequester = () -> { };

    Backend.Device device;
    List<Backend.Device> allDevices = new ArrayList<>();
    Map<String, Double> values = new HashMap<>();
    long updatedAt;
    String error;
    private long onSince, offSince = System.currentTimeMillis();
    volatile boolean offline;      // le poêle ne répond plus au cloud (Wi-Fi coupé ?)
    volatile long lastOk;
    private volatile long onlineChecked;

    Stove(Backend backend, Store store, int eepromLimit, String deviceName) {
        this.backend = backend;
        this.store = store;
        this.eepromLimit = eepromLimit;
        this.deviceName = deviceName;
    }

    // ------------------------------------------------------------------ cycle
    void connect() throws Exception {
        net.lock();
        try {
            allDevices = backend.devices();
        } finally {
            net.unlock();
        }
        if (allDevices.isEmpty()) throw new Backend.StoveException("Aucun poêle trouvé sur ce compte");
        Backend.Device chosen = allDevices.get(0);
        for (Backend.Device d : allDevices) {
            if (deviceName != null && !deviceName.isEmpty() && d.name.equalsIgnoreCase(deviceName)) chosen = d;
        }
        device = chosen;
    }

    void refresh() throws Exception {
        if (device == null) connect();
        Map<Integer, Integer> raw;
        net.lock();
        try {
            raw = backend.read(device);
        } catch (Backend.AuthException e) {
            throw e;
        } catch (Backend.StoveException e) {
            net.unlock();
            try {
                checkOnline(false);
            } finally {
                net.lock();
            }
            if (!device.online) {
                offline = true;
                throw new Backend.StoveException("Le poêle est déconnecté du Wi-Fi : le cloud ne le voit plus. "
                    + "Réglages → « Reconnecter le poêle au Wi-Fi ».");
            }
            throw e;
        } finally {
            net.unlock();
        }
        device.online = true;
        offline = false;
        lastOk = System.currentTimeMillis();
        synchronized (this) {
            Map<String, Double> v = new HashMap<>();
            for (Map.Entry<String, JSONObject> e : device.registers.entrySet()) {
                if (e.getValue().has("offset")) v.put(e.getKey(), Registers.decode(e.getValue(), raw.get(e.getValue().optInt("offset"))));
            }
            Boolean wasOn = values.isEmpty() ? null : isOn();
            values = v;
            updatedAt = System.currentTimeMillis();
            error = null;
            boolean nowOn = isOn();
            if (wasOn == null || nowOn != wasOn) {
                if (nowOn) {
                    onSince = System.currentTimeMillis();
                    offSince = 0;
                } else {
                    offSince = System.currentTimeMillis();
                    onSince = 0;
                }
            }
        }
        for (Listener l : new ArrayList<>(listeners)) {
            try {
                l.afterRefresh();
            } catch (Exception ignored) {
            }
        }
    }

    /** Demande au cloud si le poêle est connecté (au plus toutes les 2 min, sauf si forcé). */
    void checkOnline(boolean force) {
        if (device == null) return;
        if (!force && System.currentTimeMillis() - onlineChecked < 120_000) return;
        onlineChecked = System.currentTimeMillis();
        Map<String, Boolean> status;
        net.lock();
        try {
            status = backend.onlineStatus();
        } catch (Exception e) {
            return;
        } finally {
            net.unlock();
        }
        Boolean on = status == null ? null : status.get(device.idDevice);
        if (on != null) {
            device.online = on;
            offline = !on;
        }
    }

    // ---------------------------------------------------------------- lecture
    synchronized JSONObject register(String key) {
        return device == null || key == null ? null : device.registers.get(key);
    }

    synchronized String find(String[] keys, boolean needValue) {
        if (device == null) return null;
        for (String k : keys) {
            if (device.registers.containsKey(k) && (!needValue || values.get(k) != null)) return k;
        }
        return null;
    }

    synchronized String statusEng() {
        Double v = values.get("status_get");
        if (v == null) return null;
        return String.valueOf(label(register("status_get"), v, "ENG")).trim().toUpperCase();
    }

    private static Object label(JSONObject reg, Double v, String lang) {
        Object d = Registers.describe(reg, v, lang);
        if (d instanceof Double) return Num.plain((Double) d);
        return d;
    }

    synchronized String phase() {
        String eng = statusEng();
        if (eng == null) return "unknown";
        if (STATUS_ALARM.contains(eng)) return "alarm";
        Double code = values.get("status_get");
        if (STATUS_OFF.contains(eng) || (code != null && code == 0)) return "off";
        if (STATUS_IDLE.contains(eng)) return "idle";
        if (STATUS_STARTING.contains(eng)) return "starting";
        if (STATUS_CLEANING.contains(eng)) return "cleaning";
        return "heating";
    }

    synchronized boolean isOn() {
        String p = phase();
        return p.equals("starting") || p.equals("heating") || p.equals("idle") || p.equals("cleaning");
    }

    synchronized long onDurationMs() {
        return onSince == 0 ? 0 : System.currentTimeMillis() - onSince;
    }

    synchronized long offDurationMs() {
        return offSince == 0 ? 0 : System.currentTimeMillis() - offSince;
    }

    /** Tests : fait comme si le poêle était allumé / éteint depuis plus longtemps. */
    synchronized void age(long ms) {
        if (onSince != 0) onSince -= ms;
        if (offSince != 0) offSince -= ms;
    }

    synchronized Double roomTemp() {
        String k = find(ROOM_GET, true);
        return k == null ? null : values.get(k);
    }

    synchronized String targetKey() {
        return find(ROOM_SET, false);
    }

    synchronized Double targetTemp() {
        String k = targetKey();
        return k == null ? null : values.get(k);
    }

    /** {min, max, pas} de la consigne. */
    synchronized double[] targetLimits() {
        JSONObject reg = register(targetKey());
        if (reg == null) return new double[]{5, 35, 1};
        return new double[]{reg.optDouble("set_min", 5), reg.optDouble("set_max", 35), Registers.step(reg)};
    }

    double roundTarget(double value) {
        double[] l = targetLimits();
        double v = Math.round(value / l[2]) * l[2];
        return Math.min(Math.max(v, l[0]), l[1]);
    }

    /** {min, max} de la puissance. */
    synchronized int[] powerLimits() {
        JSONObject reg = register("power_set");
        if (reg == null) return new int[]{1, 5};
        return new int[]{reg.optInt("set_min", 1), reg.optInt("set_max", 5)};
    }

    /** Puissance à laquelle le poêle brûle vraiment (0 s'il ne chauffe pas, null si inconnue). */
    synchronized Integer powerLevel() {
        if (!phase().equals("heating")) return 0;
        Double real = values.get("real_power_get");
        if (real != null && real > 0) return real.intValue();
        Double p = values.get("power_set");
        return p == null ? null : p.intValue();
    }

    // ------------------------------------------------- autorisations du poêle
    /** Le poêle autorise-t-il la commande base (registre base_enable) ? null si inconnu. */
    synchronized Boolean enabled(String base) {
        JSONObject reg = register(base + "_enable");
        return reg == null ? null : Registers.enableOk(reg, values.get(base + "_enable"));
    }

    synchronized boolean canTurnOn() {
        Boolean allowed = enabled("status_managed_on");
        if (allowed != null) return allowed;
        String eng = statusEng() == null ? "" : statusEng();
        Double code = values.get("status_get");
        return phase().equals("off") && (code == null || code != 6) && !eng.contains("CLEAN");
    }

    /** Explication en clair quand le poêle refuse de s'allumer maintenant. */
    synchronized String whyNotOn() {
        String p = phase();
        Object l = register("status_get") == null ? null : Registers.describe(register("status_get"), values.get("status_get"), language);
        String label = l instanceof String && !((String) l).toLowerCase(Locale.FRANCE).contains("extinction") ? (String) l : null;
        if (p.equals("alarm")) {
            String alarm = alarmLabel();
            return "Le poêle est en alarme" + (alarm != null ? " (" + alarm + ")" : "") + " : il refuse de s'allumer. "
                + "Corrigez la cause (granulés, brasier, porte…), puis réarmez-le.";
        }
        if (p.equals("idle")) return "Le poêle est en veille (ECO) : il repartira tout seul quand la pièce refroidira.";
        if (p.equals("starting") || p.equals("heating")) return "Le poêle est déjà allumé.";
        return "Le poêle termine son extinction" + (label != null ? " (" + label + ")" : "") + ". "
            + "Il ne peut pas se rallumer avant la fin (souvent 10 à 20 min) : l'appli l'allumera toute seule juste après.";
    }

    synchronized String alarmLabel() {
        Double v = values.get("alarms_get");
        JSONObject reg = register("alarms_get");
        if (reg == null || v == null || v == 0) return null;
        return String.valueOf(label(reg, v, language));
    }

    // ------------------------------------------------------------- alarmes
    /** {type, mots-clés, titre, conseils, sécurité ("1" = vérification sur place obligatoire)} */
    static final String[][] ALARM_KINDS = {
        {"power", "black|power fail|blackout|tension|coupure|mains", "Coupure de courant",
            "Le courant a été coupé pendant que le poêle fonctionnait. Il s'est mis en sécurité.", "0"},
        {"door", "door|porta|porte", "Porte ouverte", "La porte du foyer ou le cendrier est ouvert : refermez-le bien.", "0"},
        {"device", "probe|sonda|sonde|sensor|encoder|motor|estrat|extract|fan|ventil|coclea|auger", "Panne d'un composant",
            "Une sonde, l'extracteur de fumées ou la vis sans fin est en défaut : contactez votre installateur.", "1"},
        {"overheat", "overheat|over temp|sovratemp|surchauffe|thermostat|termostat|safety|sicurezza|fumes|fumi|flue|smoke|high temp|temp. max",
            "Surchauffe", "Le poêle ou les fumées sont trop chauds (souvent un conduit encrassé ou un ventilateur bloqué). "
            + "Laissez refroidir, faites vérifier : certains poêles ont un thermostat de sécurité à réarmer à la main.", "1"},
        {"draught", "press|depress|vacuum|draught|draft|tirage|air flow|aria|flow", "Défaut de tirage",
            "L'air ou les fumées circulent mal : conduit ou échangeur bouché, prise d'air obstruée, vent fort. "
            + "Faites vérifier et nettoyer le conduit avant de rallumer.", "1"},
        {"ignition", "ignit|accens|allumage|no fire|mancata|start fail", "Allumage raté",
            "Le feu n'a pas pris : réservoir de granulés vide, brasier encrassé ou mal en place, bougie usée. "
            + "Avant de rallumer, il faut que le brasier soit vide de granulés non brûlés.", "0"},
        {"flame", "flame|fiamma|flamme|pellet|fuel|spegn|extinguish|no pellet", "Flamme éteinte",
            "Le feu s'est éteint pendant la chauffe, le plus souvent parce que le réservoir est vide. "
            + "Remplissez-le ; le brasier doit être vide de granulés non brûlés avant de rallumer.", "0"},
    };

    /** Classe une alarme d'après son libellé → {type, titre, conseils, sécurité}. */
    static String[] alarmKind(String text) {
        for (String[] k : ALARM_KINDS) {
            for (String w : k[1].split("\\|")) {
                if (text.contains(w)) return new String[]{k[0], k[2], k[3], k[4]};
            }
        }
        return new String[]{"other", "Alarme du poêle",
            "Regardez l'écran du poêle et sa notice (code de l'alarme), corrigez la cause, puis réarmez.", "0"};
    }

    /** Alarme en cours, expliquée (null s'il n'y en a pas). */
    synchronized JSONObject alarmInfo() throws Exception {
        Double v = values.get("alarms_get");
        boolean active = (v != null && v != 0) || phase().equals("alarm");
        if (!active) return null;
        String label = alarmLabel();
        JSONObject reg = register("alarms_get");
        Object eng = reg == null || v == null || v == 0 ? null : label(reg, v, "ENG");
        String text = ((label == null ? "" : label) + " " + (eng == null ? "" : eng) + " "
            + (statusEng() == null ? "" : statusEng())).toLowerCase(Locale.ROOT);
        String[] k = alarmKind(text);
        String method = alarmResetMethod();
        boolean safety = k[3].equals("1");
        return new JSONObject().put("code", Num.json(v)).put("label", label == null ? JSONObject.NULL : label)
            .put("kind", k[0]).put("title", k[1]).put("advice", k[2]).put("safety", safety)
            .put("method", method == null ? JSONObject.NULL : method).put("resettable", method != null && !safety);
    }

    /** Comment ce poêle se réarme à distance : registre dédié, ordre d'arrêt, ou pas du tout (null). */
    synchronized String alarmResetMethod() {
        if (register("allarm_reset_set") != null && !Boolean.FALSE.equals(enabled("allarm_reset"))) return "register";
        // Sur les cartes Micronova, l'arrêt acquitte l'alarme (comme l'appui long sur le bouton).
        if (register("status_managed_get") != null && !Boolean.FALSE.equals(enabled("status_managed_off"))) return "off";
        return null;
    }

    synchronized boolean canResetAlarm() {
        try {
            JSONObject i = alarmInfo();
            return i != null && i.getBoolean("resettable");
        } catch (Exception e) {
            return false;
        }
    }

    void resetAlarm() throws Exception {
        String method = alarmResetMethod();
        if ("register".equals(method)) write(one("allarm_reset_set", 0));
        else if ("off".equals(method)) write(one("status_managed_get", optionValue("status_managed_get", "OFF", 170)));
        else throw new Backend.StoveException("Ce poêle ne permet pas de réarmer l'alarme à distance : en général, "
            + "maintenez le bouton marche/arrêt du poêle appuyé quelques secondes.");
    }

    /** Réglages de dosage des granulés que le fabricant rend accessibles à distance (souvent aucun). */
    synchronized JSONArray dosageRegisters() throws Exception {
        return tuning(new String[]{"ricett", "recipe", "recette", "correz", "pellet_corr", "corr_pellet", "coclea_corr", "dosag"},
            new String[]{"aria", "air", "estratt", "extract"});
    }

    /** Réglages de l'air de combustion / de l'extracteur accessibles à distance (souvent aucun). */
    synchronized JSONArray airRegisters() throws Exception {
        return tuning(new String[]{"aria", "air_", "_air", "estratt", "extract", "combust", "giri", "aspira", "smoke_fan"},
            new String[]{"temp", "ambient", "room", "canal", "_get"});
    }

    private static String regName(JSONObject reg, String key) {
        String name = reg.optString("reg_name_app", "");
        if (name.isEmpty()) name = reg.optString("reg_name", "");
        return name.isEmpty() ? key : name;
    }

    /** Vitesse de l'extracteur de fumées, si le poêle la publie (lecture seule). */
    synchronized JSONObject extractorSpeed() throws Exception {
        if (device == null) return null;
        String[] words = {"giri", "rpm", "estratt", "extract", "aspira", "smoke_fan", "fumes_fan", "fan_fumi"};
        for (String key : new java.util.TreeSet<>(device.registers.keySet())) {
            JSONObject reg = device.registers.get(key);
            String name = regName(reg, key);
            String k = key.toLowerCase(Locale.ROOT), text = (key + " " + name).toLowerCase(Locale.ROOT);
            if (!k.contains("_get") || k.contains("temp")) continue;
            boolean match = false;
            for (String w : words) match |= text.contains(w);
            Double v = values.get(key);
            if (match && v != null) return new JSONObject().put("key", key).put("label", name).put("value", Num.json(v));
        }
        return null;
    }

    /** Tous les réglages que le poêle laisse modifier à distance, rangés, avec ce que l'appli en fait. */
    synchronized JSONArray parameters(boolean combustionAuto) throws Exception {
        JSONArray out = new JSONArray();
        if (device == null) return out;
        java.util.Set<String> air = new java.util.HashSet<>(), pellet = new java.util.HashSet<>();
        JSONArray a = airRegisters(), p = dosageRegisters();
        for (int i = 0; i < a.length(); i++) air.add(a.getJSONObject(i).getString("key"));
        for (int i = 0; i < p.length(); i++) pellet.add(p.getJSONObject(i).getString("key"));
        String target = targetKey();
        List<JSONObject> list = new ArrayList<>();
        for (String key : new java.util.TreeSet<>(device.registers.keySet())) {
            JSONObject reg = device.registers.get(key);
            String k = key.toLowerCase(Locale.ROOT);
            if (!"SET".equals(reg.optString("reg_type", "SET")) || !reg.has("offset")) continue;
            if (!(k.endsWith("_set") || k.equals("status_managed_get"))) continue;  // lecture seule
            String name = regName(reg, key);
            String text = k + " " + name.toLowerCase(Locale.ROOT);
            String group, note;
            boolean managed;
            if (k.equals("status_managed_get")) {
                group = "base"; managed = true; note = "Allumage et extinction selon votre programme";
            } else if (key.equals(target)) {
                group = "base"; managed = true; note = "Consigne corrigée d'après le thermomètre";
            } else if (k.equals("power_set")) {
                group = "base"; managed = true; note = "Puissance choisie par simulation des 90 prochaines minutes";
            } else if (air.contains(key)) {
                group = "combustion"; managed = combustionAuto;
                note = managed ? "Plus d'air à puissance mini et pendant le décrassage" : "Réglage automatique désactivé";
            } else if (pellet.contains(key)) {
                group = "combustion"; managed = combustionAuto;
                note = managed ? "Un cran de moins quand il fait doux, remis si le feu s'éteint" : "Réglage automatique désactivé";
            } else if (k.contains("allarm") || k.contains("alarm")) {
                group = "base"; managed = true; note = "Réarmement à distance quand c'est sans danger";
            } else if (text.contains("chrono") || text.contains("crono") || text.contains("prog")) {
                group = "chrono"; managed = false; note = "Programmateur du poêle : à laisser désactivé, c'est l'appli qui programme";
            } else if (text.contains("fan") || text.contains("vent") || text.contains("canal")) {
                group = "fan"; managed = false; note = "Ventilation : à votre goût (bruit, répartition de la chaleur)";
            } else {
                group = "other"; managed = false; note = "Non utilisé par l'appli";
            }
            list.add(new JSONObject().put("key", key).put("label", name)
                .put("value", Num.json(Registers.describe(reg, values.get(key), language)))
                .put("min", reg.has("set_min") ? reg.get("set_min") : JSONObject.NULL)
                .put("max", reg.has("set_max") ? reg.get("set_max") : JSONObject.NULL)
                .put("group", group).put("managed", managed).put("note", note).put("eeprom", Registers.isEeprom(reg)));
        }
        List<String> order = java.util.Arrays.asList("base", "combustion", "fan", "chrono", "other");
        list.sort((x, y) -> {
            int c = Integer.compare(order.indexOf(x.optString("group")), order.indexOf(y.optString("group")));
            if (c != 0) return c;
            c = Boolean.compare(!x.optBoolean("managed"), !y.optBoolean("managed"));
            return c != 0 ? c : x.optString("label").compareTo(y.optString("label"));
        });
        for (JSONObject o : list) out.put(o);
        return out;
    }

    private JSONArray tuning(String[] words, String[] exclude) throws Exception {
        JSONArray out = new JSONArray();
        if (device == null) return out;
        for (String key : new java.util.TreeSet<>(device.registers.keySet())) {
            JSONObject reg = device.registers.get(key);
            String name = reg.optString("reg_name_app", reg.optString("reg_name", key));
            String text = (key + " " + name).toLowerCase(Locale.ROOT);
            if (!"SET".equals(reg.optString("reg_type", "SET")) || key.startsWith("chrono") || !reg.has("offset")) continue;
            boolean match = false, excluded = false;
            for (String w : words) match |= text.contains(w);
            for (String w : exclude) excluded |= key.toLowerCase(Locale.ROOT).contains(w);
            if (!match || excluded) continue;
            out.put(new JSONObject().put("key", key).put("label", name).put("value", Num.json(values.get(key)))
                .put("min", reg.has("set_min") ? reg.get("set_min") : JSONObject.NULL)
                .put("max", reg.has("set_max") ? reg.get("set_max") : JSONObject.NULL)
                .put("step", Registers.step(reg)));
        }
        return out;
    }

    synchronized Double flueTemp() {
        return values.get("temp_gas_flue_get");
    }

    /** Toutes les températures publiées par ce poêle : [{key, label, value}]. */
    synchronized JSONArray temperatures() throws Exception {
        JSONArray out = new JSONArray();
        if (device == null) return out;
        for (Map.Entry<String, JSONObject> e : new TreeMap<>(device.registers).entrySet()) {
            Double v = values.get(e.getKey());
            if (v != null && e.getKey().contains("temp") && e.getKey().endsWith("_get")) {
                String name = e.getValue().optString("reg_name_app", "");
                if (name.isEmpty()) name = e.getValue().optString("reg_name", e.getKey());
                out.put(new JSONObject().put("key", e.getKey()).put("label", name).put("value", Num.json(v)));
            }
        }
        return out;
    }

    synchronized JSONObject state() throws Exception {
        JSONObject s = new JSONObject();
        s.put("connected", updatedAt != 0);
        s.put("error", error == null ? JSONObject.NULL : error);
        s.put("updated_at", updatedAt == 0 ? JSONObject.NULL
            : LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(updatedAt), ZoneId.systemDefault())
                .format(DateTimeFormatter.ISO_LOCAL_DATE_TIME).substring(0, 19));
        if (device != null) {
            JSONArray others = new JSONArray();
            for (Backend.Device d : allDevices) others.put(d.name);
            s.put("device", new JSONObject().put("name", device.name).put("serial", device.serial)
                .put("online", device.online).put("product", device.product).put("others", others));
        } else {
            s.put("device", JSONObject.NULL);
        }
        JSONObject statusReg = register("status_get");
        Double code = values.get("status_get");
        s.put("status", new JSONObject().put("code", Num.json(code))
            .put("label", statusReg == null || code == null ? JSONObject.NULL : label(statusReg, code, language))
            .put("phase", phase()));
        s.put("on", isOn());
        s.put("room_temp", Num.json(roomTemp()));
        s.put("target_temp", Num.json(targetTemp()));
        double[] l = targetLimits();
        s.put("target", new JSONObject().put("min", Num.json(l[0])).put("max", Num.json(l[1])).put("step", l[2]));
        JSONObject power = register("power_set");
        s.put("power", power == null ? JSONObject.NULL : new JSONObject().put("value", Num.json(values.get("power_set")))
            .put("min", power.optInt("set_min", 1)).put("max", power.optInt("set_max", 5)));
        s.put("wifi", new JSONObject()
            .put("online", device == null ? JSONObject.NULL : (Object) (device.online && !offline))
            .put("last_ok", lastOk == 0 ? JSONObject.NULL
                : LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(lastOk), ZoneId.systemDefault())
                    .format(DateTimeFormatter.ISO_LOCAL_DATE_TIME).substring(0, 16)));
        Double alarm = values.get("alarms_get");
        JSONObject alarmReg = register("alarms_get");
        s.put("alarm", new JSONObject().put("code", Num.json(alarm))
            .put("label", alarmReg == null || alarm == null ? JSONObject.NULL : label(alarmReg, alarm, language))
            .put("active", (alarm != null && alarm != 0) || phase().equals("alarm"))
            .put("resettable", canResetAlarm())
            .put("info", alarmInfo() == null ? JSONObject.NULL : alarmInfo()));
        s.put("dosage", dosageRegisters());
        s.put("air", airRegisters());
        JSONArray sensors = new JSONArray();
        for (String[] x : EXTRA) {
            Double v = values.get(x[0]);
            if (v != null) {
                sensors.put(new JSONObject().put("key", x[0]).put("label", x[1]).put("unit", x[2])
                    .put("value", Num.json(Registers.describe(register(x[0]), v, language))));
            }
        }
        s.put("sensors", sensors);
        s.put("writes", writeBudget());
        return s;
    }

    synchronized JSONArray allRegisters() throws Exception {
        JSONArray out = new JSONArray();
        if (device == null) return out;
        for (Map.Entry<String, JSONObject> e : new TreeMap<>(device.registers).entrySet()) {
            JSONObject reg = e.getValue();
            Double v = values.get(e.getKey());
            String name = reg.optString("reg_name_app", "");
            if (name.isEmpty()) name = reg.optString("reg_name", e.getKey());
            out.put(new JSONObject().put("key", e.getKey()).put("name", name).put("value", Num.json(v))
                .put("label", Num.json(Registers.describe(reg, v, language)))
                .put("min", reg.has("set_min") ? reg.get("set_min") : JSONObject.NULL)
                .put("max", reg.has("set_max") ? reg.get("set_max") : JSONObject.NULL)
                .put("eeprom", Registers.isEeprom(reg)));
        }
        return out;
    }

    // --------------------------------------------------------------- écriture
    JSONObject writeBudget() throws Exception {
        JSONObject d = store.object("eeprom");
        int used = LocalDate.now().toString().equals(d.optString("date")) ? d.optInt("count", 0) : 0;
        return new JSONObject().put("used", used).put("limit", eepromLimit);
    }

    private synchronized void consume(int count) throws Exception {
        int used = writeBudget().getInt("used");
        if (used + count > eepromLimit) {
            throw new WriteLimitException("Limite de " + eepromLimit + " modifications par jour atteinte "
                + "(protection de la mémoire du poêle). Réessayez demain.");
        }
        store.save("eeprom", new JSONObject().put("date", LocalDate.now().toString()).put("count", used + count));
    }

    void write(LinkedHashMap<String, Double> items) throws Exception {
        if (device == null) throw new Backend.StoveException("Poêle non connecté");
        LinkedHashMap<String, Integer> raw = new LinkedHashMap<>();
        int eeprom = 0;
        for (Map.Entry<String, Double> e : items.entrySet()) {
            JSONObject reg = register(e.getKey());
            if (reg == null) throw new Backend.StoveException("Ce poêle n'a pas de registre « " + e.getKey() + " »");
            double v = e.getValue();
            boolean described = Registers.options(reg, "ENG").containsKey(v);
            if (!described && (v < reg.optDouble("set_min", 0) || v > reg.optDouble("set_max", 255))) {
                throw new IllegalArgumentException("Valeur hors limites pour " + e.getKey() + " : " + Num.plain(v));
            }
            raw.put(e.getKey(), Registers.encode(reg, v));
            if (Registers.isEeprom(reg)) eeprom++;
        }
        if (eeprom > 0) consume(eeprom);
        // Un ordre qui échoue (réseau, cloud) est renvoyé jusqu'à 3 fois.
        for (int attempt = 0; ; attempt++) {
            net.lock();
            try {
                backend.write(device, raw);
                break;
            } catch (Backend.AuthException e) {
                throw e;
            } catch (Backend.StoveException e) {
                if (attempt >= WRITE_TRIES - 1) throw new Backend.StoveException(e.getMessage() + " (" + WRITE_TRIES + " essais)");
            } finally {
                net.unlock();
            }
            Thread.sleep(writeRetryDelayMs * (attempt + 1));
        }
        synchronized (this) {
            values.putAll(items);
        }
        refreshRequester.run();
    }

    private double optionValue(String key, String wanted, double fallback) {
        for (Map.Entry<Double, String> e : Registers.options(register(key), "ENG").entrySet()) {
            if (e.getValue().trim().equalsIgnoreCase(wanted)) return e.getKey();
        }
        return fallback;
    }

    private static LinkedHashMap<String, Double> one(String k, double v) {
        LinkedHashMap<String, Double> m = new LinkedHashMap<>();
        m.put(k, v);
        return m;
    }

    void turnOn() throws Exception {
        write(one("status_managed_get", optionValue("status_managed_get", "ON", 85)));
        synchronized (this) {
            onSince = System.currentTimeMillis();
            offSince = 0;
        }
    }

    void turnOff() throws Exception {
        write(one("status_managed_get", optionValue("status_managed_get", "OFF", 170)));
        synchronized (this) {
            offSince = System.currentTimeMillis();
            onSince = 0;
        }
    }

    double setTarget(double value) throws Exception {
        String key = targetKey();
        if (key == null) throw new Backend.StoveException("Ce poêle n'expose pas de consigne de température");
        value = roundTarget(value);
        Double current = values.get(key);
        if (current != null && current == value) return value;
        write(one(key, value));
        return value;
    }

    void setPower(int value) throws Exception {
        Double current = values.get("power_set");
        if (current != null && current == value) return;
        write(one("power_set", value));
    }
}
