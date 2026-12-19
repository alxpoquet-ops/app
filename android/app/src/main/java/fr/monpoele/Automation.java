package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.Objects;

/** Programmation horaire et régulation par thermomètre externe (voir poele/automation.py). */
final class Automation implements Stove.Listener {
    static final String[] DAYS = {"lun", "mar", "mer", "jeu", "ven", "sam", "dim"};
    static final long CORRECTION_INTERVAL_MS = 20 * 60 * 1000;
    static final double MAX_CORRECTION = 5.0;
    static final long HISTORY_STEP_MS = 5 * 60 * 1000;
    static final int HISTORY_POINTS = 48 * 12;

    final Stove stove;
    final Thermometer thermometer;
    final Store store;
    JSONObject settings;
    Double manualTarget;
    boolean manualHeat;
    JSONObject override; // {"until": secondes, "on": bool|null, "temp": nombre|null}
    JSONArray history;
    private String lastGoal;
    private long lastCorrection;
    String lastAction, lastError, regulation;
    Runnable onAction = () -> { };

    Automation(Stove stove, Thermometer thermometer, Store store) {
        this.stove = stove;
        this.thermometer = thermometer;
        this.store = store;
        settings = store.settings();
        JSONObject saved = store.object("automation");
        manualTarget = Num.opt(saved, "manual_target");
        manualHeat = saved.optBoolean("manual_heat", false);
        override = saved.optJSONObject("override");
        history = store.array("history");
        stove.listeners.add(this);
    }

    // ------------------------------------------------------------ planning
    static int minutes(String hhmm) {
        String[] p = hhmm.split(":");
        int h = Integer.parseInt(p[0].trim()), m = Integer.parseInt(p[1].trim());
        if (h < 0 || h > 23 || m < 0 || m > 59) throw new IllegalArgumentException("Heure invalide : " + hhmm);
        return h * 60 + m;
    }

    static boolean hasDay(JSONArray days, int d) {
        for (int i = 0; i < days.length(); i++) if (days.optInt(i, -1) == d) return true;
        return false;
    }

    static boolean slotActive(JSONObject slot, LocalDateTime now) {
        if (!slot.optBoolean("enabled", true)) return false;
        int start = minutes(slot.optString("start")), end = minutes(slot.optString("end"));
        int minute = now.getHour() * 60 + now.getMinute();
        int day = now.getDayOfWeek().getValue() - 1, prev = (day + 6) % 7;
        JSONArray days = slot.optJSONArray("days");
        if (days == null) days = new JSONArray();
        if (start < end) return hasDay(days, day) && start <= minute && minute < end;
        if (start > end) return (hasDay(days, day) && minute >= start) || (hasDay(days, prev) && minute < end);
        return hasDay(days, day);
    }

    /** {on: Boolean, temp: Double, slot: JSONObject|null} */
    static JSONObject desired(JSONObject program, LocalDateTime now) {
        try {
            JSONArray slots = program.optJSONArray("slots");
            JSONObject best = null;
            if (slots != null) {
                for (int i = 0; i < slots.length(); i++) {
                    JSONObject s = slots.getJSONObject(i);
                    if (slotActive(s, now) && (best == null || s.optDouble("temp") > best.optDouble("temp"))) best = s;
                }
            }
            if (best != null) return new JSONObject().put("on", true).put("temp", best.optDouble("temp")).put("slot", best);
            JSONObject outside = program.optJSONObject("outside");
            if (outside != null && "temp".equals(outside.optString("mode"))) {
                return new JSONObject().put("on", true).put("temp", outside.optDouble("temp", 17));
            }
            return new JSONObject().put("on", false);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static String key(JSONObject goal) {
        Object on = goal.opt("on");
        Double t = Num.opt(goal, "temp");
        return (on == null ? "null" : on.toString()) + "|" + (t == null ? "null" : Num.plain(t));
    }

    /** Prochain changement du programme, ou null. */
    static LocalDateTime nextChange(JSONObject program, LocalDateTime now) {
        LocalDateTime t = now.truncatedTo(ChronoUnit.MINUTES);
        String current = key(desired(program, t));
        for (int i = 0; i < 8 * 24 * 60; i++) {
            t = t.plusMinutes(1);
            if (!key(desired(program, t)).equals(current)) return t;
        }
        return null;
    }

    static String describeGoal(JSONObject goal) {
        if (Boolean.FALSE.equals(goal.opt("on"))) return "éteint";
        Double t = Num.opt(goal, "temp");
        return t == null ? "allumé" : Num.fr(t) + " °C";
    }

    static JSONObject validateProgram(JSONObject program) throws Exception {
        JSONArray slots = new JSONArray();
        JSONArray in = program.optJSONArray("slots");
        if (in != null) {
            for (int i = 0; i < in.length(); i++) {
                JSONObject s = in.getJSONObject(i);
                minutes(s.getString("start"));
                minutes(s.getString("end"));
                double temp = s.getDouble("temp");
                if (temp < 5 || temp > 35) throw new IllegalArgumentException("La température d'un créneau doit être entre 5 et 35 °C");
                JSONArray days = new JSONArray();
                for (int d = 0; d < 7; d++) if (hasDay(s.optJSONArray("days") == null ? new JSONArray() : s.optJSONArray("days"), d)) days.put(d);
                slots.put(new JSONObject().put("id", s.optString("id", "c" + i)).put("enabled", s.optBoolean("enabled", true))
                    .put("days", days).put("start", s.getString("start")).put("end", s.getString("end")).put("temp", temp));
            }
        }
        JSONObject outside = program.optJSONObject("outside");
        if (outside == null) outside = new JSONObject();
        return new JSONObject().put("enabled", program.optBoolean("enabled", false)).put("slots", slots)
            .put("outside", new JSONObject().put("mode", "temp".equals(outside.optString("mode")) ? "temp" : "off")
                .put("temp", outside.optDouble("temp", 17)));
    }

    // --------------------------------------------------------------- réglages
    private synchronized void saveState() {
        try {
            store.save("automation", new JSONObject()
                .put("manual_target", manualTarget == null ? JSONObject.NULL : manualTarget)
                .put("manual_heat", manualHeat)
                .put("override", override == null ? JSONObject.NULL : override));
        } catch (Exception ignored) {
        }
    }

    synchronized void updateSettings(JSONObject s) {
        store.saveSettings(s);
        settings = store.settings();
        override = null;
        lastGoal = null;
        saveState();
        stove.refreshRequester.run();
    }

    JSONObject program() {
        return settings.optJSONObject("program");
    }

    JSONObject therm() {
        return settings.optJSONObject("thermometer");
    }

    Double externalTemp() {
        if (!therm().optBoolean("enabled")) return null;
        return thermometer.freshTemperature(therm().optDouble("max_age_minutes", 30));
    }

    private synchronized JSONObject overrideActive() {
        if (override != null && override.optDouble("until", 0) > System.currentTimeMillis() / 1000.0) return override;
        if (override != null) {
            override = null;
            saveState();
        }
        return null;
    }

    // -------------------------------------------------------------- objectif
    synchronized JSONObject goal(LocalDateTime now) throws Exception {
        boolean thermostat = therm().optBoolean("enabled") && "onoff".equals(therm().optString("mode"));
        if (program().optBoolean("enabled")) {
            JSONObject g = desired(program(), now);
            JSONObject slot = g.optJSONObject("slot");
            g.remove("slot");
            g.put("reason", slot != null ? "Créneau " + slot.optString("start") + "–" + slot.optString("end") : "Hors créneau");
            JSONObject o = overrideActive();
            if (o != null) {
                if (o.has("on") && !o.isNull("on")) {
                    g.put("on", o.getBoolean("on"));
                    if (!o.getBoolean("on")) g.remove("temp");
                }
                if (o.has("temp") && !o.isNull("temp")) {
                    g.put("temp", o.getDouble("temp"));
                    if (!o.has("on") || o.isNull("on")) g.put("on", true);
                }
                LocalDateTime until = LocalDateTime.ofInstant(Instant.ofEpochSecond((long) o.getDouble("until")), ZoneId.systemDefault());
                g.put("reason", String.format(Locale.FRANCE, "Réglage manuel jusqu'à %02d:%02d", until.getHour(), until.getMinute()));
            }
            return g;
        }
        if (manualTarget == null && stove.targetTemp() != null) {
            manualTarget = stove.targetTemp();
            saveState();
        }
        JSONObject g = new JSONObject().put("on", thermostat ? (Object) manualHeat : JSONObject.NULL).put("reason", "Manuel");
        if (manualTarget != null) g.put("temp", manualTarget);
        return g;
    }

    static Boolean goalOn(JSONObject g) {
        Object o = g.opt("on");
        return o instanceof Boolean ? (Boolean) o : null;
    }

    // ------------------------------------------------------ actions manuelles
    private Double holdUntil() {
        if (!program().optBoolean("enabled")) return null;
        LocalDateTime at = nextChange(program(), LocalDateTime.now());
        if (at == null) at = LocalDateTime.now().plusHours(4);
        return (double) at.atZone(ZoneId.systemDefault()).toEpochSecond();
    }

    void userSetTarget(double temp) throws Exception {
        double[] l = stove.targetLimits();
        if (temp < l[0] || temp > l[1]) throw new IllegalArgumentException("La consigne doit être entre " + Num.plain(l[0]) + " et " + Num.plain(l[1]) + " °C");
        synchronized (this) {
            manualTarget = temp;
            Double until = holdUntil();
            if (until != null) {
                JSONObject o = overrideActive();
                override = o == null ? new JSONObject() : o;
                override.put("until", until).put("temp", temp);
            }
            saveState();
        }
        if (externalTemp() == null) stove.setTarget(temp);
        stove.refreshRequester.run();
    }

    void userPower(boolean on) throws Exception {
        synchronized (this) {
            manualHeat = on;
            Double until = holdUntil();
            if (until != null) {
                JSONObject o = overrideActive();
                override = o == null ? new JSONObject() : o;
                override.put("until", until).put("on", on);
                if (!on) override.put("temp", JSONObject.NULL);
            }
            saveState();
        }
        boolean thermostat = externalTemp() != null && "onoff".equals(therm().optString("mode"));
        if (on && !thermostat && !stove.isOn()) stove.turnOn();
        else if (!on && stove.isOn()) stove.turnOff();
        synchronized (this) {
            lastGoal = null;
        }
        stove.refreshRequester.run();
    }

    synchronized void cancelOverride() {
        override = null;
        lastGoal = null;
        saveState();
        stove.refreshRequester.run();
    }

    // ------------------------------------------------------------------ boucle
    @Override
    public void afterRefresh() {
        try {
            tick();
        } catch (Exception e) {
            lastError = e.getMessage();
        }
    }

    void tick() throws Exception {
        recordHistory();
        String phase = stove.phase();
        if (phase.equals("alarm") || phase.equals("unknown")) return;
        JSONObject g = goal(LocalDateTime.now());
        String k = key(g);
        boolean transition;
        synchronized (this) {
            transition = !k.equals(lastGoal);
        }
        Double ext = externalTemp();
        String mode = therm().optString("mode");
        Boolean on = goalOn(g);
        Double temp = Num.opt(g, "temp");
        String reason = g.optString("reason").toLowerCase(Locale.FRANCE);
        regulation = null;
        try {
            if (temp != null && !Boolean.FALSE.equals(on)) applySetpoint(temp, ext, mode, transition);
            if (Boolean.FALSE.equals(on)) {
                if (transition && stove.isOn()) {
                    stove.turnOff();
                    action("Extinction (" + reason + ")");
                }
            } else if (Boolean.TRUE.equals(on)) {
                if (ext != null && "onoff".equals(mode) && temp != null) thermostat(temp, ext);
                else if (transition && !stove.isOn()) {
                    stove.turnOn();
                    action("Allumage (" + reason + ")");
                }
            }
            synchronized (this) {
                lastGoal = k;
            }
            lastError = null;
        } catch (Exception e) {
            lastError = e.getMessage();
        }
    }

    private void applySetpoint(double target, Double ext, String mode, boolean transition) throws Exception {
        Double current = stove.targetTemp();
        if (ext != null && "offset".equals(mode)) {
            Double room = stove.roomTemp();
            if (room == null) return;
            double correction = Math.max(-MAX_CORRECTION, Math.min(MAX_CORRECTION, room - ext));
            double sp = stove.roundTarget(target + correction);
            regulation = "Sonde du poêle " + Num.fr(room) + " °C, thermomètre " + Num.fr(ext) + " °C → consigne poêle "
                + Num.fr(sp) + " °C pour " + Num.fr(target) + " °C dans la pièce";
            boolean due = transition || System.currentTimeMillis() - lastCorrection >= CORRECTION_INTERVAL_MS;
            if (!Objects.equals(current, sp) && due) {
                stove.setTarget(sp);
                lastCorrection = System.currentTimeMillis();
                action("Consigne poêle corrigée à " + Num.fr(sp) + " °C");
            }
        } else if (ext != null && "onoff".equals(mode)) {
            double sp = stove.roundTarget(target + 2);
            if (!Objects.equals(current, sp)) {
                stove.setTarget(sp);
                action("Consigne poêle à " + Num.fr(sp) + " °C (mode thermostat)");
            }
        } else if (transition) {
            double sp = stove.roundTarget(target);
            if (!Objects.equals(current, sp)) {
                stove.setTarget(sp);
                action("Consigne à " + Num.fr(sp) + " °C");
            }
        }
    }

    private void thermostat(double target, double ext) throws Exception {
        double hyst = therm().optDouble("hysteresis", 0.5);
        long minOn = (long) (therm().optDouble("min_on_minutes", 45) * 60000);
        long minOff = (long) (therm().optDouble("min_off_minutes", 30) * 60000);
        if (stove.isOn()) {
            if (ext >= target + hyst) {
                if (stove.onDurationMs() >= minOn) {
                    stove.turnOff();
                    action("Extinction : " + Num.fr(ext) + " °C atteint (objectif " + Num.fr(target) + " °C)");
                } else {
                    long wait = (minOn - stove.onDurationMs()) / 60000 + 1;
                    regulation = "Température atteinte, extinction dans " + wait + " min (durée minimale de marche)";
                }
            } else {
                regulation = "Chauffe : " + Num.fr(ext) + " °C / objectif " + Num.fr(target) + " °C";
            }
        } else {
            if (ext <= target - hyst) {
                if (stove.offDurationMs() >= minOff) {
                    stove.turnOn();
                    action("Allumage : " + Num.fr(ext) + " °C (objectif " + Num.fr(target) + " °C)");
                } else {
                    long wait = (minOff - stove.offDurationMs()) / 60000 + 1;
                    regulation = "Trop froid, allumage dans " + wait + " min (durée minimale d'arrêt)";
                }
            } else {
                regulation = "En attente : " + Num.fr(ext) + " °C / objectif " + Num.fr(target) + " °C";
            }
        }
    }

    private void action(String text) {
        LocalDateTime now = LocalDateTime.now();
        lastAction = String.format(Locale.FRANCE, "%02d:%02d · %s", now.getHour(), now.getMinute(), text);
        onAction.run();
    }

    private synchronized void recordHistory() throws Exception {
        long now = System.currentTimeMillis();
        if (history.length() > 0 && now - history.getJSONObject(history.length() - 1).getLong("t") * 1000 < HISTORY_STEP_MS) return;
        JSONObject g = goal(LocalDateTime.now());
        Double goalTemp = Boolean.FALSE.equals(goalOn(g)) ? null : Num.opt(g, "temp");
        history.put(new JSONObject().put("t", now / 1000).put("room", Num.json(stove.roomTemp()))
            .put("ext", Num.json(externalTemp())).put("goal", Num.json(goalTemp)).put("on", stove.isOn()));
        while (history.length() > HISTORY_POINTS) history.remove(0);
        store.save("history", history);
    }

    // -------------------------------------------------------------------- état
    synchronized JSONObject state() throws Exception {
        LocalDateTime now = LocalDateTime.now();
        JSONObject g = goal(now);
        Object next = JSONObject.NULL;
        if (program().optBoolean("enabled")) {
            LocalDateTime at = nextChange(program(), now);
            JSONObject o = overrideActive();
            if (o != null) at = LocalDateTime.ofInstant(Instant.ofEpochSecond((long) o.getDouble("until")), ZoneId.systemDefault());
            if (at != null) {
                JSONObject upcoming = desired(program(), at);
                String day = at.toLocalDate().equals(now.toLocalDate()) ? "aujourd'hui"
                    : at.toLocalDate().equals(now.toLocalDate().plusDays(1)) ? "demain" : DAYS[at.getDayOfWeek().getValue() - 1];
                next = new JSONObject().put("at", at.toString())
                    .put("text", String.format(Locale.FRANCE, "%s à %02d:%02d → %s", day, at.getHour(), at.getMinute(), describeGoal(upcoming)));
            }
        }
        Boolean on = goalOn(g);
        JSONObject th = thermometer.state();
        th.put("enabled", therm().optBoolean("enabled")).put("mode", therm().optString("mode"))
            .put("name", therm().optString("name")).put("used", externalTemp() != null);
        return new JSONObject()
            .put("program_enabled", program().optBoolean("enabled"))
            .put("goal", new JSONObject().put("on", on == null ? JSONObject.NULL : on)
                .put("temp", Num.json(Num.opt(g, "temp"))).put("reason", g.optString("reason")).put("text", describeGoal(g)))
            .put("next", next)
            .put("override", overrideActive() != null)
            .put("thermometer", th)
            .put("regulation", regulation == null ? JSONObject.NULL : regulation)
            .put("last_action", lastAction == null ? JSONObject.NULL : lastAction)
            .put("error", lastError == null ? JSONObject.NULL : lastError);
    }
}
