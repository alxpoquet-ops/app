package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/** Programmation horaire et régulation par thermomètre externe (voir poele/automation.py). */
final class Automation implements Stove.Listener {
    static final String[] DAYS = {"lun", "mar", "mer", "jeu", "ven", "sam", "dim"};
    static final double HEADROOM = 3.0;        // °C de réserve sur la consigne : l'appli dose, le poêle ne se bride plus seul
    /** Alarmes après lesquelles on ne chauffe plus à fond sans contrôle. */
    static final java.util.List<String> FAST_BLOCKERS = java.util.Arrays.asList("draught", "device", "overheat");
    static final double FAST_GAP = 1.0;        // chauffe rapide : écart au thermomètre qui la déclenche…
    static final double FAST_GAP_AGAIN = 1.5;  // … et qui la relance, une fois l'objectif déjà approché
    static final double FAST_MARGIN = 0.1;     // on lève le pied un peu avant l'objectif…
    static final double FAST_LEAD = 5 / 60.0;  // … en comptant ce que la pièce va encore gagner sur sa lancée (heures)
    static final long FAST_SETTLE_MS = 20 * 60 * 1000; // après, la sonde du poêle met ce temps à redevenir représentative
    static final long CORRECTION_INTERVAL_MS = 60 * 60 * 1000; // entre deux corrections de consigne…
    static final long LOWER_INTERVAL_MS = 20 * 60 * 1000;      // … sauf si la pièce est nettement trop chaude ou froide
    static final double ABSENCE_DROP = 2.0;    // °C de moins quand le bouton « Absence » est enfoncé
    static final double TOO_WARM = 0.5;        // °C de trop au thermomètre : puissance mini tout de suite
    static final double MAX_CORRECTION = 5.0;
    static final long HISTORY_STEP_MS = 5 * 60 * 1000;
    static final int HISTORY_POINTS = 7 * 24 * 12;   // 7 jours, un point toutes les 5 min
    static final long FINE_STEP_MS = 55 * 1000;      // et un point par minute…
    static final long FINE_KEEP_MS = 6 * 3600_000L;  // … pour les 6 dernières heures
    static final long POWER_INTERVAL_MS = 20 * 60 * 1000;
    static final int SHORT_HEAT_MINUTES = 30;  // pas d'allumage si le chauffage s'arrête avant
    static final String SHORT_HEAT_TEXT = "Allumage annulé : le chauffage s'arrête dans moins de 30 min";
    static final long POWER_BOOST_INTERVAL_MS = 10 * 60 * 1000;
    static final int POWER_RESERVE = 6;

    final Stove stove;
    final Thermometer thermometer;
    final Store store;
    JSONObject settings;
    Double manualTarget;
    volatile boolean absence;
    boolean manualHeat;
    JSONObject override; // {"until": secondes, "on": bool|null, "temp": nombre|null}
    JSONArray history;
    JSONArray fine;
    JSONArray journal;               // dernières actions de l'appli (pour l'analyse)
    private String lastGoal;
    private long lastCorrection;
    private boolean corrected; // la consigne du poêle a été décalée d'après le thermomètre
    String lastAction, lastError, regulation, powerNote;
    final Efficiency efficiency;
    volatile boolean fast;       // chauffe rapide en cours
    private Double fastDone;     // objectif déjà approché par une chauffe rapide
    private boolean fastEnded;   // vient de finir : consigne et puissance normales tout de suite
    private long fastLast;
    private double headroom;     // réserve en place sur la consigne du poêle
    private Boolean source;      // sonde qui compte : thermomètre (vrai) ou poêle
    Double preheatFor, pauseFor; // verrous (secondes) du changement de programme concerné
    Double powerHoldUntil;
    long lastPowerChange;
    private final java.util.LinkedHashMap<String, Object[]> nextCache = new java.util.LinkedHashMap<>();
    Runnable onAction = () -> { };
    // Allumage refusé, fin de chauffe, cendres, intersaison (voir poele/automation.py).
    volatile String notice;          // message à afficher (allumage refusé, démarrage raté…)
    volatile Long pendingOn;         // allumage demandé mais refusé par le poêle (ms)
    volatile Long ignitionCheck;     // vérifier que l'allumage a bien pris (ms)
    volatile Long burnoutUntil;      // fin de chauffe en cours : extinction à (ms)
    volatile String burnoutReason;
    volatile Long ashWatch;          // extinction (ms) : surveillance du refroidissement des cendres
    volatile Long mildSince;         // depuis quand la pièce est trop chaude
    volatile Double mildPause;       // pause « assez chaud » en cours pour cette consigne
    static final int MAX_REMOTE_RESETS = 2;          // réarmements à distance au plus…
    static final long RESET_WINDOW_MS = 12 * 3600_000L; // …sur 12 h, ensuite vérification sur place
    volatile boolean alarmActive;    // une alarme est-elle en cours (pour la noter une seule fois) ?
    volatile int alarmEpisode;       // +1 à chaque nouvelle alarme (notification du téléphone)
    volatile Long resetAt;           // dernier réarmement à distance (ms)
    volatile int ignAttempts;        // ordres d'allumage envoyés (le cloud en perd parfois)
    volatile boolean sawStart;       // le poêle a-t-il commencé son allumage ?
    volatile long[] offCheck;        // {ms, essais} : vérifier que l'ordre d'extinction a été pris
    volatile boolean finalSeen;      // nettoyage final observé après l'extinction
    volatile JSONObject airRestore;  // réglage d'air à remettre après la fin de chauffe
    volatile double[] preheatEval;   // {heure du créneau (s), objectif, écart de départ, atteint à (s) ou NaN}
    JSONArray alarmLog;              // [{"t" (s), "title", "label", "reset" (s)}]
    final Combustion combustion;     // décrassage, air et granulés

    Automation(Stove stove, Thermometer thermometer, Store store) {
        this.stove = stove;
        this.thermometer = thermometer;
        this.store = store;
        settings = store.settings();
        JSONObject saved = store.object("automation");
        manualTarget = Num.opt(saved, "manual_target");
        manualHeat = saved.optBoolean("manual_heat", false);
        absence = saved.optBoolean("absence", false);
        override = saved.optJSONObject("override");
        history = store.array("history");
        fine = store.array("history_fine");
        journal = store.array("journal");
        powerHoldUntil = Num.opt(saved, "power_hold_until");
        efficiency = new Efficiency(store);
        alarmLog = store.array("alarms");
        combustion = new Combustion(this);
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
        return nextChange(program, now, 8 * 24 * 60);
    }

    static LocalDateTime nextChange(JSONObject program, LocalDateTime now, int limitMinutes) {
        LocalDateTime t = now.truncatedTo(ChronoUnit.MINUTES);
        String current = key(desired(program, t));
        for (int i = 0; i < limitMinutes; i++) {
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
                .put("absence", absence)
                .put("override", override == null ? JSONObject.NULL : override)
                .put("power_hold_until", powerHoldUntil == null ? JSONObject.NULL : powerHoldUntil));
        } catch (Exception ignored) {
        }
    }

    synchronized void updateSettings(JSONObject s) {
        String before = programKey();
        store.saveSettings(s);
        settings = store.settings();
        if (!programKey().equals(before)) {
            // Seul un nouveau programme annule votre réglage manuel : changer la ville ou le thermomètre ne doit
            // pas rallumer un poêle que vous avez éteint.
            override = null;
            lastGoal = null;
            preheatFor = pauseFor = null;
        }
        lastCorrection = 0;
        nextCache.clear();
        saveState();
        stove.refreshRequester.run();
    }

    /** Programme sous une forme comparable (mêmes réglages = même texte). */
    private String programKey() {
        try {
            return validateProgram(program()).toString();
        } catch (Exception e) {
            return "";
        }
    }

    JSONObject eco() {
        return settings.optJSONObject("economy");
    }

    /** Température qui compte : le thermomètre s'il répond, sinon la sonde du poêle (corrigée si l'écart avec
     *  le thermomètre est connu). */
    Double controlTemp() {
        Double ext = externalTemp();
        if (ext == null) ext = estimatedTemp();
        return ext != null ? ext : stove.roomTemp();
    }

    /** Thermomètre muet (téléphone hors de portée…) : la sonde du poêle corrigée de son écart appris. */
    Double estimatedTemp() {
        if (!therm().optBoolean("enabled") || externalTemp() != null) return null;
        Double probe = stove.roomTemp();
        Double bias = efficiency.probeBias(stove.phase());
        return probe == null || bias == null ? null : Math.round((probe - bias) * 10) / 10.0;
    }

    /** Écart à l'objectif quand il ne change pas depuis 1 h 30 (hors montées en température). */
    synchronized JSONObject precision(int hours) throws Exception {
        double since = System.currentTimeMillis() / 1000.0 - hours * 3600;
        List<Double> errs = new ArrayList<>();
        int same = 0;
        Double last = null;
        for (int i = 0; i < history.length(); i++) {
            JSONObject h = history.getJSONObject(i);
            if (h.optDouble("t", 0) < since) continue;
            Double goal = Num.opt(h, "goal");
            Double room = Num.opt(h, "ext");
            if (room == null) room = Num.opt(h, "room");
            if (goal == null || room == null || !h.optBoolean("on", true)) {  // poêle éteint : rien à juger
                same = 0;
                last = null;
                continue;
            }
            same = goal.equals(last) ? same + 1 : 0;
            last = goal;
            if (same >= 18) errs.add(room - goal);
        }
        if (errs.size() < 12) return null;
        double abs = 0, sum = 0;
        int within = 0;
        for (double e : errs) {
            abs += Math.abs(e);
            sum += e;
            if (Math.abs(e) <= 0.5) within++;
        }
        int n = errs.size();
        return new JSONObject().put("mae", Math.round(abs / n * 100) / 100.0).put("within", Math.round(100.0 * within / n))
            .put("bias", Math.round(sum / n * 100) / 100.0).put("hours", Math.round(n * (HISTORY_STEP_MS / 1000.0) / 3600 * 10) / 10.0);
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
    /** Objectif réel : programme (ou manuel), optimisé pour consommer moins. */
    JSONObject goal(LocalDateTime now) throws Exception {
        return goal(now, false);
    }

    synchronized JSONObject goal(LocalDateTime now, boolean commit) throws Exception {
        return optimize(baseGoal(now), now, commit);
    }

    synchronized JSONObject baseGoal(LocalDateTime now) throws Exception {
        return away(usualGoal(now));
    }

    /** Absence : même programme, 2 °C de moins (les réglages eux-mêmes ne changent pas). */
    private JSONObject away(JSONObject g) throws Exception {
        Double temp = g == null ? null : Num.opt(g, "temp");
        if (!absence || temp == null || Boolean.FALSE.equals(goalOn(g))) return g;
        return new JSONObject(g.toString()).put("temp", Math.min(temp, Math.max(stove.targetLimits()[0], temp - ABSENCE_DROP)));
    }

    private JSONObject usualGoal(LocalDateTime now) throws Exception {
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

    // -------------------------------------------------------------- économies
    private synchronized Object[] next(LocalDateTime at, int limit) throws Exception {
        LocalDateTime m = at.truncatedTo(ChronoUnit.MINUTES);
        String k = m + "|" + limit;
        Object[] r = nextCache.get(k);
        if (r == null) {
            if (nextCache.size() > 8) nextCache.clear();
            LocalDateTime t = nextChange(program(), m, limit);
            r = new Object[]{t, t == null ? null : desired(program(), t)};
            nextCache.put(k, r);
        }
        return new Object[]{r[0], away((JSONObject) r[1])};
    }

    private static double epoch(LocalDateTime t) {
        return t.atZone(ZoneId.systemDefault()).toEpochSecond();
    }

    private static String hhmm(LocalDateTime t) {
        return String.format(Locale.FRANCE, "%02d:%02d", t.getHour(), t.getMinute());
    }

    /** Préchauffage et pause courte (seulement quand le programme pilote). Jamais d'arrêt avant l'heure de fin :
     *  la pièce doit être à la bonne température jusqu'au bout du créneau. */
    private JSONObject optimize(JSONObject goal, LocalDateTime now, boolean commit) throws Exception {
        if (!program().optBoolean("enabled") || overrideActive() != null) {
            if (commit) preheatFor = pauseFor = null;
            return goal;
        }
        JSONObject eco = eco();
        Object[] nx = next(now, 8 * 24 * 60);
        LocalDateTime at = (LocalDateTime) nx[0];
        if (at == null) return goal;
        JSONObject upcoming = (JSONObject) nx[1];
        double atTs = epoch(at);
        if (commit) {
            if (preheatFor != null && preheatFor != atTs) preheatFor = null;
            if (pauseFor != null && pauseFor != atTs) pauseFor = null;
        }
        double left = java.time.Duration.between(now, at).getSeconds() / 60.0;
        String hm = hhmm(at);
        Double room = controlTemp();
        Boolean curOn = goalOn(goal);
        Double curTemp = Num.opt(goal, "temp");
        Boolean upOn = goalOn(upcoming);
        Double upTemp = Num.opt(upcoming, "temp");
        boolean stoveOn = stove.isOn();

        // 1) Préchauffage : allumer un temps fixe avant le créneau (1 h 30 par défaut, réglable),
        //    sauf si la pièce est déjà à température.
        boolean warmer = Boolean.TRUE.equals(upOn) && upTemp != null
            && (Boolean.FALSE.equals(curOn) || curTemp == null || curTemp < upTemp - 0.4);
        if (eco.optBoolean("anticipate", true) && warmer) {
            Double lead = null;
            if (room == null || room < upTemp - 0.3) lead = eco.optDouble("preheat_minutes", 90);
            boolean latched = preheatFor != null && preheatFor == atTs;
            if (latched || (lead != null && left <= lead)) {
                if (commit && !latched) {
                    preheatFor = atTs;
                    preheatEval = new double[]{atTs, upTemp, room != null ? upTemp - room : 1.0, Double.NaN};
                    action("Préchauffage : " + (int) left + " min d'avance pour " + Num.fr(upTemp) + " °C à " + hm);
                }
                return new JSONObject().put("on", true).put("temp", upTemp).put("eco", "preheat")
                    .put("reason", "Préchauffage pour " + Num.fr(upTemp) + " °C à " + hm);
            }
        }

        // 2) Pause courte : ne pas éteindre pour rallumer peu après.
        double pause = eco.optDouble("min_pause_minutes", 60);
        boolean pauseLatched = pauseFor != null && pauseFor == atTs;
        if (Boolean.FALSE.equals(curOn) && Boolean.TRUE.equals(upOn) && pause > 0 && left <= pause && (stoveOn || pauseLatched)) {
            double temp = Math.max(5, (upTemp != null ? upTemp : 19) - eco.optDouble("pause_drop", 2));
            if (commit) pauseFor = atTs;
            return new JSONObject().put("on", true).put("temp", temp).put("eco", "pause")
                .put("reason", "Pause courte : maintien à " + Num.fr(temp) + " °C jusqu'à " + hm + " (évite un rallumage)");
        }

        return goal;
    }

    /** Puissance la plus basse qui tient l'objectif : fumées moins chaudes, meilleur rendement. */
    /** Chauffe rapide : loin de l'objectif, pleine puissance et consigne haute (sinon le poêle se bride dès que sa
     *  sonde, dans l'air chaud, est satisfaite). Seulement avec le thermomètre, qui dit quand lever le pied. */
    void updateFast(JSONObject goal) throws Exception {
        Double ext = externalTemp(), target = Num.opt(goal, "temp");
        boolean was = fast;
        String phase = stove.phase();
        if (!stove.isOn()) fastDone = null;
        if (!eco().optBoolean("fast_heat", false) || !eco().optBoolean("auto_power", true) || ext == null || target == null
            || Boolean.FALSE.equals(goalOn(goal)) || burnoutUntil != null || combustion.purge != null || powerHoldUntil != null
            || !(phase.equals("starting") || phase.equals("heating"))) {
            fast = false;
        } else {
            double gap = target - ext;
            if (fast) {
                if (gap - Math.max(0, efficiency.rise(System.currentTimeMillis() / 1000.0)) * FAST_LEAD <= FAST_MARGIN) {
                    fast = false;
                    fastDone = target;
                }
            } else if (gap >= (target.equals(fastDone) ? FAST_GAP_AGAIN : FAST_GAP)) {
                JSONObject budget = stove.writeBudget();
                fast = budget.getInt("used") < budget.getInt("limit") - POWER_RESERVE - 4 && !heatEndsSoon();
            }
        }
        if (fast && !was) action("Chauffe rapide : pièce à " + Num.fr(Math.round(ext * 10) / 10.0) + " °C, objectif " + Num.fr(target) + " °C");
        fastEnded = was && !fast;
        if (fast || was) fastLast = System.currentTimeMillis();
    }

    void autoPower(JSONObject goal, Double ext) throws Exception {
        powerNote = null;
        if (!eco().optBoolean("auto_power", true) || stove.register("power_set") == null) return;
        Double temp = Num.opt(goal, "temp");
        if (!"heating".equals(stove.phase()) || Boolean.FALSE.equals(goalOn(goal)) || temp == null) {
            efficiency.piReset();
            return;
        }
        if (burnoutUntil != null) {
            powerNote = "Fin de chauffe : puissance minimale pour brûler les granulés restants";
            return;
        }
        JSONObject purge = combustion.purge;
        if (purge != null) {
            powerNote = "Décrassage : puissance " + purge.optInt("power") + " jusqu'à " + hhmmSeconds(purge.getDouble("until"));
            return;
        }
        if (powerHoldUntil != null && System.currentTimeMillis() / 1000.0 < powerHoldUntil) {
            powerNote = "Puissance choisie à la main : l'automatique reprend au prochain changement de programme";
            return;
        }
        Double room = ext != null ? ext : stove.roomTemp();
        if (room == null) return;
        int[] pl = stove.powerLimits();
        if (fast) {
            efficiency.piReset();
            powerNote = "Chauffe rapide : puissance " + pl[1] + " jusqu'à l'approche de " + Num.fr(temp) + " °C";
            if (!Objects.equals(stove.values.get("power_set"), (double) pl[1])) {
                stove.setPower(pl[1]);
                lastPowerChange = System.currentTimeMillis();
                action("Puissance " + pl[1] + " (chauffe rapide)");
            }
            return;
        }
        double nowS = System.currentTimeMillis() / 1000.0;
        // moyenne 40 min (la sonde du poêle bouge vite), 15 min avec le thermomètre
        Double smooth = externalTemp() == null ? efficiency.smoothed(nowS) : efficiency.smoothed(nowS, Efficiency.SMOOTH_THERMOMETER);
        if (smooth != null) room = smooth;
        double gap = temp - room;
        JSONObject pi = efficiency.piPower(temp, room, nowS);
        int want = pi.getInt("power");
        Double current = stove.values.get("power_set");
        if (current != null) {
            int cur = current.intValue();
            if (externalTemp() != null && gap <= -TOO_WARM) want = pl[0];  // nettement trop chaud : on n'attend pas
            else if (Math.abs(pi.getDouble("u") - cur) < 1.0) want = cur;      // assez proche : on ne touche à rien
            else if (want > cur + 1 && gap < 1.5) want = cur + 1;         // un cran à la fois, sauf s'il fait vraiment froid
        }
        String gapText = (gap > 0 ? "+" : "") + Num.fr(Math.round(gap * 10) / 10.0);
        powerNote = "Puissance auto : " + want + " sur " + pl[1] + " (écart " + gapText + " °C ; il en faut ≈ "
            + Num.fr(Math.round(pi.getDouble("hold") * 10) / 10.0) + " pour tenir " + Num.fr(temp) + " °C)";
        if (current != null && current.intValue() == want) return;
        long since = System.currentTimeMillis() - lastPowerChange;
        boolean boost = current != null && want > current && gap > 2 && since >= POWER_BOOST_INTERVAL_MS;
        if (since < POWER_INTERVAL_MS && !boost && !fastEnded) return;
        JSONObject budget = stove.writeBudget();
        if (budget.getInt("used") >= budget.getInt("limit") - POWER_RESERVE) {
            powerNote += " · en pause (limite de modifications du jour)";
            return;
        }
        stove.setPower(want);
        lastPowerChange = System.currentTimeMillis();
        action("Puissance " + (current == null ? "?" : Num.fr(current)) + " → " + want + " (écart " + gapText + " °C)");
    }

    Double heatTarget() throws Exception {
        JSONObject g = goal(LocalDateTime.now());
        return Boolean.FALSE.equals(goalOn(g)) ? null : Num.opt(g, "temp");
    }

    /** « 21 °C prévus vers 07:40 » : quand la pièce sera chaude à la puissance actuelle (modèle appris). */
    String prediction() throws Exception {
        String phase = stove.phase();
        Double target = heatTarget(), room = controlTemp();
        if (burnoutUntil != null || !(phase.equals("starting") || phase.equals("heating")) || target == null || room == null || room >= target - 0.2) return null;
        Integer level = stove.powerLevel();
        int lv = level == null || level == 0 ? stove.powerLimits()[1] : level;
        Double minutes = efficiency.etaMinutes(target, room, lv, System.currentTimeMillis() / 1000.0);
        if (minutes == null) return "À cette puissance, la pièce n'atteindra pas " + Num.fr(target) + " °C";
        if (phase.equals("starting")) minutes += 10;
        LocalDateTime at = LocalDateTime.now().plusMinutes(Math.round(minutes));
        return String.format(Locale.FRANCE, "%s °C prévus vers %02d:%02d", Num.fr(target), at.getHour(), at.getMinute());
    }

    JSONObject efficiencyState() throws Exception {
        int[] pl = stove.powerLimits();
        Double ext = externalTemp();
        Integer level = stove.powerLevel();
        JSONObject ctx = new JSONObject().put("program", program()).put("therm_used", ext != null)
            .put("probe", Num.json(stove.roomTemp())).put("ext", Num.json(ext)).put("room", Num.json(controlTemp()))
            .put("phase", stove.phase()).put("level", level == null ? JSONObject.NULL : level)
            .put("pmin", pl[0]).put("pmax", pl[1]).put("flue", Num.json(stove.flueTemp()))
            .put("target", Num.json(heatTarget()));
        JSONObject report = efficiency.report(eco(), ctx, System.currentTimeMillis() / 1000.0);
        JSONArray temps = new JSONArray();
        temps.put(new JSONObject().put("label", "Pièce (sonde du poêle)").put("value", Num.json(stove.roomTemp())));
        if (therm().optBoolean("enabled")) {
            temps.put(new JSONObject().put("label", therm().optString("name", "Thermomètre")).put("value", Num.json(ext)));
        }
        JSONObject out = report.optJSONObject("outdoor");
        if (out != null) temps.put(new JSONObject().put("label", "Extérieur (météo)").put("value", out.opt("temp")));
        JSONArray st = stove.temperatures();
        for (int i = 0; i < st.length(); i++) {
            JSONObject t = st.getJSONObject(i);
            if (!"temp_air_get".equals(t.optString("key"))) temps.put(new JSONObject().put("label", t.get("label")).put("value", t.get("value")));
        }
        report.put("temperatures", temps);
        return report;
    }

    void markCleaned() {
        efficiency.markCleaned();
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
            absence = false;  // une température choisie à la main compte telle quelle
            action("Vous : consigne " + Num.plain(temp) + " °C");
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

    /** Puissance choisie à la main : respectée jusqu'au prochain changement du programme. */
    void userPowerLevel(int level) throws Exception {
        synchronized (this) {
            Double until = holdUntil();
            powerHoldUntil = until != null ? until : System.currentTimeMillis() / 1000.0 + 3 * 3600;
            action("Vous : puissance " + level);
            saveState();
        }
        stove.setPower(level);
    }

    /** Réarme l'alarme à distance (si le poêle et le type d'alarme le permettent), puis rallume si demandé. */
    void userResetAlarm(boolean relight) throws Exception {
        JSONObject info = stove.alarmInfo();
        if (info == null) throw new IllegalArgumentException("Aucune alarme en cours.");
        if (info.getBoolean("safety")) {
            throw new IllegalArgumentException(info.getString("title") + " : alarme de sécurité, vérification sur place obligatoire. "
                + "Réarmez-la sur le poêle une fois la cause corrigée.");
        }
        if (resetsLeft() <= 0) {
            throw new IllegalArgumentException("Déjà deux réarmements à distance en 12 h : allez voir le poêle sur place "
                + "(brasier, granulés, conduit) avant de le rallumer.");
        }
        stove.resetAlarm();
        long now = System.currentTimeMillis();
        resetAt = now;
        alarmActive = false; // si l'alarme revient, c'est une nouvelle alarme
        synchronized (this) {
            if (alarmLog.length() > 0) alarmLog.getJSONObject(alarmLog.length() - 1).put("reset", now / 1000.0);
            store.save("alarms", alarmLog);
        }
        pendingOn = relight ? now : null;
        notice = relight ? "Alarme réarmée : le poêle se rallumera dès qu'il sera prêt."
            : "Alarme réarmée : vous pouvez rallumer le poêle.";
        action("Alarme réarmée à distance (" + info.getString("title") + ")" + (relight ? ", rallumage demandé" : ""));
        stove.refreshRequester.run();
    }

    synchronized int resetsLeft() {
        double now = System.currentTimeMillis() / 1000.0;
        int used = 0;
        for (int i = 0; i < alarmLog.length(); i++) {
            JSONObject e = alarmLog.optJSONObject(i);
            if (e != null && e.has("reset") && now - e.optDouble("reset") < RESET_WINDOW_MS / 1000.0) used++;
        }
        return Math.max(0, MAX_REMOTE_RESETS - used);
    }

    /** Note chaque nouvelle alarme (historique, notification). */
    private void trackAlarm() throws Exception {
        JSONObject info = stove.alarmInfo();
        if (info != null && !alarmActive) {
            alarmActive = true;
            alarmEpisode++;
            synchronized (this) {
                alarmLog.put(new JSONObject().put("t", System.currentTimeMillis() / 1000.0).put("title", info.getString("title"))
                    .put("label", info.opt("label")));
                while (alarmLog.length() > 20) alarmLog.remove(0);
                store.save("alarms", alarmLog);
            }
            action("Alarme : " + info.getString("title") + (info.isNull("label") ? "" : " (" + info.getString("label") + ")"));
            if (FAST_BLOCKERS.contains(info.optString("kind")) && eco().optBoolean("fast_heat", false)) {
                eco().put("fast_heat", false);
                store.saveSettings(settings);
                action("Chauffe rapide coupée : à réactiver après contrôle du conduit et de l'extracteur");
            }
        } else if (info == null) {
            alarmActive = false;
        }
    }

    synchronized JSONObject alarmsState() throws Exception {
        JSONArray log = new JSONArray();
        for (int i = alarmLog.length() - 1; i >= 0 && log.length() < 10; i--) {
            JSONObject e = alarmLog.getJSONObject(i);
            LocalDateTime t = LocalDateTime.ofInstant(Instant.ofEpochMilli((long) (e.getDouble("t") * 1000)), ZoneId.systemDefault());
            log.put(new JSONObject().put("at", String.format(Locale.FRANCE, "%02d/%02d %02d:%02d", t.getDayOfMonth(),
                    t.getMonthValue(), t.getHour(), t.getMinute()))
                .put("title", e.optString("title")).put("label", e.opt("label")).put("reset", e.has("reset")));
        }
        return new JSONObject().put("episode", alarmEpisode).put("resets_left", resetsLeft()).put("log", log);
    }

    void userPower(boolean on) throws Exception {
        userPower(on, false);
    }

    void userPower(boolean on, boolean now) throws Exception {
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
        notice = null;
        mildPause = null;
        mildSince = null;
        if (on) {
            burnoutUntil = null;
            if (!thermostat && !stove.isOn()) turnOn("demandé");
        } else {
            pendingOn = null;
            if (burnoutUntil != null && now) {
                burnoutUntil = 0L; // « Éteindre tout de suite »
                finishBurnout();
            } else if (stove.isOn()) {
                turnOff("demandé", now);
            }
        }
        synchronized (this) {
            lastGoal = null;
        }
        stove.refreshRequester.run();
    }

    /** Bouton « Absence » : 2 °C de moins, jusqu'à ce qu'on rappuie. */
    void userAbsence(boolean on) throws Exception {
        synchronized (this) {
            if (on == absence) return;
            absence = on;
            saveState();
            Double temp = Num.opt(goal(LocalDateTime.now()), "temp");
            action((on ? "Vous : absence" : "Vous : retour d'absence") + (temp == null ? "" : " : " + Num.fr(temp) + " °C"));
        }
        stove.refreshRequester.run();
    }

    synchronized void cancelOverride() {
        override = null;
        powerHoldUntil = null;
        lastGoal = null;
        saveState();
        stove.refreshRequester.run();
    }

    // ------------------------------------------------------------------ boucle
    /** Une seule boucle à la fois : un rafraîchissement demandé pendant la lecture automatique
     *  ne doit pas envoyer deux fois le même ordre au poêle. */
    private final java.util.concurrent.locks.ReentrantLock tickLock = new java.util.concurrent.locks.ReentrantLock();

    @Override
    public void afterRefresh() {
        if (!tickLock.tryLock()) return;
        try {
            tick();
        } catch (Exception e) {
            lastError = e.getMessage();
        } finally {
            tickLock.unlock();
        }
    }

    /** Le chauffage s'arrête dans moins de 30 min : l'allumage (15-20 min) ne servirait à rien. */
    boolean heatEndsSoon() throws Exception {
        return Boolean.FALSE.equals(goalOn(goal(LocalDateTime.now().plusMinutes(SHORT_HEAT_MINUTES))));
    }

    void tick() throws Exception {
        JSONObject g = goal(LocalDateTime.now(), true);
        sample(g);
        recordHistory(g);
        trackAlarm();
        String phase = stove.phase();
        if (phase.equals("alarm")) {
            burnoutUntil = null;
            try {
                combustion.onAlarm();
            } catch (Exception ignored) {
            }
            Long r = resetAt;
            if (r == null || System.currentTimeMillis() - r > 300_000) {
                pendingOn = null; // (juste après un réarmement, le poêle peut encore afficher l'alarme)
                notice = stove.whyNotOn();
            }
        }
        if (phase.equals("alarm") || phase.equals("unknown")) return;
        if (notice != null && (phase.equals("starting") || phase.equals("heating"))) notice = null;
        synchronized (this) {
            if (powerHoldUntil != null && System.currentTimeMillis() / 1000.0 >= powerHoldUntil) {
                powerHoldUntil = null;
                saveState();
            }
        }
        String k = key(g);
        boolean transition;
        synchronized (this) {
            transition = !k.equals(lastGoal);
        }
        Double ext = externalTemp();
        boolean estimated = false;
        if (ext == null) {
            ext = estimatedTemp();
            estimated = ext != null;
        }
        String mode = therm().optString("mode");
        Boolean on = goalOn(g);
        Double temp = Num.opt(g, "temp");
        String reason = g.optString("reason").toLowerCase(Locale.FRANCE);
        regulation = null;
        try {
            // 0) commandes en attente : allumage refusé, fin de chauffe, démarrage raté
            long nowMs = System.currentTimeMillis();
            if (Boolean.FALSE.equals(on)) pendingOn = null;
            Long pending = pendingOn;
            if (pending != null) {
                if (nowMs - pending > 2 * 3600_000L) pendingOn = null;
                else if (stove.canTurnOn()) {
                    if (heatEndsSoon()) {
                        pendingOn = null;
                        action(SHORT_HEAT_TEXT);
                    } else {
                        turnOn("en attente");
                    }
                }
            }
            if (burnoutUntil != null) {
                if (Boolean.TRUE.equals(on) && transition) {
                    burnoutUntil = null;
                    action("Fin de chauffe annulée : le programme redemande du chauffage");
                } else {
                    finishBurnout();
                }
            }
            checkCommands();
            checkPreheat();
            if (airRestore != null && burnoutUntil == null) restoreAir();
            // 1) consigne, 2) marche / arrêt
            updateFast(g);
            if (temp != null && !Boolean.FALSE.equals(on)) applySetpoint(temp, ext, mode, transition);
            if (Boolean.FALSE.equals(on)) {
                // fin de créneau : arrêt à l'heure dite, sans fin de chauffe avant (le poêle souffle et finit
                // son brasier pendant son extinction)
                if (transition && stove.isOn() && burnoutUntil == null) turnOff(reason, true);
            } else if (Boolean.TRUE.equals(on)) {
                if (ext != null && "onoff".equals(mode) && temp != null) thermostat(temp, ext);
                else if (transition && !stove.isOn()) {
                    if (heatEndsSoon()) action(SHORT_HEAT_TEXT);
                    else if (lastGoal != null && externalTemp() != null && temp != null && eco().optBoolean("mild_cycle", true) && ext > temp) {
                        mildPause = temp;  // déjà assez chaud : il s'allumera quand il le faudra
                    } else turnOn(reason);
                }
            }
            // 2 bis) pièce trop chaude depuis un moment : pause, 3) puissance
            mildCycle(g, ext, mode);
            // 2 ter) combustion : décrassage, air et granulés
            combustion.run(g);
            autoPower(g, ext);
            if (estimated && regulation != null) regulation += " · thermomètre muet : sonde du poêle corrigée de son écart appris";
            synchronized (this) {
                lastGoal = k;
            }
            lastError = null;
        } catch (Exception e) {
            lastError = e.getMessage();
        }
    }

    void applySetpoint(double target, Double ext, String mode, boolean transition) throws Exception {
        if (combustion.purge != null) {
            if (!transition) return;  // décrassage : la consigne est montée exprès, on n'y touche pas
            combustion.purge = null;  // le programme change : le décrassage s'arrête
            lastPowerChange = 0;
        }
        Double current = stove.targetTemp();
        if (fast) {
            double sp = stove.roundTarget(target + MAX_CORRECTION);
            corrected = true;
            headroom = HEADROOM;
            regulation = "Chauffe rapide : poêle réglé à " + Num.fr(sp) + " °C le temps d'approcher " + Num.fr(target) + " °C au thermomètre";
            if (!Objects.equals(current, sp)) {
                stove.setTarget(sp);
                action("Consigne poêle à " + Num.fr(sp) + " °C (chauffe rapide)");
            }
            return;
        }
        transition |= fastEnded;
        if (ext != null && "offset".equals(mode)) {
            offsetSetpoint(target, ext, transition, current);
        } else if (ext != null && "onoff".equals(mode)) {
            // Le poêle chauffe franchement ; c'est le thermomètre qui décide de l'arrêt.
            double sp = stove.roundTarget(target + 2);
            corrected = true;
            if (!Objects.equals(current, sp)) {
                stove.setTarget(sp);
                action("Consigne poêle à " + Num.fr(sp) + " °C (mode thermostat)");
            }
        } else if (transition || corrected) {
            // (thermomètre muet et écart inconnu : le poêle reprend la consigne exacte, il ne doit pas surchauffer)
            double sp = stove.roundTarget(target);
            if (!Objects.equals(current, sp)) {
                stove.setTarget(sp);
                action("Consigne à " + Num.fr(sp) + " °C");
            }
            corrected = false;
        }
    }

    /** Consigne du poêle = objectif + écart moyen entre sa sonde et le thermomètre. La sonde du poêle gagne et perd
     *  plusieurs degrés à chaque cycle : l'écart est moyenné sur 1 h, sinon la consigne danserait avec elle (et
     *  userait la limite de modifications du jour). */
    /** Réserve sur la consigne. La sonde du poêle prend 3 à 5 °C de trop en quelques minutes : sans réserve, il repasse
     *  à puissance 1 alors que la pièce est encore froide, puis repart, etc. Aucune réserve si l'appli ne dose pas
     *  elle-même la puissance, si le thermomètre se tait, ou si la pièce est déjà trop chaude. */
    private double wantedHeadroom(double target, double ext) {
        if (externalTemp() == null || !eco().optBoolean("auto_power", true) || powerHoldUntil != null
            || stove.register("power_set") == null) return 0;
        if (headroom > 0) return ext >= target + 1 ? 0 : HEADROOM;
        return ext <= target + 0.3 ? HEADROOM : 0;
    }

    private void offsetSetpoint(double target, double ext, boolean transition, Double current) throws Exception {
        Double probe = stove.roomTemp();
        if (probe == null) return;
        Double offset = efficiency.heatingOffset(System.currentTimeMillis() / 1000.0);
        if (offset == null) offset = probe - ext;
        double head = wantedHeadroom(target, ext);
        transition |= headroom > 0 && head == 0;  // retirer la réserve n'attend pas
        double sp = stove.roundTarget(target + Math.max(-MAX_CORRECTION, Math.min(MAX_CORRECTION, offset + head)));
        String extText = Num.fr(Math.round(ext * 10) / 10.0);
        regulation = "Thermomètre " + extText + " °C, sonde du poêle " + Num.fr(probe) + " °C → poêle réglé à "
            + Num.fr(sp) + " °C pour " + Num.fr(target) + " °C dans la pièce";
        corrected = true;
        if (current != null && !transition) {
            boolean lower = sp < current && ext >= target + 0.5;
            JSONObject budget = stove.writeBudget();
            if (Math.abs(sp - current) < 1 || !stove.isOn()
                || System.currentTimeMillis() - lastCorrection < (lower || ext <= target - 1 ? LOWER_INTERVAL_MS : CORRECTION_INTERVAL_MS)
                || (!lower && budget.getInt("used") >= budget.getInt("limit") - POWER_RESERVE)) return;
        }
        if (!Objects.equals(current, sp)) {
            stove.setTarget(sp);
            lastCorrection = System.currentTimeMillis();
            headroom = head;
            action("Consigne poêle corrigée à " + Num.fr(sp) + " °C (pièce à " + extText + " °C)");
        }
    }

    private void thermostat(double target, double ext) throws Exception {
        double hyst = therm().optDouble("hysteresis", 0.5);
        long minOn = (long) (therm().optDouble("min_on_minutes", 45) * 60000);
        long minOff = (long) (therm().optDouble("min_off_minutes", 30) * 60000);
        if (stove.isOn()) {
            if (ext >= target + hyst) {
                if (stove.onDurationMs() >= minOn) {
                    turnOff(Num.fr(ext) + " °C atteint, objectif " + Num.fr(target) + " °C", false);
                } else {
                    long wait = (minOn - stove.onDurationMs()) / 60000 + 1;
                    regulation = "Température atteinte, extinction dans " + wait + " min (durée minimale de marche)";
                }
            } else {
                if (burnoutUntil != null && ext <= target - hyst) burnoutUntil = null; // il refait froid
                regulation = "Chauffe : " + Num.fr(ext) + " °C / objectif " + Num.fr(target) + " °C";
            }
        } else {
            if (ext <= target - hyst) {
                if (stove.offDurationMs() >= minOff) {
                    turnOn(Num.fr(ext) + " °C, objectif " + Num.fr(target) + " °C");
                } else {
                    long wait = (minOff - stove.offDurationMs()) / 60000 + 1;
                    regulation = "Trop froid, allumage dans " + wait + " min (durée minimale d'arrêt)";
                }
            } else {
                regulation = "En attente : " + Num.fr(ext) + " °C / objectif " + Num.fr(target) + " °C";
            }
        }
    }

    // ---------------------------------------------------- allumer / éteindre
    /** Allume si le poêle l'accepte ; sinon explique et allume dès que possible. */
    boolean turnOn(String reason) throws Exception {
        burnoutUntil = null;
        if (stove.phase().equals("alarm")) {
            pendingOn = null;
            notice = stove.whyNotOn();
            return false;
        }
        if (!stove.canTurnOn()) {
            if (pendingOn == null) {
                pendingOn = System.currentTimeMillis();
                action("Allumage en attente (" + reason + ") : le poêle n'est pas encore prêt");
            }
            notice = stove.whyNotOn();
            return false;
        }
        stove.turnOn();
        pendingOn = null;
        ashWatch = null;
        offCheck = null;
        ignitionCheck = System.currentTimeMillis();
        ignAttempts = 1;
        sawStart = false;
        notice = null;
        action("Allumage (" + reason + ")");
        return true;
    }

    /** Éteint ; avec la fin de chauffe propre, passe d'abord à la puissance mini. */
    void turnOff(String reason, boolean immediate) throws Exception {
        pendingOn = null;
        JSONObject eco = eco();
        double minutes = eco.optDouble("burnout_minutes", 15);
        if (!immediate && eco.optBoolean("clean_shutdown", true) && minutes > 0 && stove.phase().equals("heating")
            && stove.register("power_set") != null) {
            if (burnoutUntil != null) return;
            int pmin = stove.powerLimits()[0];
            Double current = stove.values.get("power_set");
            JSONObject budget = stove.writeBudget();
            if (current != null && current.intValue() != pmin && budget.optInt("used") < budget.optInt("limit") - 2) {
                stove.setPower(pmin);
            }
            boostAir();
            burnoutUntil = System.currentTimeMillis() + (long) (minutes * 60_000);
            burnoutReason = reason;
            action("Fin de chauffe (" + reason + ") : puissance mini, extinction à " + hhmm(burnoutUntil));
            return;
        }
        stove.turnOff();
        burnoutUntil = null;
        afterOff();
        action("Extinction (" + reason + ")");
    }

    void finishBurnout() throws Exception {
        Long until = burnoutUntil;
        if (until == null || System.currentTimeMillis() < until) return;
        burnoutUntil = null;
        if (stove.isOn()) {
            stove.turnOff();
            afterOff();
            action("Extinction (" + burnoutReason + ") : le poêle souffle pour finir de brûler le brasier");
        }
    }

    private void afterOff() {
        ashWatch = System.currentTimeMillis();
        ignitionCheck = null;
        finalSeen = false;
        offCheck = new long[]{System.currentTimeMillis(), 1};
    }

    /** Fin de chauffe : un cran d'air de combustion en plus (si le poêle le permet) pour bien tout brûler. */
    private void boostAir() throws Exception {
        if (!eco().optBoolean("boost_air", true) || airRestore != null) return;
        JSONArray list = stove.airRegisters();
        for (int i = 0; i < list.length(); i++) {
            JSONObject reg = list.getJSONObject(i);
            JSONObject budget = stove.writeBudget();
            if (reg.isNull("value") || reg.isNull("max") || reg.getDouble("value") >= reg.getDouble("max")
                || budget.getInt("used") >= budget.getInt("limit") - POWER_RESERVE) continue;
            double value = reg.getDouble("value");
            double nv = Math.min(reg.getDouble("max"), value + reg.optDouble("step", 1));
            java.util.LinkedHashMap<String, Double> w = new java.util.LinkedHashMap<>();
            w.put(reg.getString("key"), nv);
            stove.write(w);
            airRestore = new JSONObject().put(reg.getString("key"), value);
            action("Fin de chauffe : air renforcé (" + reg.getString("label") + " " + Num.fr(value) + " → " + Num.fr(nv) + ")");
            return;
        }
    }

    private void restoreAir() {
        JSONObject r = airRestore;
        airRestore = null;
        try {
            java.util.LinkedHashMap<String, Double> w = new java.util.LinkedHashMap<>();
            for (java.util.Iterator<String> it = r.keys(); it.hasNext(); ) {
                String k = it.next();
                w.put(k, r.getDouble(k));
            }
            stove.write(w);
        } catch (Exception e) {
            airRestore = r;
        }
    }

    /** Vérifie que les ordres ont été suivis ; un ordre perdu en route est renvoyé (3 essais au plus). */
    private void checkCommands() throws Exception {
        long now = System.currentTimeMillis();
        String phase = stove.phase();
        Long check = ignitionCheck;
        if (check != null) {
            if (phase.equals("starting") || phase.equals("heating") || phase.equals("idle")) sawStart = true;
            if (now - check > 240_000) {
                if (phase.equals("off") && !sawStart) {
                    if (ignAttempts < 3 && stove.canTurnOn()) {
                        // Le poêle n'a même pas commencé : l'ordre s'est perdu, aucun granulé chargé → on renvoie.
                        ignAttempts++;
                        stove.turnOn();
                        ignitionCheck = now;
                        action("Le poêle n'a pas réagi à l'allumage : nouvel essai (" + ignAttempts + "/3)");
                        return;
                    }
                    notice = "Le poêle n'a pas réagi à l'ordre d'allumage (3 essais). Vérifiez qu'il est "
                        + "en ligne dans Easy Connect Plus et qu'aucune alarme n'est affichée.";
                } else if (phase.equals("off")) {
                    notice = "Le poêle a essayé de s'allumer mais le feu n'a pas pris. Vérifiez sur le poêle : "
                        + "granulés dans le réservoir, brasier vide et bien en place, porte et cendrier fermés.";
                }
                ignitionCheck = null;
            }
        }
        long[] off = offCheck;
        if (off != null && now - off[0] > 180_000) {
            Double code = stove.values.get("status_get");
            boolean stillOn = (phase.equals("starting") || phase.equals("heating") || phase.equals("idle") || phase.equals("cleaning"))
                && (code == null || code != 6);
            if (stillOn && off[1] < 3) {
                offCheck = new long[]{now, off[1] + 1};
                stove.turnOff();
                action("Le poêle n'a pas pris l'ordre d'extinction : nouvel essai (" + (off[1] + 1) + "/3)");
            } else {
                if (stillOn) notice = "Le poêle n'a pas pris l'ordre d'extinction (3 essais) : éteignez-le sur le poêle.";
                offCheck = null;
            }
        }
    }

    /** À l'heure du créneau : la température atteinte est notée dans le journal. */
    private void checkPreheat() throws Exception {
        double[] e = preheatEval;
        if (e == null) return;
        Double room = controlTemp();
        double now = System.currentTimeMillis() / 1000.0;
        if (now < e[0]) {
            if (room != null && room >= e[1] - 0.2 && Double.isNaN(e[3])) e[3] = now;
            return;
        }
        preheatEval = null;
        if (now - e[0] > 900) return; // trou dans les mesures : pas de bilan
        action("Préchauffage : " + Num.fr(room == null ? null : Math.round(room * 10) / 10.0) + " °C à " + hhmmSeconds(e[0])
            + " pour un objectif de " + Num.fr(e[1]) + " °C");
    }

    /** « Allumage prévu vers 05:40 pour 20 °C à 07:00 » (programme actif, créneau plus chaud à venir). */
    String preheatPlan() throws Exception {
        if (!program().optBoolean("enabled") || overrideActive() != null || !eco().optBoolean("anticipate", true)) return null;
        LocalDateTime now = LocalDateTime.now();
        Object[] nx = next(now, 8 * 24 * 60);
        LocalDateTime at = (LocalDateTime) nx[0];
        Double room = controlTemp();
        if (at == null || room == null) return null;
        JSONObject up = (JSONObject) nx[1];
        Double target = Num.opt(up, "temp");
        if (!Boolean.TRUE.equals(goalOn(up)) || target == null) return null;
        JSONObject cur = baseGoal(now);
        Double curTemp = Num.opt(cur, "temp");
        if (!(Boolean.FALSE.equals(goalOn(cur)) || curTemp == null || curTemp < target - 0.4)) return null;
        double atTs = epoch(at);
        if (preheatFor != null && preheatFor == atTs) return "Préchauffage en cours pour " + Num.fr(target) + " °C à " + hhmm(at);
        if (room >= target - 0.3) return null;
        double lead = eco().optDouble("preheat_minutes", 90);
        LocalDateTime start = at.minusSeconds((long) (lead * 60));
        String day = start.toLocalDate().equals(now.toLocalDate()) ? "" : "demain ";
        return "Allumage prévu " + day + "vers " + hhmm(start) + " pour " + Num.fr(target) + " °C à " + hhmm(at);
    }

    private static String hhmm(long ms) {
        LocalDateTime t = LocalDateTime.ofInstant(Instant.ofEpochMilli(ms), ZoneId.systemDefault());
        return String.format(Locale.FRANCE, "%02d:%02d", t.getHour(), t.getMinute());
    }

    static String hhmmSeconds(double seconds) {
        return hhmm((long) (seconds * 1000));
    }

    /** Refroidissement après extinction : quand peut-on vider le brasier ? */
    JSONObject ashState() throws Exception {
        Long since = ashWatch;
        if (since == null) return null;
        double elapsed = (System.currentTimeMillis() - since) / 60000.0;
        String phase = stove.phase();
        if ((phase.equals("starting") || phase.equals("heating")) && elapsed > 3) {
            ashWatch = null; // rallumé
            return null;
        }
        if (elapsed > 6 * 60) {
            ashWatch = null;
            return null;
        }
        Double flue = stove.flueTemp();
        Double code = stove.values.get("status_get");
        String eng = stove.statusEng() == null ? "" : stove.statusEng();
        boolean cleaning = (code != null && code == 6) || eng.contains("CLEAN");
        if (cleaning) finalSeen = true;
        boolean stopped = phase.equals("off") && !cleaning;
        // Prudence : même fumées froides, on attend au moins 45 min (2 h sans sonde de fumées).
        boolean cold = stopped && ((flue != null && flue <= 45 && elapsed >= 45) || (flue == null && elapsed >= 120));
        return new JSONObject().put("cold", cold).put("flue", Num.json(flue)).put("minutes", (int) elapsed)
            .put("cleaning", cleaning).put("final", finalSeen && stopped);
    }

    /** Pièce trop chaude depuis un moment : le poêle s'arrête, puis se rallume quand elle refroidit. Sans thermomètre,
     *  la sonde du poêle (dans l'air chaud) est peu fiable : il faut 1 °C de trop à puissance mini. */
    void mildCycle(JSONObject g, Double ext, String mode) throws Exception {
        JSONObject eco = eco();
        Double target = Boolean.FALSE.equals(goalOn(g)) ? null : Num.opt(g, "temp");
        if (!eco.optBoolean("mild_cycle", true) || (ext != null && "onoff".equals(mode)) || target == null) {
            mildSince = null;
            mildPause = null;
            return;
        }
        Double room = controlTemp();
        if (room == null) return;
        boolean live = externalTemp() != null;
        double restart = live ? target : target - 0.5;  // l'allumage dure 15 min : la pièce perd encore ≈ 0,5 °C
        String roomText = Num.fr(Math.round(room * 10) / 10.0);
        long minOn = (long) (therm().optDouble("min_on_minutes", 45) * 60000);
        long minOff = (long) (therm().optDouble("min_off_minutes", 30) * 60000);
        Double paused = mildPause;
        if (paused != null) {
            if (stove.isOn() && stove.onDurationMs() > 0 && burnoutUntil == null) {
                mildPause = null; // rallumé (programme, vous…)
                return;
            }
            boolean changed = target.doubleValue() != paused;  // nouvel objectif : on n'attend pas la durée minimale d'arrêt
            mildPause = target;
            if (!stove.isOn() && room <= restart && (changed || stove.offDurationMs() >= minOff) && !heatEndsSoon()) {
                if (turnOn("la pièce refroidit, " + roomText + " °C")) mildPause = null;
            } else {
                regulation = "Pause : la pièce est assez chaude (" + roomText + " °C). Rallumage vers " + Num.fr(restart) + " °C";
            }
            return;
        }
        double over = eco.optDouble("mild_overshoot", 0.5);
        int pmin = stove.powerLimits()[0];
        Integer level = stove.powerLevel();
        boolean hot = live ? room >= target + over - (mildSince != null ? 0.2 : 0) // un dixième de moins ne remet pas à zéro
            : level != null && level == pmin && room >= target + Math.max(1.0, over);
        if (!hot || !stove.phase().equals("heating") || combustion.purge != null || (live && powerHoldUntil != null)) {
            mildSince = null;
            return;
        }
        if (mildSince == null) mildSince = System.currentTimeMillis();
        if (System.currentTimeMillis() - mildSince >= eco.optDouble("mild_minutes", 30) * 60000 && stove.onDurationMs() >= minOn) {
            mildPause = target;
            mildSince = null;
            // déjà au minimum : pas besoin d'une fin de chauffe, le poêle finit son brasier en s'éteignant
            Double set = stove.values.get("power_set");
            turnOff("trop chaud : " + roomText + " °C pour " + Num.fr(target) + " °C", live && set != null && set.intValue() == pmin);
        }
    }

    void resetCorrection() {
        lastCorrection = 0;
    }

    private final Object journalLock = new Object();

    JSONArray journalCopy() throws Exception {
        synchronized (journalLock) {
            return new JSONArray(journal.toString());
        }
    }

    void action(String text) {
        LocalDateTime now = LocalDateTime.now();
        lastAction = String.format(Locale.FRANCE, "%02d:%02d · %s", now.getHour(), now.getMinute(), text);
        synchronized (journalLock) {
            try {
                journal.put(new JSONObject().put("t", System.currentTimeMillis() / 1000).put("text", text));
                while (journal.length() > 80) journal.remove(0);
                store.save("journal", journal);
            } catch (Exception ignored) {
                // le journal ne doit jamais bloquer le pilotage
            }
        }
        onAction.run();
    }

    private void sample(JSONObject g) {
        try {
            int[] pl = stove.powerLimits();
            Double target = Boolean.FALSE.equals(goalOn(g)) ? null : Num.opt(g, "temp");
            double now = System.currentTimeMillis() / 1000.0;
            boolean src = externalTemp() != null;
            if (source != null && src != source) {  // ne pas mélanger deux sondes dans les moyennes
                efficiency.clearRecent();
                efficiency.piReset();
                lastPowerChange = 0;
            }
            source = src;
            efficiency.sample(now, stove.phase(), stove.powerLevel(), controlTemp(), stove.flueTemp(), target, eco(), pl[0], pl[1]);
            // (à pleine puissance l'écart entre les deux sondes est exagéré : on ne l'apprend pas)
            if (!fast && System.currentTimeMillis() - fastLast > FAST_SETTLE_MS) efficiency.learnProbe(now, stove.phase(), stove.roomTemp(), externalTemp());
        } catch (Exception ignored) {
            // les statistiques ne doivent jamais bloquer le pilotage
        }
    }

    /** Courbe : un point toutes les 5 min, puis un par minute sur les 6 dernières heures. */
    synchronized JSONArray historyView() throws Exception {
        long start = fine.length() > 0 ? fine.getJSONObject(0).getLong("t") : Long.MAX_VALUE;
        JSONArray out = new JSONArray();
        for (int i = 0; i < history.length(); i++) {
            JSONObject h = history.getJSONObject(i);
            if (h.getLong("t") < start) out.put(h);
        }
        for (int i = 0; i < fine.length(); i++) out.put(fine.get(i));
        return out;
    }

    private synchronized void recordHistory(JSONObject g) throws Exception {
        long now = System.currentTimeMillis();
        if (fine.length() > 0 && now - fine.getJSONObject(fine.length() - 1).getLong("t") * 1000 < FINE_STEP_MS) return;
        Double goalTemp = Boolean.FALSE.equals(goalOn(g)) ? null : Num.opt(g, "temp");
        Integer level = stove.powerLevel();
        JSONObject point = new JSONObject().put("t", now / 1000).put("room", Num.json(stove.roomTemp()))
            .put("ext", Num.json(externalTemp())).put("goal", Num.json(goalTemp)).put("on", stove.isOn())
            .put("out", Num.json(efficiency.outdoorTemp(now / 1000.0))).put("flue", Num.json(stove.flueTemp()))
            .put("power", level == null ? JSONObject.NULL : level);
        fine.put(point);
        while (fine.length() > 0 && now - fine.getJSONObject(0).getLong("t") * 1000 > FINE_KEEP_MS) fine.remove(0);
        if (history.length() > 0 && now - history.getJSONObject(history.length() - 1).getLong("t") * 1000 < HISTORY_STEP_MS) return;
        history.put(point);
        while (history.length() > HISTORY_POINTS) history.remove(0);
        store.save("history", history);
        store.save("history_fine", fine);
    }

    // -------------------------------------------------------------------- état
    synchronized JSONObject state() throws Exception {
        LocalDateTime now = LocalDateTime.now();
        JSONObject g = goal(now);
        Object next = JSONObject.NULL;
        if (program().optBoolean("enabled")) {
            LocalDateTime at = (LocalDateTime) next(now, 8 * 24 * 60)[0];
            JSONObject o = overrideActive();
            if (o != null) at = LocalDateTime.ofInstant(Instant.ofEpochSecond((long) o.getDouble("until")), ZoneId.systemDefault());
            if (at != null) {
                JSONObject upcoming = away(desired(program(), at));
                String day = at.toLocalDate().equals(now.toLocalDate()) ? "aujourd'hui"
                    : at.toLocalDate().equals(now.toLocalDate().plusDays(1)) ? "demain" : DAYS[at.getDayOfWeek().getValue() - 1];
                next = new JSONObject().put("at", at.toString())
                    .put("text", String.format(Locale.FRANCE, "%s à %02d:%02d → %s", day, at.getHour(), at.getMinute(), describeGoal(upcoming)));
            }
        }
        Boolean on = goalOn(g);
        JSONObject ash = ashState();
        String pred = prediction();
        String plan = preheatPlan();
        JSONObject th = thermometer.state();
        th.put("enabled", therm().optBoolean("enabled")).put("mode", therm().optString("mode"))
            .put("name", therm().optString("name")).put("used", externalTemp() != null);
        return new JSONObject()
            .put("program_enabled", program().optBoolean("enabled"))
            .put("goal", new JSONObject().put("on", on == null ? JSONObject.NULL : on)
                .put("temp", Num.json(Num.opt(g, "temp"))).put("reason", g.optString("reason")).put("text", describeGoal(g)))
            .put("next", next)
            .put("prediction", pred == null ? JSONObject.NULL : pred)
            .put("override", overrideActive() != null)
            .put("absence", new JSONObject().put("on", absence).put("usual", Num.json(Num.opt(usualGoal(now), "temp"))))
            .put("thermometer", th)
            .put("regulation", regulation == null ? JSONObject.NULL : regulation)
            .put("fast", fast)
            .put("power_note", powerNote == null ? JSONObject.NULL : powerNote)
            .put("eco_mode", g.has("eco") ? g.get("eco") : JSONObject.NULL)
            .put("last_action", lastAction == null ? JSONObject.NULL : lastAction)
            .put("notice", notice == null ? JSONObject.NULL : notice)
            .put("alarms", alarmsState())
            .put("preheat_plan", plan == null ? JSONObject.NULL : plan)
            .put("preheat_factor", efficiency.preheatFactor())
            .put("pending_on", pendingOn != null)
            .put("burnout", burnoutUntil == null ? JSONObject.NULL : new JSONObject().put("until", hhmm(burnoutUntil)))
            .put("ash", ash == null ? JSONObject.NULL : ash)
            .put("mild_pause", mildPause != null)
            .put("combustion", combustion.state())
            .put("precision", Num.json(precision(24)))
            .put("estimated", Num.json(estimatedTemp()))
            .put("error", lastError == null ? JSONObject.NULL : lastError);
    }
}
