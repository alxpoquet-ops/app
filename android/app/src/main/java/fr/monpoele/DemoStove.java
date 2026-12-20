package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Poêle simulé pour essayer l'appli sans compte (voir poele/demo.py). */
final class DemoStove implements Backend {
    private final Device device = new Device();
    private int status = 0;
    private long statusSince = System.currentTimeMillis();
    private double room = 17.5, flue = 22, target = 21;
    private int power = 3;
    private int alarm = 1; // code d'alarme affiché en état 8 / 9
    private final Map<Integer, Integer> extra = new HashMap<>(); // autres registres réglables
    int failWrites, ignoreWrites; // tests : ordres en échec (réseau) / perdus en route
    private long last = System.currentTimeMillis();

    DemoStove() {
        device.idDevice = "DEMO";
        device.idProduct = "DEMO";
        device.name = "Maison (démo)";
        device.serial = "0000DEMO0001";
        device.online = true;
        device.product = "Free Point (simulé)";
        device.mapId = "demo";
        try {
            String[][] status = {{"0", "Off", "Éteint"}, {"1", "Ignition", "Allumage"}, {"2", "Awaiting flame", "Attente flamme"},
                {"3", "Starting", "Démarrage"}, {"4", "On", "Allumé"}, {"5", "Cleaning", "Nettoyage"}, {"6", "Shut Off", "Extinction"},
                {"7", "Stand-by", "Veille"}, {"8", "Alarm", "Alarme"}, {"9", "Mem. Alarm", "Mémoire alarme"}};
            add("status_get", "État", 33, "#", "#", 0, 255, status);
            add("status_managed_get", "Marche/Arrêt", 232, "#", "#", 0, 255, new String[][]{{"85", "ON", "ON"}, {"170", "OFF", "OFF"}});
            add("temp_air_get", "Température ambiante", 1, "#/2", "#*2", 0, 255, null);
            add("temp_air_set", "Consigne", 32893, "#", "#", 5, 35, null);
            add("power_set", "Puissance", 32894, "#", "#", 1, 5, null);
            add("real_power_get", "Puissance réelle", 34, "#", "#", 0, 255, null);
            add("temp_gas_flue_get", "Température fumées", 2, "#", "#", 0, 255, null);
            add("alarms_get", "Alarmes", 51, "#", "#", 0, 255, new String[][]{{"0", "OK", "OK"},
                {"1", "A01 No ignition", "A01 Allumage raté"}, {"2", "A04 Fumes overtemperature", "A04 Surchauffe fumées"},
                {"3", "Black out", "Coupure de courant"}});
            add("allarm_reset_set", "Réarmement alarme", 33, "#", "#", 0, 255, null);
            add("ore_lavoro_tot_get", "Heures de fonctionnement", 100, "#", "#", 0, 65535, null);
            // Comme sur les vrais poêles : allumage permis seulement à l'arrêt complet (état 0).
            enable("status_managed_on_enable", 0);
            enable("status_managed_off_enable", 1, 2, 3, 4, 5, 7);
            enable("allarm_reset_enable", 8, 9);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private void add(String key, String name, int offset, String f, String inv, int min, int max, String[][] enc) throws Exception {
        JSONObject r = new JSONObject().put("reg_key", key).put("reg_name_app", name).put("offset", offset)
            .put("mask", offset >= 32768 ? 255 : 65535).put("formula", f).put("formula_inverse", inv)
            .put("set_min", min).put("set_max", max).put("is_hex", false).put("eeprom", offset >= 32768).put("step", 1);
        if (enc != null) {
            JSONArray a = new JSONArray();
            for (String[] e : enc) {
                a.put(new JSONObject().put("value", Integer.parseInt(e[0])).put("description", e[1]).put("lang", "ENG"));
                a.put(new JSONObject().put("value", Integer.parseInt(e[0])).put("description", e[2]).put("lang", "FRE"));
            }
            r.put("enc_val", a);
        }
        device.registers.put(key, r);
    }

    private void enable(String key, int... allowed) throws Exception {
        add(key, key, 33, "#", "#", 0, 255, null);
        JSONArray a = new JSONArray();
        for (int v : allowed) a.put(new JSONObject().put("value", v));
        device.registers.get(key).put("reg_type", "ENABLE").put("enable_val", a);
    }

    /** Tests : ajoute un registre au poêle simulé. */
    void addRegister(String key, JSONObject reg) {
        device.registers.put(key, reg);
    }

    @Override
    public List<Device> devices() {
        return Collections.singletonList(device);
    }

    @Override
    public Map<String, Boolean> onlineStatus() {
        return Collections.singletonMap(device.idDevice, device.online);
    }

    /** Tests : simule un module Wi-Fi qui décroche. */
    void setOnline(boolean online) {
        device.online = online;
    }

    private synchronized void simulate() {
        long now = System.currentTimeMillis();
        double dt = Math.min((now - last) / 1000.0, 600);
        last = now;
        double elapsed = (now - statusSince) / 1000.0;
        int[][] next = {{1, 2, 20}, {2, 3, 20}, {3, 4, 20}, {6, 0, 30}};
        for (int[] n : next) {
            if (status == n[0] && elapsed > n[2]) {
                status = n[1];
                statusSince = now;
                break;
            }
        }
        boolean heating = status == 3 || status == 4;
        if (heating && room < target + 0.5) room += dt * 0.004 * power;
        else room -= dt * 0.002 * (room - 12) / 10;
        double goal = heating ? 60 + realPower() * 25 : 20;
        flue += (goal - flue) * Math.min(1, dt / 120);
    }

    /** Comme un vrai poêle : il module à la puissance 1 une fois la consigne atteinte. */
    private int realPower() {
        return status != 3 && status != 4 ? 0 : (room >= target ? 1 : power);
    }

    // Accès pour les tests.
    synchronized void set(int status, double room) {
        this.status = status;
        this.room = room;
        statusSince = System.currentTimeMillis();
    }

    synchronized void setPower(int p) {
        power = p;
    }

    synchronized void setAlarm(int code) {
        alarm = code;
    }

    synchronized void setExtra(int offset, int raw) {
        extra.put(offset, raw);
    }

    synchronized void setFlue(double f) {
        flue = f;
    }

    synchronized int status() {
        return status;
    }

    synchronized int power() {
        return power;
    }

    synchronized double target() {
        return target;
    }

    synchronized Integer extra(int offset) {
        return extra.get(offset);
    }

    @Override
    public synchronized Map<Integer, Integer> read(Device d) throws StoveException {
        if (!device.online) throw new StoveException("Le poêle ne répond pas (délai dépassé). Est-il connecté au wifi ?");
        simulate();
        Map<Integer, Integer> m = new HashMap<>();
        m.put(33, status);
        m.put(232, status >= 1 && status <= 4 ? 85 : 170);
        m.put(1, (int) Math.round(room * 2));
        m.put(32893, (int) target);
        m.put(32894, power);
        m.put(34, realPower());
        m.put(2, (int) Math.round(flue));
        m.put(51, status == 8 || status == 9 ? alarm : 0);
        m.put(100, 1234);
        m.putAll(extra);
        return m;
    }

    @Override
    public synchronized void write(Device d, LinkedHashMap<String, Integer> raw) throws StoveException {
        if (failWrites > 0) {
            failWrites--;
            throw new StoveException("Le poêle n'a pas confirmé l'ordre");
        }
        if (ignoreWrites > 0) {
            ignoreWrites--;
            return;
        }
        simulate();
        long now = System.currentTimeMillis();
        for (Map.Entry<String, Integer> e : raw.entrySet()) {
            int v = e.getValue();
            switch (e.getKey()) {
                case "status_managed_get":
                    if (v == 85 && status == 0) {
                        status = 1;
                        statusSince = now;
                    } else if (v == 170 && status >= 1 && status <= 7 && status != 5 && status != 6) {
                        status = 6;
                        statusSince = now;
                    }
                    break;
                case "allarm_reset_set":
                    if (status == 8 || status == 9) {
                        status = 0;
                        statusSince = now;
                    }
                    break;
                case "temp_air_set":
                    target = v;
                    break;
                case "power_set":
                    power = v;
                    break;
                default:
                    JSONObject reg = device.registers.get(e.getKey());
                    int off = reg == null ? 33 : reg.optInt("offset", 33);
                    if (off != 33 && off != 232 && off != 51) extra.put(off, v);
            }
        }
    }
}
