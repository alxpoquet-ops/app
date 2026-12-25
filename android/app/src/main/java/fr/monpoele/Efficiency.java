package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.TreeSet;

/** Économies : consommation, apprentissage de la maison, rendement et conseils (voir poele/efficiency.py). */
final class Efficiency {
    static final int KEEP_DAYS = 62;
    static final double SAVE_EVERY = 300;
    static final double IGNITION_MINUTES = 15;
    static final double DEFAULT_HEAT_RATE = 2.5;
    static final double DEFAULT_COOL_RATE = 1.0;
    static final double COAST_DROP = 0.5;
    static final double SHUTDOWN_HEAT_MINUTES = 10;
    static final int FLUE_BASE_SAMPLES = 60;
    static final int FLUE_ALERT_SAMPLES = 120;
    static final double OUTDOOR_MAX_AGE = 3 * 3600;
    static final double[] GAP_STEPS = {0.3, 1.0, 2.0, 3.0};
    // Modèle thermique appris : vitesse de la pièce = gain de la puissance − k × (intérieur − extérieur).
    static final double GAIN_WINDOW = 2400;
    static final double GAIN_ALPHA = 0.25;
    static final double CATCH_UP_HOURS = 1.0;
    // Régulation au plus près (voir poele/efficiency.py)
    static final double LAG_MINUTES = 12.0;      // la chaleur suit un changement de puissance avec ≈ 12 min de retard
    static final int PLAN_HORIZON = 90;          // minutes simulées pour choisir la puissance
    static final int PLAN_STEP = 5;
    static final double COLD_WEIGHT = 1.5;       // être sous l'objectif gêne plus qu'être un peu au-dessus
    static final double POWER_COST = 0.04;       // « prix » d'un cran de puissance face à l'écart² (°C²)
    static final double RECENT_WINDOW = 2400;    // secondes de mesures pour corriger l'erreur du moment
    static final int PROBE_MIN_N = 30;           // mesures pour faire confiance à l'écart sonde / thermomètre
    // Régulation PI (douce) de la puissance
    static final double PI_KP = 1.2;             // crans de puissance par °C d'écart
    static final double PI_KI = 0.8;             // crans par °C·h d'écart qui dure
    static final double PI_I_MAX = 1.5;          // °C·h : mémoire de l'écart bornée
    static final double SMOOTH_THERMOMETER = 900; // 15 min suffisent avec le thermomètre, loin de l'air chaud du poêle
    static final double FORECAST_LEAD = 3600;     // la maison réagit en ≈ 1 h : on vise le temps qu'il fera alors
    static final double OFFSET_WINDOW = 3600;     // écart sonde du poêle − thermomètre, moyenné sur 1 h
    static final int OFFSET_MIN_N = 20;
    static final double SMOOTH_WINDOW = 2400;    // moyenne des 40 dernières minutes : un cycle complet du thermostat du poêle

    // ----------------------------------------------------------- calculs purs
    static double kgPerHour(Integer level, double pmin, double pmax, double kgMin, double kgMax) {
        if (level == null || level <= 0) return 0;
        if (pmax <= pmin) return kgMax;
        double f = (Math.min(Math.max(level, pmin), pmax) - pmin) / (pmax - pmin);
        return kgMin + f * (kgMax - kgMin);
    }

    static Double efficiencyEstimate(Double flue, Double room, Integer level, double pmin, double pmax) {
        if (flue == null || room == null || flue <= room) return null;
        double lv = level == null ? pmin : level;
        double f = pmax <= pmin ? 0.5 : (Math.min(Math.max(lv, pmin), pmax) - pmin) / (pmax - pmin);
        double o2 = 14 - 4 * f;
        double loss = (flue - room) * (0.65 / (21 - o2) + 0.008);
        return Math.round(Math.max(50, Math.min(99, 100 - loss)) * 10) / 10.0;
    }

    static int powerForGap(double gap, int pmin, int pmax) {
        int idx = 0;
        for (double t : GAP_STEPS) if (gap > t) idx++;
        return pmin + (int) (idx * (pmax - pmin) / (double) GAP_STEPS.length + 0.5);
    }

    /** Puissance la plus basse dont le gain (°C/h) couvre le besoin. */
    static int lowestPower(java.util.Map<Integer, Double> gains, double need, int pmin, int pmax) {
        for (int p = pmin; p <= pmax; p++) {
            Double g = gains.get(p);
            if (g != null && g >= need - 1e-9) return p;
        }
        return pmax;
    }

    private static double r2(double v) {
        return Math.round(v * 100) / 100.0;
    }

    private static Double ema(Double old, double v, double alpha) {
        return old == null ? v : old + alpha * (v - old);
    }

    static String fr(Double v, int digits) {
        if (v == null) return "--";
        double p = Math.pow(10, digits);
        double r = Math.round(v * p) / p;
        if (r == Math.rint(r)) return Long.toString((long) r);
        return String.format(Locale.FRANCE, "%." + digits + "f", r);
    }

    static LocalDate date(double epochSeconds) {
        return Instant.ofEpochMilli((long) (epochSeconds * 1000)).atZone(ZoneId.systemDefault()).toLocalDate();
    }

    // ------------------------------------------------------------------ état
    private final Store store;
    JSONObject days, learn, flue, outdoor;
    String cleaned, outdoorError;
    private String prevPhase;
    private Integer prevLevel;
    private double prevT;
    private boolean hasPrev;
    private double[] heatWin, coolWin, gainWin;
    // puissance mini/maxi, kg/h mini/maxi (mis à jour à chaque mesure)
    volatile double[] limits = {1, 5, 0.6, 2.0};
    Double heatingSince, offSince, levelSince;
    double piI;                                   // mémoire de la régulation PI
    Double piT, piTarget;
    final java.util.ArrayList<double[]> offsets = new java.util.ArrayList<>(); // {t, sonde − thermomètre} en chauffe
    final java.util.ArrayList<double[]> recent = new java.util.ArrayList<>();  // {t, pièce, puissance, en chauffe ? 1 : 0}
    private double savedAt;

    Efficiency(Store store) {
        this.store = store;
        JSONObject d = store.object("efficiency");
        days = d.optJSONObject("days") != null ? d.optJSONObject("days") : new JSONObject();
        learn = d.optJSONObject("learn") != null ? d.optJSONObject("learn") : new JSONObject();
        flue = d.optJSONObject("flue") != null ? d.optJSONObject("flue") : new JSONObject();
        outdoor = d.optJSONObject("outdoor");
        cleaned = d.isNull("cleaned") ? null : d.optString("cleaned", null);
    }

    synchronized void save(boolean force, double now) {
        if (!force && now - savedAt < SAVE_EVERY) return;
        savedAt = now;
        try {
            store.save("efficiency", new JSONObject().put("days", days).put("learn", learn).put("flue", flue)
                .put("cleaned", cleaned == null ? JSONObject.NULL : cleaned)
                .put("outdoor", outdoor == null ? JSONObject.NULL : outdoor));
        } catch (Exception ignored) {
        }
    }

    private JSONObject day(double now) throws Exception {
        String key = date(now).toString();
        JSONObject d = days.optJSONObject(key);
        if (d == null) {
            d = new JSONObject().put("kg", 0.0).put("on_s", 0.0).put("ign", 0).put("lvl", new JSONObject());
            days.put(key, d);
            TreeSet<String> keys = new TreeSet<>();
            for (Iterator<String> it = days.keys(); it.hasNext(); ) keys.add(it.next());
            while (keys.size() > KEEP_DAYS) days.remove(keys.pollFirst());
        }
        return d;
    }

    private double learnD(String k) {
        return learn.optDouble(k, Double.NaN);
    }

    private Double learnOpt(String k) {
        double v = learnD(k);
        return Double.isNaN(v) ? null : v;
    }

    // ---------------------------------------------------------------- mesure
    synchronized void sample(double now, String phase, Integer level, Double room, Double flueTemp, Double goalTemp,
                             JSONObject eco, int pmin, int pmax) throws Exception {
        limits = new double[]{pmin, pmax, eco.optDouble("kg_per_hour_min", 0.6), eco.optDouble("kg_per_hour_max", 2.0)};
        if ("heating".equals(phase)) {
            if (heatingSince == null) heatingSince = now;
        } else {
            heatingSince = null;
        }
        if ("off".equals(phase)) {
            if (offSince == null) offSince = now;
        } else {
            offSince = null;
        }
        boolean first = !hasPrev;
        if (first || !java.util.Objects.equals(level, prevLevel)) levelSince = now;
        String pPhase = prevPhase;
        Integer pLevel = prevLevel;
        double pT = prevT;
        prevPhase = phase;
        prevLevel = level;
        prevT = now;
        hasPrev = true;
        if (room != null) {
            recent.add(new double[]{now, room, level == null ? 0 : level, "heating".equals(phase) ? 1 : 0});
            recent.removeIf(x -> now - x[0] > RECENT_WINDOW);
        }
        if (first) return;
        double elapsed = now - pT;
        if (elapsed <= 0 || elapsed > 900) {
            heatWin = coolWin = gainWin = null;
            return;
        }
        JSONObject d = day(now);
        double kgMin = eco.optDouble("kg_per_hour_min", 0.6), kgMax = eco.optDouble("kg_per_hour_max", 2.0);
        double rate = 0;
        if ("heating".equals(pPhase) && pLevel != null && pLevel > 0) {
            rate = kgPerHour(pLevel, pmin, pmax, kgMin, kgMax);
            JSONObject lvl = d.getJSONObject("lvl");
            String k = Integer.toString(pLevel);
            lvl.put(k, lvl.optDouble(k, 0) + elapsed);
        } else if ("starting".equals(pPhase)) {
            rate = kgMin * 0.5;
        }
        if ("heating".equals(pPhase) || "starting".equals(pPhase)) d.put("on_s", d.optDouble("on_s", 0) + elapsed);
        d.put("kg", d.optDouble("kg", 0) + rate * elapsed / 3600);
        if ("starting".equals(phase) && !"starting".equals(pPhase)) d.put("ign", d.optInt("ign", 0) + 1);

        learnHeat(now, phase, room, goalTemp);
        learnCool(now, phase, room);
        learnGain(now, phase, level, room);
        learnFlue(now, phase, level, flueTemp);
        save(false, now);
    }

    private void learnHeat(double now, String phase, Double room, Double goal) throws Exception {
        boolean climbing = "heating".equals(phase) && room != null && goal != null && room < goal - 0.3
            && heatingSince != null && now - heatingSince >= 600;
        if (!climbing) {
            heatWin = null;
            return;
        }
        if (heatWin == null) {
            heatWin = new double[]{now, room};
            return;
        }
        if (now - heatWin[0] >= 1800) {
            double rate = (room - heatWin[1]) / ((now - heatWin[0]) / 3600);
            if (rate >= 0 && rate < 15) {
                learn.put("heat_rate", r2(ema(learnOpt("heat_rate"), rate, 0.3)));
                learn.put("heat_n", learn.optInt("heat_n", 0) + 1);
            }
            heatWin = new double[]{now, room};
        }
    }

    private void learnCool(double now, String phase, Double room) throws Exception {
        if (!"off".equals(phase) || room == null || offSince == null || now - offSince < 1800) {
            coolWin = null;
            return;
        }
        if (coolWin == null) {
            coolWin = new double[]{now, room};
            return;
        }
        if (now - coolWin[0] >= 3600) {
            double rate = (coolWin[1] - room) / ((now - coolWin[0]) / 3600);
            if (rate > -1 && rate < 10) {
                rate = Math.max(rate, 0);
                learn.put("cool_rate", r2(ema(learnOpt("cool_rate"), rate, 0.3)));
                learn.put("cool_n", learn.optInt("cool_n", 0) + 1);
                Double out = outdoorTemp(now);
                double diff = out != null ? (coolWin[1] + room) / 2 - out : 0;
                if (diff > 3) {
                    learn.put("loss_k", Math.round(ema(learnOpt("loss_k"), rate / diff, 0.3) * 10000) / 10000.0);
                    learn.put("loss_n", learn.optInt("loss_n", 0) + 1);
                }
            }
            coolWin = new double[]{now, room};
        }
    }

    /** Gain de chaque puissance : montée observée + pertes du moment (chauffe stable seulement). */
    private void learnGain(double now, String phase, Integer level, Double room) throws Exception {
        boolean stable = "heating".equals(phase) && level != null && level > 0 && room != null
            && now - (heatingSince == null ? now : heatingSince) >= 900 && now - (levelSince == null ? now : levelSince) >= 900;
        if (!stable || (gainWin != null && gainWin[2] != level)) {
            gainWin = null;
            if (!stable) return;
        }
        if (gainWin == null) {
            gainWin = new double[]{now, room, level};
            return;
        }
        if (now - gainWin[0] >= GAIN_WINDOW) {
            double rate = (room - gainWin[1]) / ((now - gainWin[0]) / 3600);
            double gain = rate + lossRate((gainWin[1] + room) / 2, now, null);
            if (rate > -3 && rate < 15 && gain > 0 && gain < 20) {
                JSONObject all = learn.optJSONObject("gain");
                if (all == null) {
                    all = new JSONObject();
                    learn.put("gain", all);
                }
                JSONObject e = all.optJSONObject(Integer.toString(level));
                if (e == null) {
                    e = new JSONObject().put("n", 0);
                    all.put(Integer.toString(level), e);
                }
                Double old = e.has("g") && !e.isNull("g") ? e.getDouble("g") : null;
                e.put("g", r2(ema(old, gain, GAIN_ALPHA))).put("n", e.optInt("n") + 1);
            }
            gainWin = new double[]{now, room, level};
        }
    }

    private void learnFlue(double now, String phase, Integer level, Double t) throws Exception {
        if (!"heating".equals(phase) || t == null || level == null || level <= 0 || heatingSince == null
            || now - heatingSince < 1800 || levelSince == null || now - levelSince < 900) return;
        String k = Integer.toString(level);
        JSONObject e = flue.optJSONObject(k);
        if (e == null) {
            e = new JSONObject().put("base", t).put("n", 0).put("recent", t);
            flue.put(k, e);
        }
        int n = e.getInt("n") + 1;
        e.put("n", n);
        if (n <= FLUE_BASE_SAMPLES) e.put("base", r2(e.getDouble("base") + (t - e.getDouble("base")) / n));
        e.put("recent", r2(e.getDouble("recent") + 0.02 * (t - e.getDouble("recent"))));
    }

    synchronized void markCleaned() {
        flue = new JSONObject();
        cleaned = LocalDate.now().toString();
        save(true, System.currentTimeMillis() / 1000.0);
    }

    // ---------------------------------------------------------------- modèle
    synchronized double heatRate() {
        Double r = learnOpt("heat_rate");
        return Math.max(0.3, r == null || r == 0 ? DEFAULT_HEAT_RATE : r);
    }

    synchronized double coolRate(Double room, double now) {
        return lossRate(room, now, null);
    }

    /** Pertes de la maison (°C/h) à cette température intérieure (extérieur : mesuré ou donné). */
    synchronized double lossRate(Double room, double now, Double outOverride) {
        Double out = outOverride != null ? outOverride : outdoorTemp(now);
        Double k = learnOpt("loss_k");
        if (k != null && k > 0 && room != null && out != null && room > out) return Math.max(0.1, k * (room - out));
        Double c = learnOpt("cool_rate");
        return Math.max(0.1, c == null || c == 0 ? DEFAULT_COOL_RATE : c);
    }

    double preheatMinutes(double delta, boolean stoveOn) {
        return Math.max(0, delta) / heatRate() * 60 * 1.1 + (stoveOn ? 0 : IGNITION_MINUTES);
    }

    /** Temps pour gagner delta °C à pleine puissance, avec la météo prévue à l'heure at (secondes). */
    double preheatMinutes(double delta, boolean stoveOn, double room, double at) {
        int pmax = (int) limits[1];
        double net = gains().get(pmax) - lossRate(room + Math.max(0, delta) / 2, at, outdoorAt(at));
        return Math.max(0, delta) / Math.max(0.3, net) * 60 * 1.1 * preheatFactor() + (stoveOn ? 0 : IGNITION_MINUTES);
    }

    synchronized double preheatFactor() {
        double f = learn.optDouble("preheat_factor", 1.0);
        return Double.isNaN(f) || f <= 0 ? 1.0 : f;
    }

    /** Bilan d'un préchauffage à l'heure du créneau : on corrige l'avance la prochaine fois.
     *  earlyMinutes : avance avec laquelle la température était atteinte (null si pas atteinte). */
    synchronized String recordPreheat(double target, Double room, Double earlyMinutes, double delta) throws Exception {
        double f = preheatFactor();
        String text;
        if (room != null && room < target - 0.3) {
            f = Math.min(2.5, f * (1 + Math.min(0.5, (target - room) / Math.max(1.0, delta))));
            text = "Préchauffage : " + fr(room, 1) + " °C au lieu de " + fr(target, 1) + " °C, l'appli allumera plus tôt la prochaine fois";
        } else if (earlyMinutes != null && earlyMinutes > 20) {
            f = Math.max(0.6, f * 0.92);
            text = "Préchauffage : " + fr(target, 1) + " °C atteints " + earlyMinutes.intValue() + " min en avance, l'appli allumera un peu plus tard";
        } else {
            text = "Préchauffage réussi : " + fr(target, 1) + " °C à l'heure";
        }
        learn.put("preheat_factor", Math.round(f * 1000) / 1000.0).put("preheat_n", learn.optInt("preheat_n") + 1);
        save(true, System.currentTimeMillis() / 1000.0);
        return text;
    }

    /** « Saint-Jean-d'Angély » → essais : tel quel, sans tirets ni apostrophes, puis le premier mot. */
    static List<String> cityVariants(String city) {
        String plain = city.replaceAll("[-'’]", " ").replaceAll("\\s+", " ").trim();
        List<String> out = new ArrayList<>();
        for (String c : new String[]{city, plain, plain.isEmpty() ? "" : plain.split(" ")[0]}) {
            if (!c.isEmpty() && !out.contains(c)) out.add(c);
        }
        return out;
    }

    /** Gain (°C/h) de chaque puissance : appris, sinon déduit des granulés brûlés à cette puissance. */
    synchronized java.util.TreeMap<Integer, Double> gains() {
        double[] l = limits;
        int pmin = (int) l[0], pmax = (int) l[1];
        java.util.TreeMap<Integer, Double> learned = new java.util.TreeMap<>();
        JSONObject all = learn.optJSONObject("gain");
        if (all != null) {
            for (String k : keys(all)) {
                JSONObject e = all.optJSONObject(k);
                int p = Integer.parseInt(k);
                if (e != null && e.optInt("n") >= 2 && e.optDouble("g", 0) > 0 && p >= pmin && p <= pmax) learned.put(p, e.optDouble("g"));
            }
        }
        java.util.TreeMap<Integer, Double> out = new java.util.TreeMap<>();
        double kgMax = kgPerHour(pmax, pmin, pmax, l[2], l[3]);
        if (learned.isEmpty()) {
            Double c = learnOpt("cool_rate");
            double top = heatRate() + Math.max(0.1, c == null || c == 0 ? DEFAULT_COOL_RATE : c);
            for (int p = pmin; p <= pmax; p++) out.put(p, r2(top * kgPerHour(p, pmin, pmax, l[2], l[3]) / kgMax));
            return out;
        }
        for (int p = pmin; p <= pmax; p++) {
            if (learned.containsKey(p)) {
                out.put(p, learned.get(p));
                continue;
            }
            int q = learned.firstKey();
            for (int k : learned.keySet()) if (Math.abs(k - p) < Math.abs(q - p)) q = k;
            out.put(p, r2(learned.get(q) * kgPerHour(p, pmin, pmax, l[2], l[3]) / kgPerHour(q, pmin, pmax, l[2], l[3])));
        }
        for (int p = pmin + 1; p <= pmax; p++) out.put(p, Math.max(out.get(p), out.get(p - 1)));
        return out;
    }

    /** {puissance, besoin °C/h} pour tenir target et rattraper l'écart en ≈ 1 h. */
    double[] powerNeeded(double target, double room, double now) {
        double need = Math.max(0, target - room) / CATCH_UP_HOURS + lossRate(Math.min(room, target), now, null);
        return new double[]{lowestPower(gains(), need, (int) limits[0], (int) limits[1]), r2(need)};
    }

    // ------------------------------------------------ régulation au plus près
    /** Erreur du modèle sur les 40 dernières minutes de chauffe (°C/h), à moitié corrigée. */
    /** Puissance (avec décimales) qui compense juste les pertes de la maison à `target`. */
    synchronized double holdLevel(double target, double now) {
        int pmin = (int) limits[0], pmax = (int) limits[1];
        java.util.TreeMap<Integer, Double> g = gains();
        double loss = lossRate(target, now, outdoorAt(now + FORECAST_LEAD)); // la maison met ≈ 1 h à réagir
        if (g.getOrDefault(pmin, 0.0) >= loss) return pmin;
        for (int p = pmin; p < pmax; p++) {
            double a = g.getOrDefault(p, 0.0), b = g.getOrDefault(p + 1, 0.0);
            if (a < loss && loss <= b) return p + (loss - a) / Math.max(1e-6, b - a);
        }
        return pmax;
    }

    /** Température moyenne des 10 dernières minutes (null si pas de mesure). */
    synchronized Double smoothed(double now) {
        return smoothed(now, SMOOTH_WINDOW);
    }

    synchronized Double smoothed(double now, double window) {
        double sum = 0;
        int n = 0;
        for (double[] p : recent) {
            if (now - p[0] <= window) {
                sum += p[1];
                n++;
            }
        }
        return n == 0 ? null : Math.round(sum / n * 100) / 100.0;
    }

    /** Vitesse à laquelle la pièce se réchauffe en ce moment (°C/h), sur les 15 dernières minutes. */
    synchronized double rise(double now) {
        double[] first = null, last = null;
        for (double[] p : recent) {
            if (now - p[0] > SMOOTH_THERMOMETER) continue;
            if (first == null) first = p;
            last = p;
        }
        if (first == null || last[0] - first[0] < SMOOTH_THERMOMETER / 2) return 0;
        return (last[1] - first[1]) / (last[0] - first[0]) * 3600;
    }

    synchronized void clearRecent() {
        recent.clear();
    }

    synchronized void piReset() {
        piI = 0;
        piT = null;
        piTarget = null;
    }

    /** Puissance = celle qui compense les pertes + correction proportionnelle à l'écart + correction de l'écart
     *  qui dure (intégrale) : {"power", "u", "hold", "i"}. Pas de « tout ou rien ». */
    synchronized JSONObject piPower(double target, double room, double now) throws Exception {
        int pmin = (int) limits[0], pmax = (int) limits[1];
        if (piTarget == null || Math.abs(target - piTarget) > 0.3) piI = 0;
        double dt = piT == null ? 0 : Math.min(Math.max(0, now - piT), 600);
        double e = target - room;
        double hold = holdLevel(target, now);
        double u = hold + PI_KP * e + PI_KI * piI;
        if (!((u >= pmax && e > 0) || (u <= pmin && e < 0))) {  // pas d'emballement en butée
            piI = Math.max(-PI_I_MAX, Math.min(PI_I_MAX, piI + e * dt / 3600));
        }
        u = hold + PI_KP * e + PI_KI * piI;
        piT = now;
        piTarget = target;
        int power = (int) Math.max(pmin, Math.min(pmax, Math.round(u)));
        return new JSONObject().put("power", power).put("u", Math.round(u * 100) / 100.0)
            .put("hold", Math.round(hold * 100) / 100.0).put("i", Math.round(piI * 100) / 100.0);
    }

    synchronized double shortBias() {
        int n = recent.size();
        if (n < 10 || recent.get(n - 1)[0] - recent.get(0)[0] < 1500) return 0;
        double mt = 0, mr = 0;
        for (double[] p : recent) {
            if (p[3] != 1) return 0;
            mt += p[0];
            mr += p[1];
        }
        mt /= n;
        mr /= n;
        double var = 0, cov = 0;
        for (double[] p : recent) {
            var += (p[0] - mt) * (p[0] - mt);
            cov += (p[0] - mt) * (p[1] - mr);
        }
        if (var <= 0) return 0;
        double observed = cov / var * 3600;
        java.util.TreeMap<Integer, Double> g = gains();
        double predicted = 0;
        for (double[] p : recent) predicted += g.getOrDefault((int) p[2], 0.0) - lossRate(p[1], p[0], outdoorAt(p[0]));
        predicted /= n;
        return Math.round(Math.max(-1.0, Math.min(1.0, 0.5 * (observed - predicted))) * 100) / 100.0;
    }

    /** Température de la pièce toutes les 5 min si le poêle reste à `level` ; comme un vrai poêle, il redescend
     *  au minimum une fois l'objectif atteint, et sa chaleur suit avec ≈ 12 min de retard. */
    synchronized double[] simulate(double room, Double target, int level, double now, int minutes, Double startGain, double bias) {
        java.util.TreeMap<Integer, Double> g = gains();
        int pmin = (int) limits[0];
        double gain = startGain != null ? startGain : g.getOrDefault(level, 0.0);
        double follow = 1 - Math.exp(-PLAN_STEP / LAG_MINUTES);
        int steps = minutes / PLAN_STEP;
        double[] out = new double[steps];
        double t = room;
        for (int i = 0; i < steps; i++) {
            double at = now + (i + 0.5) * PLAN_STEP * 60;
            double aim = g.getOrDefault(target != null && t >= target ? pmin : level, 0.0);
            gain += (aim - gain) * follow;
            t += (gain - lossRate(t, at, outdoorAt(at)) + bias) * PLAN_STEP / 60.0;
            out[i] = Math.round(t * 1000) / 1000.0;
        }
        return out;
    }

    /** Puissance qui tient la pièce au plus près de l'objectif sur 90 min, pour le moins de granulés :
     *  {"power", "costs" {puissance: coût}, "in1h", "bias"}. */
    synchronized JSONObject planPower(double target, double room, Integer current, double now, boolean heating) throws Exception {
        int pmin = (int) limits[0], pmax = (int) limits[1];
        java.util.TreeMap<Integer, Double> g = gains();
        double bias = heating ? shortBias() : 0;
        Double start = !heating ? Double.valueOf(0.0) : (current != null && current > 0 ? g.getOrDefault(current, 0.0) : null);
        JSONObject costs = new JSONObject();
        int best = pmin;
        double bestCost = Double.MAX_VALUE, in1h = room;
        for (int p = pmin; p <= pmax; p++) {
            double[] traj = simulate(room, target, p, now, PLAN_HORIZON, start, bias);
            double err = 0;
            for (double x : traj) err += (x - target) * (x - target) * (x < target ? COLD_WEIGHT : 1.0);
            double cost = Math.round((err / traj.length + POWER_COST * (p - pmin)) * 10000) / 10000.0;
            costs.put(Integer.toString(p), cost);
            if (cost < bestCost - 1e-12) {
                bestCost = cost;
                best = p;
                in1h = traj[Math.min(11, traj.length - 1)];
            }
        }
        return new JSONObject().put("power", best).put("costs", costs).put("in1h", in1h).put("bias", bias);
    }

    /** Écart sonde du poêle − thermomètre, poêle en chauffe et poêle éteint. */
    synchronized void learnProbe(double now, String phase, Double probe, Double ext) throws Exception {
        if (probe == null || ext == null || Math.abs(probe - ext) > 8) return;
        if ("heating".equals(phase)) {
            offsets.removeIf(o -> now - o[0] > OFFSET_WINDOW);
            offsets.add(new double[]{now, probe - ext});
        }
        String key;
        if ("heating".equals(phase) && heatingSince != null && now - heatingSince >= 1800) key = "heating";
        else if ("off".equals(phase) && offSince != null && now - offSince >= 3600) key = "off";
        else return;
        JSONObject all = learn.optJSONObject("probe");
        if (all == null) {
            all = new JSONObject();
            learn.put("probe", all);
        }
        JSONObject e = all.optJSONObject(key);
        if (e == null) {
            e = new JSONObject().put("n", 0);
            all.put(key, e);
        }
        Double b = e.has("b") && !e.isNull("b") ? e.getDouble("b") : null;
        e.put("b", r2(ema(b, probe - ext, 0.05)));
        e.put("n", Math.min(e.optInt("n") + 1, 100000));
    }

    /** Écart sonde − thermomètre en chauffe, sans les à-coups de la sonde : moyenne de la dernière heure, sinon
     *  l'écart appris, sinon ce que l'on a. */
    synchronized Double heatingOffset(double now) {
        double sum = 0;
        int n = 0;
        for (double[] o : offsets) {
            if (now - o[0] <= OFFSET_WINDOW) {
                sum += o[1];
                n++;
            }
        }
        if (n < OFFSET_MIN_N) {
            Double learned = probeBias("heating");
            if (learned != null) return learned;
        }
        return n == 0 ? null : Math.round(sum / n * 100) / 100.0;
    }

    synchronized Double probeBias(String phase) {
        String key = "heating".equals(phase) ? "heating" : "off".equals(phase) ? "off" : null;
        JSONObject all = learn.optJSONObject("probe");
        JSONObject e = key == null || all == null ? null : all.optJSONObject(key);
        if (e == null || e.optInt("n") < PROBE_MIN_N || !e.has("b") || e.isNull("b")) return null;
        return e.optDouble("b");
    }

    /** Minutes avant d'atteindre target à cette puissance (null si jamais). */
    Double etaMinutes(double target, double room, int level, double now) {
        if (room >= target) return 0.0;
        Double g = gains().get(level);
        double net = (g == null ? 0 : g) - lossRate(room, now, null);
        return net <= 0.05 ? null : (target - room) / net * 60;
    }

    double coastMinutes(Double room) {
        return COAST_DROP / coolRate(room, System.currentTimeMillis() / 1000.0) * 60 + SHUTDOWN_HEAT_MINUTES;
    }

    // ------------------------------------------------------------- extérieur
    /** Température extérieure prévue à l'instant ts (prévisions horaires, sinon la mesure actuelle). */
    synchronized Double outdoorAt(double ts) {
        JSONArray h = outdoor == null ? null : outdoor.optJSONArray("hourly");
        if (h != null && h.length() > 0) {
            double first = h.optJSONArray(0).optDouble(0), last = h.optJSONArray(h.length() - 1).optDouble(0);
            if (ts >= first - 3600 && ts <= last + 3600) {
                if (ts <= first) return h.optJSONArray(0).optDouble(1);
                if (ts >= last) return h.optJSONArray(h.length() - 1).optDouble(1);
                for (int i = 0; i + 1 < h.length(); i++) {
                    JSONArray a = h.optJSONArray(i), b = h.optJSONArray(i + 1);
                    double t0 = a.optDouble(0), t1 = b.optDouble(0);
                    if (ts >= t0 && ts <= t1) {
                        return t1 > t0 ? a.optDouble(1) + (b.optDouble(1) - a.optDouble(1)) * (ts - t0) / (t1 - t0) : a.optDouble(1);
                    }
                }
            }
        }
        return outdoorTemp(System.currentTimeMillis() / 1000.0);
    }

    /** Lit la réponse Open-Meteo (mesure actuelle + prévisions horaires). */
    static void parseForecast(JSONObject o, JSONObject m) throws Exception {
        o.put("temp", m.getJSONObject("current").getDouble("temperature_2m")).put("t", System.currentTimeMillis() / 1000.0);
        JSONArray hourly = new JSONArray();
        JSONObject h = m.optJSONObject("hourly");
        if (h != null && h.optJSONArray("time") != null && h.optJSONArray("temperature_2m") != null) {
            JSONArray t = h.getJSONArray("time"), v = h.getJSONArray("temperature_2m");
            for (int i = 0; i < Math.min(t.length(), v.length()); i++) {
                if (!v.isNull(i)) hourly.put(new JSONArray().put(t.getLong(i)).put(v.getDouble(i)));
            }
        }
        o.put("hourly", hourly);
    }
    synchronized Double outdoorTemp(double now) {
        if (outdoor == null || outdoor.isNull("temp") || !outdoor.has("temp")) return null;
        if (now - outdoor.optDouble("t", 0) > OUTDOOR_MAX_AGE) return null;
        return outdoor.optDouble("temp");
    }

    private static JSONObject getJson(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(15000);
            if (c.getResponseCode() != 200) throw new java.io.IOException("HTTP " + c.getResponseCode());
            try (InputStream in = c.getInputStream()) {
                java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                return new JSONObject(new String(b.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally {
            c.disconnect();
        }
    }

    /** Température extérieure via Open-Meteo (gratuit, sans compte). Appelé hors du fil principal. */
    void updateOutdoor(String city) {
        city = city == null ? "" : city.trim();
        if (city.isEmpty()) {
            synchronized (this) {
                outdoor = null;
                outdoorError = null;
            }
            return;
        }
        try {
            JSONObject o;
            synchronized (this) {
                o = outdoor == null ? new JSONObject() : new JSONObject(outdoor.toString());
            }
            if (!city.equals(o.optString("city")) || !o.has("lat")) {
                JSONObject g = null;
                for (String name : cityVariants(city)) {
                    JSONObject geo = getJson("https://geocoding-api.open-meteo.com/v1/search?count=10&language=fr&name="
                        + URLEncoder.encode(name, "UTF-8"));
                    JSONArray res = geo.optJSONArray("results");
                    if (res == null || res.length() == 0) continue;
                    g = res.getJSONObject(0);
                    for (int i = 0; i < res.length(); i++) { // de préférence en France
                        if ("FR".equals(res.getJSONObject(i).optString("country_code"))) {
                            g = res.getJSONObject(i);
                            break;
                        }
                    }
                    break;
                }
                if (g == null) throw new IllegalArgumentException("Ville introuvable : « " + city + " »");
                String label = g.optString("name", city) + (g.has("admin1") ? " (" + g.optString("admin1") + ")" : "");
                o = new JSONObject().put("city", city).put("label", label)
                    .put("lat", g.getDouble("latitude")).put("lon", g.getDouble("longitude"));
            }
            JSONObject m = getJson(String.format(Locale.ROOT,
                "https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m"
                    + "&hourly=temperature_2m&forecast_days=2&timeformat=unixtime",
                o.getDouble("lat"), o.getDouble("lon")));
            parseForecast(o, m);
            synchronized (this) {
                outdoor = o;
                outdoorError = null;
            }
            save(true, System.currentTimeMillis() / 1000.0);
        } catch (IllegalArgumentException e) {
            outdoorError = e.getMessage();
        } catch (Exception e) {
            outdoorError = "Météo indisponible pour l'instant";
        }
    }

    // ------------------------------------------------------------------ bilan
    /** {kg, hours, ignitions, days} */
    synchronized double[] totals(int ndays, double now, boolean skipToday) {
        LocalDate today = date(now);
        double kg = 0, hours = 0, ign = 0, n = 0;
        int start = skipToday ? 1 : 0;
        for (int i = start; i < ndays + start; i++) {
            JSONObject d = days.optJSONObject(today.minusDays(i).toString());
            if (d != null) {
                kg += d.optDouble("kg", 0);
                hours += d.optDouble("on_s", 0) / 3600;
                ign += d.optInt("ign", 0);
                n++;
            }
        }
        return new double[]{kg, hours, ign, n};
    }

    private static JSONObject money(double[] t, double priceKg) throws Exception {
        return new JSONObject().put("kg", r2(t[0])).put("eur", r2(t[0] * priceKg))
            .put("hours", Math.round(t[1] * 10) / 10.0).put("ignitions", (int) t[2]);
    }

    /** ctx : program, therm_used, probe, ext, room, phase, level, pmin, pmax, flue. */
    synchronized JSONObject report(JSONObject eco, JSONObject ctx, double now) throws Exception {
        double priceKg = eco.optDouble("bag_price", 7) / Math.max(1, eco.optDouble("bag_kg", 15));
        JSONObject today = money(totals(1, now, false), priceKg);
        double[] past = totals(7, now, true);
        Double avgKg = past[3] > 0 ? past[0] / past[3] : null;
        JSONArray bars = new JSONArray();
        LocalDate base = date(now);
        for (int i = 6; i >= 0; i--) {
            LocalDate d = base.minusDays(i);
            JSONObject v = days.optJSONObject(d.toString());
            bars.put(new JSONObject().put("date", d.toString()).put("kg", v == null ? 0 : r2(v.optDouble("kg", 0)))
                .put("ign", v == null ? 0 : v.optInt("ign", 0)));
        }
        Integer level = ctx.has("level") && !ctx.isNull("level") ? ctx.getInt("level") : null;
        int pmin = ctx.optInt("pmin", 1), pmax = ctx.optInt("pmax", 5);
        Double flueT = Num.opt(ctx, "flue"), room = Num.opt(ctx, "room");
        boolean heating = "heating".equals(ctx.optString("phase"));
        Object flueInfo = JSONObject.NULL;
        if (flueT != null) {
            JSONObject ref = level != null && level > 0 ? flue.optJSONObject(Integer.toString(level)) : null;
            int n = ref == null ? 0 : ref.optInt("n");
            flueInfo = new JSONObject().put("temp", Num.json(flueT))
                .put("delta", room == null ? JSONObject.NULL : Num.json(Math.round((flueT - room) * 10) / 10.0))
                .put("efficiency", heating ? Num.json(efficiencyEstimate(flueT, room, level, pmin, pmax)) : JSONObject.NULL)
                .put("baseline", ref != null && n >= FLUE_BASE_SAMPLES ? Num.json(ref.optDouble("base")) : JSONObject.NULL)
                .put("drift", ref != null && n >= FLUE_ALERT_SAMPLES
                    ? Num.json(Math.round((ref.optDouble("recent") - ref.optDouble("base")) * 10) / 10.0) : JSONObject.NULL)
                .put("learning", ref == null || n < FLUE_BASE_SAMPLES);
        }
        String alert = null;
        double limit = eco.optDouble("flue_alert", 15);
        for (String k : new TreeSet<>(keys(flue))) {
            JSONObject ref = flue.getJSONObject(k);
            double drift = ref.optDouble("recent") - ref.optDouble("base");
            if (ref.optInt("n") >= FLUE_ALERT_SAMPLES && drift >= limit) {
                alert = "Fumées " + Math.round(drift) + " °C plus chaudes qu'au début, à puissance " + k
                    + " : nettoyez le brasier, l'échangeur et le conduit, puis appuyez sur « J'ai nettoyé le poêle ».";
                break;
            }
        }
        Double out = outdoorTemp(now);
        JSONObject learned = new JSONObject().put("heat_rate", heatRate()).put("heat_known", learn.optInt("heat_n") >= 2)
            .put("cool_rate", r2(coolRate(room, now))).put("cool_known", learn.optInt("cool_n") >= 2)
            .put("loss_known", learn.optInt("loss_n") >= 2)
            .put("model", modelReport(ctx, out, now));
        Object outdoorInfo = JSONObject.NULL;
        if (!eco.optString("city", "").isEmpty()) {
            outdoorInfo = new JSONObject().put("temp", Num.json(out))
                .put("label", outdoor == null ? JSONObject.NULL : outdoor.optString("label"))
                .put("error", outdoorError == null ? JSONObject.NULL : outdoorError);
        }
        return new JSONObject()
            .put("today", today)
            .put("yesterday", money(totals(1, now, true), priceKg))
            .put("week", money(totals(7, now, false), priceKg))
            .put("month", money(totals(30, now, false), priceKg))
            .put("avg_day_kg", avgKg == null ? JSONObject.NULL : r2(avgKg))
            .put("bag_days", avgKg == null || avgKg == 0 ? JSONObject.NULL : Math.round(eco.optDouble("bag_kg", 15) / avgKg * 10) / 10.0)
            .put("price_kg", Math.round(priceKg * 1000) / 1000.0)
            .put("bars", bars)
            .put("flue", flueInfo)
            .put("cleaning_alert", alert == null ? JSONObject.NULL : alert)
            .put("cleaned", cleaned == null ? JSONObject.NULL : cleaned)
            .put("learned", learned)
            .put("outdoor", outdoorInfo)
            .put("tips", new JSONArray(tips(eco, ctx, today.getInt("ignitions"), avgKg, priceKg, alert, out)));
    }

    private static List<String> keys(JSONObject o) {
        List<String> out = new ArrayList<>();
        for (Iterator<String> it = o.keys(); it.hasNext(); ) out.add(it.next());
        return out;
    }

    private static List<String> tips(JSONObject eco, JSONObject ctx, int ignitions, Double avgKg, double priceKg,
                                     String alert, Double out) {
        List<String> tips = new ArrayList<>();
        if (alert != null) tips.add("🧹 " + alert);
        JSONObject program = ctx.optJSONObject("program");
        if (program == null || !program.optBoolean("enabled")) {
            tips.add("📅 Activez la programmation : chauffer seulement quand vous êtes là est la plus grosse économie.");
        } else {
            Double hottest = null;
            JSONArray slots = program.optJSONArray("slots");
            for (int i = 0; slots != null && i < slots.length(); i++) {
                JSONObject s = slots.optJSONObject(i);
                if (s != null && s.optBoolean("enabled", true) && (hottest == null || s.optDouble("temp") > hottest)) {
                    hottest = s.optDouble("temp");
                }
            }
            if (hottest != null && hottest > 21) {
                String gain = avgKg != null ? " (≈ " + fr(avgKg * 30 * 0.07 * priceKg, 0) + " € par mois)" : "";
                tips.add("🌡️ Vos créneaux montent à " + fr(hottest, 1) + " °C. Chaque degré en moins économise "
                    + "environ 7 % de granulés" + gain + ".");
            }
            JSONObject outside = program.optJSONObject("outside");
            if (outside != null && "temp".equals(outside.optString("mode")) && outside.optDouble("temp", 0) > 17) {
                tips.add("🌙 Hors créneaux vous gardez " + fr(outside.optDouble("temp"), 1) + " °C : 16 à 17 °C suffisent "
                    + "la nuit ou en votre absence.");
            }
        }
        if (ignitions >= 4) {
            tips.add("🔥 " + ignitions + " allumages aujourd'hui. Chaque allumage consomme (résistance "
                + "≈ 300 W pendant 5 à 10 min, granulés brûlés à faible rendement) et use la bougie : "
                + "regroupez les créneaux proches.");
        }
        Double probe = Num.opt(ctx, "probe"), ext = Num.opt(ctx, "ext");
        if (!ctx.optBoolean("therm_used")) {
            tips.add("📶 Un thermomètre dans la pièce de vie évite de chauffer pour rien : la sonde du poêle, "
                + "proche de la flamme, se trompe souvent de 1 à 3 °C.");
        } else if (probe != null && ext != null && Math.abs(probe - ext) >= 2) {
            tips.add("🔎 La sonde du poêle lit " + fr(Math.abs(probe - ext), 1) + " °C de " + (probe > ext ? "plus" : "moins")
                + " que votre thermomètre : l'appli corrige, mais vérifiez qu'elle n'est pas au soleil ou contre le poêle.");
        }
        if (!eco.optBoolean("auto_power", true)) {
            tips.add("⚡ Activez la puissance automatique : à petite puissance les fumées sortent moins chaudes, "
                + "donc moins de chaleur part dans le conduit.");
        }
        if (out != null && out >= 15) tips.add("☀️ Il fait " + fr(out, 1) + " °C dehors : le poêle peut sans doute rester éteint.");
        return tips.size() > 5 ? tips.subList(0, 5) : tips;
    }

    /** Ce que le modèle sait de la maison, pour l'afficher. */
    synchronized JSONObject modelReport(JSONObject ctx, Double out, double now) throws Exception {
        java.util.TreeMap<Integer, Double> g = gains();
        JSONObject all = learn.optJSONObject("gain");
        JSONArray list = new JSONArray();
        int known = 0;
        for (java.util.Map.Entry<Integer, Double> e : g.entrySet()) {
            JSONObject l = all == null ? null : all.optJSONObject(Integer.toString(e.getKey()));
            boolean k = l != null && l.optInt("n") >= 2;
            if (k) known++;
            list.put(new JSONObject().put("level", e.getKey()).put("g", e.getValue()).put("known", k));
        }
        Object hold = JSONObject.NULL;
        if (ctx.has("target") && !ctx.isNull("target")) {
            double target = ctx.getDouble("target");
            double need = lossRate(target, now, null);
            int p = lowestPower(g, need, (int) limits[0], (int) limits[1]);
            hold = new JSONObject().put("target", target).put("power", p).put("need", r2(need)).put("out", Num.json(out))
                .put("too_strong", g.get(p) > need + 0.7 && p == (int) limits[0]);
        }
        Double k = learn.optInt("loss_n") >= 2 ? learnOpt("loss_k") : null;
        int confidence = Math.min(100, 20 * known + 10 * Math.min(learn.optInt("cool_n"), 3) + 10 * Math.min(learn.optInt("loss_n"), 3));
        JSONArray hourly = outdoor == null ? null : outdoor.optJSONArray("hourly");
        JSONObject probe = new JSONObject();
        for (String key : new String[]{"heating", "off"}) {
            Double b = probeBias(key);
            if (b != null) probe.put(key, b);
        }
        return new JSONObject().put("loss_per_10", k == null || k == 0 ? JSONObject.NULL : r2(k * 10)).put("gains", list)
            .put("hold", hold).put("confidence", confidence).put("forecast", hourly != null && hourly.length() > 0)
            .put("probe", probe).put("bias", shortBias());
    }
}
