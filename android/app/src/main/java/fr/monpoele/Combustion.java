package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;

/**
 * Combustion : décrassage périodique, air (extracteur) et granulés réglés selon la situation
 * (même logique que poele/combustion.py).
 * <p>
 * Verrous : rien ici ne prend le verrou de l'automatisme ; le petit verrou {@link #lock} ne protège que
 * les valeurs en mémoire (jamais pendant un ordre envoyé au poêle ni un rappel).
 */
final class Combustion {
    static final double TICK_GAP = 10 * 60;            // au plus 10 min comptées entre deux lectures
    static final double COMBUSTION_INTERVAL = 20 * 60;  // entre deux changements automatiques d'air / granulés
    static final int COMBUSTION_RESERVE = 10;           // modifications du jour gardées pour le reste
    static final double CONTEXT_STABLE = 30 * 60;       // la situation doit durer 30 min avant de changer l'air
    static final int AUTO_WRITES_PER_DAY = 8;
    static final int PURGES_PER_DAY = 2;
    static final int PURGE_RESERVE = 12;
    static final double PELLET_LOCK = 7 * 86400;        // plus de baisse des granulés pendant 7 jours…
    static final double PELLET_WATCH = 3 * 3600;        // …si le feu s'éteint dans les 3 h qui suivent une baisse

    private final Automation auto;
    private final Object lock = new Object();
    private JSONObject base, written, day;
    volatile Double pelletLockUntil, pelletCutAt, lastPurge;
    volatile JSONObject feedbackInfo;
    volatile double lowTime, highTime;
    volatile double lowSaved;
    static final double LOW_KEEP = 20 * 60;  // compteur gardé après un redémarrage de l'appli de moins de 20 min
    private Double lastTick;
    volatile JSONObject purge;          // {"until", "power", "prev", "prev_target", "ctx"}
    volatile double lastWrite;
    volatile String context = "normal";
    volatile Object[] pendingCtx;       // {situation, depuis}
    volatile String note;
    volatile boolean alarmHandled;

    Combustion(Automation auto) {
        this.auto = auto;
        JSONObject s = auto.store.object("combustion");
        base = s.optJSONObject("base") != null ? s.optJSONObject("base") : new JSONObject();
        written = s.optJSONObject("written") != null ? s.optJSONObject("written") : new JSONObject();
        day = s.optJSONObject("day") != null ? s.optJSONObject("day") : new JSONObject();
        pelletLockUntil = Num.opt(s, "pellet_lock_until");
        pelletCutAt = Num.opt(s, "pellet_cut_at");
        lastPurge = Num.opt(s, "last_purge");
        feedbackInfo = s.optJSONObject("feedback");
        // temps à puissance mini : gardé si l'appli redémarre (mise à jour, téléphone) pendant que le poêle chauffe
        JSONObject low = s.optJSONObject("low");
        if (low != null && now() - low.optDouble("t", 0) < LOW_KEEP) lowTime = low.optDouble("time", 0);
        lowSaved = now();
    }

    static double now() {
        return System.currentTimeMillis() / 1000.0;
    }

    private Stove stove() {
        return auto.stove;
    }

    private JSONObject eco() {
        return auto.eco();
    }

    void save() {
        synchronized (lock) {
            try {
                auto.store.save("combustion", new JSONObject().put("base", base).put("written", written)
                    .put("pellet_lock_until", Num.json(pelletLockUntil)).put("pellet_cut_at", Num.json(pelletCutAt))
                    .put("last_purge", Num.json(lastPurge))
                    .put("feedback", feedbackInfo == null ? JSONObject.NULL : feedbackInfo).put("day", day)
                    .put("low", new JSONObject().put("time", lowTime).put("t", now())));
                lowSaved = now();
            } catch (Exception ignored) {
            }
        }
    }

    private JSONObject today() throws Exception {
        synchronized (lock) {
            String d = LocalDate.now().toString();
            if (!d.equals(day.optString("date"))) day = new JSONObject().put("date", d).put("writes", 0).put("purges", 0);
            return day;
        }
    }

    private void bump(String what) throws Exception {
        synchronized (lock) {
            JSONObject d = today();
            d.put(what, d.optInt(what) + 1);
        }
    }

    Double base(String key) {
        synchronized (lock) {
            return Num.opt(base, key);
        }
    }

    boolean hasBase(String key) {
        synchronized (lock) {
            return base.has(key) && !base.isNull(key);
        }
    }

    private void setBase(String key, double v, boolean alsoWritten) throws Exception {
        synchronized (lock) {
            base.put(key, v);
            if (alsoWritten) written.put(key, v);
        }
    }

    private void setWritten(String key, double v) throws Exception {
        synchronized (lock) {
            written.put(key, v);
        }
    }

    private Double writtenValue(String key) {
        synchronized (lock) {
            return Num.opt(written, key);
        }
    }

    int purgesToday() throws Exception {
        return today().optInt("purges");
    }

    void setPurgesToday(int n) throws Exception {
        synchronized (lock) {
            today().put("purges", n);
        }
    }

    private JSONObject[] regs() throws Exception {
        JSONArray a = stove().airRegisters(), p = stove().dosageRegisters();
        return new JSONObject[]{a.length() > 0 ? a.getJSONObject(0) : null, p.length() > 0 ? p.getJSONObject(0) : null};
    }

    int purgePower() {
        int[] pl = stove().powerLimits();
        return pl[1] > pl[0] ? Math.max(pl[0] + 1, pl[1] - 1) : pl[1];
    }

    private boolean stopped() {
        Double st = stove().values.get("status_get");
        return "off".equals(stove().phase()) || (st != null && st == 6);
    }

    private boolean budgetOk(String key, int reserve) throws Exception {
        JSONObject reg = stove().register(key);
        if (reg == null || !Registers.isEeprom(reg)) return true;
        JSONObject b = stove().writeBudget();
        return b.getInt("used") < b.getInt("limit") - reserve;
    }

    private static String fmt(Double v) {
        if (v == null) return "?";
        double r = Math.round(v * 10) / 10.0;
        return Num.fr(r);
    }

    private static String hhmm(double epoch) {
        LocalDateTime t = LocalDateTime.ofInstant(Instant.ofEpochMilli((long) (epoch * 1000)), ZoneId.systemDefault());
        return String.format(Locale.FRANCE, "%02d:%02d", t.getHour(), t.getMinute());
    }

    // ---------------------------------------------------------------- boucle
    void run(JSONObject goal) throws Exception {
        double now = now();
        note = null;
        track(now);
        purgeStep(goal, now);
        regulate(goal, now);
    }

    /** Compte le temps passé à puissance mini (la flamme faible encrasse). */
    private void track(double now) {
        double gap = lastTick == null ? 0 : Math.max(0, Math.min(now - lastTick, TICK_GAP));
        lastTick = now;
        if (stopped()) {
            lowTime = highTime = 0;  // arrêt complet : le nettoyage final du poêle a vidé le brasier
            alarmHandled = false;
            return;
        }
        if (!"heating".equals(stove().phase())) return;
        alarmHandled = false;
        Integer level = stove().powerLevel();
        int pmin = stove().powerLimits()[0];
        if (level == null) return;
        if (level <= pmin) {
            lowTime += gap;
            highTime = 0;
            if (now - lowSaved >= 300) save();
        } else if (level >= purgePower() && purge == null) {
            highTime += gap;
            if (highTime >= eco().optDouble("purge_minutes", 15) * 60) lowTime = 0;  // déjà assez chauffé fort
        }
    }

    Integer minutesToPurge() {
        if (!eco().optBoolean("purge", true) || purge != null) return null;
        double left = eco().optDouble("purge_hours", 3) * 3600 - lowTime;
        return Math.max(0, (int) (left / 60));
    }

    void startPurge(boolean manual) throws Exception {
        Stove stove = stove();
        double now = now();
        if (stove.register("power_set") == null) throw new IllegalArgumentException("Ce poêle ne permet pas de changer la puissance à distance");
        if (!"heating".equals(stove.phase())) throw new IllegalArgumentException("Le décrassage se fait pendant que le poêle chauffe");
        if (purge != null) throw new IllegalArgumentException("Décrassage déjà en cours");
        if (!budgetOk("power_set", PURGE_RESERVE)) throw new IllegalArgumentException("Limite de modifications du jour atteinte");
        int minutes = (int) eco().optDouble("purge_minutes", 15);
        int power = purgePower();
        Double prev = stove.values.get("power_set");
        // Un poêle qui a atteint sa consigne redescend tout seul au minimum : on la monte le temps du décrassage.
        Double prevTarget = stove.targetTemp();
        Double room = stove.roomTemp();
        Double raised = null;
        if (prevTarget != null && room != null && room + 1 >= prevTarget) {
            double r = stove.roundTarget(Math.max(prevTarget, room + 2));
            if (r != prevTarget) {
                stove.setTarget(r);
                raised = r;
            }
        }
        stove.setPower(power);
        purge = new JSONObject().put("until", now + minutes * 60).put("power", power).put("prev", Num.json(prev))
            .put("prev_target", raised != null ? Num.json(prevTarget) : JSONObject.NULL)
            .put("ctx", "purge".equals(context) ? "normal" : context);
        bump("purges");
        save();
        lastWrite = 0;  // l'air suit tout de suite
        String who = manual ? "demandé" : "après " + (int) (lowTime / 3600) + " h à puissance mini";
        auto.action("Décrassage (" + who + ") : " + minutes + " min à puissance " + power + " avec plus d'air");
    }

    private void purgeStep(JSONObject goal, double now) throws Exception {
        Stove stove = stove();
        JSONObject p = purge;
        Boolean on = Automation.goalOn(goal);
        if (p != null) {
            if (!"heating".equals(stove.phase()) || Boolean.FALSE.equals(on) || auto.burnoutUntil != null) {
                purge = null;  // le poêle s'arrête : son nettoyage final prend le relais
                return;
            }
            Double hold = auto.powerHoldUntil;
            if (hold != null && now < hold) {
                purge = null;  // vous avez choisi une puissance : elle passe avant
                return;
            }
            if (now >= p.getDouble("until")) {
                Double prev = Num.opt(p, "prev"), prevTarget = Num.opt(p, "prev_target");
                context = p.optString("ctx", "normal");  // on reprend la situation d'avant
                purge = null;
                if (prevTarget != null) {
                    stove.setTarget(prevTarget);
                    auto.resetCorrection();  // la correction par thermomètre se refait tout de suite
                }
                lowTime = highTime = 0;
                lastPurge = now;
                save();
                auto.lastPowerChange = 0;  // la puissance automatique reprend la main tout de suite
                if (!eco().optBoolean("auto_power", true) && prev != null) stove.setPower(prev.intValue());
                lastWrite = 0;
                auto.action("Décrassage terminé : retour au réglage économique");
            }
            return;
        }
        if (!eco().optBoolean("purge", true) || stove.register("power_set") == null) return;
        if (purgesToday() >= PURGES_PER_DAY) return;
        if (lowTime < eco().optDouble("purge_hours", 3) * 3600) return;
        Double temp = Num.opt(goal, "temp");
        if (!"heating".equals(stove.phase()) || Boolean.FALSE.equals(on) || temp == null
            || auto.burnoutUntil != null || auto.mildPause != null) return;
        Double hold = auto.powerHoldUntil;
        if (hold != null && now < hold) return;  // puissance choisie à la main : on la respecte
        Double room = auto.controlTemp();
        if (room != null && room >= temp + 1.5) {
            note = "Décrassage reporté : la pièce est déjà bien chaude";
            return;
        }
        if (!budgetOk("power_set", PURGE_RESERVE)) {
            note = "Décrassage reporté : limite de modifications du jour";
            return;
        }
        startPurge(false);
    }

    // ---------------------------------------------------------- air / granulés
    private String rawContext(JSONObject goal) {
        if (purge != null) return "purge";
        Stove stove = stove();
        if (!"heating".equals(stove.phase())) return "normal";
        int pmin = stove.powerLimits()[0];
        Integer level = stove.powerLevel();
        if (level == null || level > pmin) return "normal";
        Double target = Num.opt(goal, "temp"), room = auto.controlTemp();
        if (target != null && room != null && room >= target + 0.3) return "mild";  // trop chaud même au minimum
        return "low";
    }

    /** La situation ne change qu'après 30 min stables (le poêle module souvent tout seul). */
    private String stableContext(JSONObject goal, double now) {
        String raw = rawContext(goal);
        if (raw.equals("purge") || raw.equals(context) || "purge".equals(context)) {
            pendingCtx = null;
            return raw;
        }
        Object[] p = pendingCtx;
        if (p == null || !raw.equals(p[0])) {
            p = new Object[]{raw, now};
            pendingCtx = p;
        }
        if (now - (Double) p[1] >= CONTEXT_STABLE) {
            pendingCtx = null;
            return raw;
        }
        return context;
    }

    int extra(String kind, String ctx, double now) {
        if (!eco().optBoolean("combustion_auto", true)) return 0;
        if (kind.equals("air")) {
            switch (ctx) {
                case "purge": return 2;
                case "low":
                case "mild": return 1;
                default: return 0;
            }
        }
        Double lockUntil = pelletLockUntil;
        if (ctx.equals("mild") && !(lockUntil != null && now < lockUntil)) return -1;
        return 0;
    }

    private double want(JSONObject reg, int extra) throws Exception {
        double step = reg.optDouble("step", 1);
        if (Double.isNaN(step) || step <= 0) step = 1;
        Double b = base(reg.getString("key"));
        double w = (b == null ? 0 : b) + extra * step;
        if (!reg.isNull("min")) w = Math.max(reg.getDouble("min"), w);
        if (!reg.isNull("max")) w = Math.min(reg.getDouble("max"), w);
        return Math.round(w * 100) / 100.0;
    }

    /** Première lecture, ou réglage changé à la main sur le poêle : il devient la référence. */
    private void adopt(JSONObject reg, double now) throws Exception {
        String key = reg.getString("key");
        double value = reg.getDouble("value");
        if (!hasBase(key)) {
            setBase(key, value, true);
            save();
            return;
        }
        Double last = writtenValue(key);
        if (last != null && value != last && now - lastWrite > 600) {
            setBase(key, value, true);
            save();
            auto.action(reg.optString("label") + " réglé sur le poêle (" + fmt(value) + ") : nouvelle référence");
        }
    }

    private void regulate(JSONObject goal, double now) throws Exception {
        context = stableContext(goal, now);
        String phase = stove().phase();
        if (auto.burnoutUntil != null || auto.airRestore != null || !(phase.equals("heating") || phase.equals("starting"))) return;
        JSONObject[] r = regs();
        boolean due = "purge".equals(context) || lastWrite == 0 || now - lastWrite >= COMBUSTION_INTERVAL;
        String[] kinds = {"air", "pellet"};
        for (int i = 0; i < 2; i++) {
            JSONObject reg = r[i];
            if (reg == null || reg.isNull("value")) continue;
            String key = reg.getString("key");
            adopt(reg, now);
            double w = want(reg, extra(kinds[i], context, now));
            double value = reg.getDouble("value");
            if (w == value || !due) continue;
            Double b = base(key);
            if (today().optInt("writes") >= AUTO_WRITES_PER_DAY && (b == null || w != b)) {
                note = "Réglage air / granulés : assez de changements pour aujourd'hui";
                continue;
            }
            if (!budgetOk(key, COMBUSTION_RESERVE)) {
                note = "Réglage air / granulés en pause (limite de modifications du jour)";
                continue;
            }
            LinkedHashMap<String, Double> m = new LinkedHashMap<>();
            m.put(key, w);
            stove().write(m);
            setWritten(key, w);
            lastWrite = now;
            bump("writes");
            if (kinds[i].equals("pellet") && b != null && w < b) pelletCutAt = now;
            save();
            String why;
            switch (context) {
                case "purge": why = "décrassage"; break;
                case "low": why = "puissance mini"; break;
                case "mild": why = "intersaison"; break;
                default: why = "retour à la référence";
            }
            auto.action(reg.optString("label") + " " + fmt(value) + " → " + fmt(w) + " (" + why + ")");
        }
    }

    // ---------------------------------------------------------------- sécurité
    /** Le feu s'est éteint peu après une baisse des granulés : on remonte et on n'y touche plus 7 jours. */
    void onAlarm() throws Exception {
        double now = now();
        if (alarmHandled) return;
        JSONObject info = stove().alarmInfo();
        String kind = info == null ? "" : info.optString("kind");
        if (!kind.equals("flame") && !kind.equals("ignition")) return;
        alarmHandled = true;
        purge = null;
        JSONObject pellet = regs()[1];
        Double cut = pelletCutAt;
        if (pellet == null || cut == null || now - cut > PELLET_WATCH) return;
        pelletLockUntil = now + PELLET_LOCK;
        String key = pellet.getString("key");
        JSONObject f = feedbackInfo;
        if (hasBase(key) && f != null && "dirty".equals(f.optString("kind")) && now - f.optDouble("t", 0) < 2 * 86400) {
            setBase(key, want(pellet, 1), false);  // la baisse venait de votre retour « vitre noire » : on la reprend
        }
        pelletCutAt = null;
        save();
        auto.action("Feu éteint après une baisse des granulés : granulés remis, plus de baisse pendant 7 jours");
    }

    /** Réglage choisi dans l'appli : il devient la référence. */
    void userSet(String key, double value) throws Exception {
        setBase(key, value, true);
        lastWrite = now();
        save();
    }

    // -------------------------------------------------------------- votre avis
    String feedback(String kind) throws Exception {
        if (!kind.equals("dirty") && !kind.equals("good") && !kind.equals("weak")) throw new IllegalArgumentException("Avis inconnu");
        double now = now();
        JSONObject[] r = regs();
        JSONObject air = r[0], pellet = r[1];
        for (JSONObject reg : r) {
            if (reg != null && !reg.isNull("value") && !hasBase(reg.getString("key"))) {
                setBase(reg.getString("key"), reg.getDouble("value"), true);
            }
        }
        List<String> done = new ArrayList<>(), todo = new ArrayList<>();
        String tail = "";
        if (kind.equals("dirty")) {
            move(air, 1, "air", "sur l'écran du poêle, montez l'air / l'extracteur d'un cran (environ +10 %)", done, todo);
            if (pellet != null && hasBase(pellet.getString("key"))) move(pellet, -1, "granulés", "", done, todo);
            else if (air == null) todo.add("si la vitre noircit encore demain, baissez aussi les granulés d'un cran");
            tail = "Nettoyez aussi le brasier (petits trous bien débouchés) et la vitre, poêle froid.";
        } else if (kind.equals("weak")) {
            move(pellet, 1, "granulés", "sur l'écran du poêle, montez les granulés d'un cran", done, todo);
            if (air != null && hasBase(air.getString("key"))) move(air, -1, "air", "", done, todo);
            tail = "Vérifiez aussi que les granulés sont bien secs.";
        }
        todo.removeIf(String::isEmpty);
        String text;
        if (kind.equals("good")) {
            text = "Parfait : l'appli garde ces réglages.";
        } else {
            List<String> parts = new ArrayList<>();
            if (!done.isEmpty()) parts.add("L'appli a réglé : " + String.join(", ", done) + ".");
            if (!todo.isEmpty()) parts.add("À faire : " + String.join(" ; ", todo) + ".");
            if (!tail.isEmpty()) parts.add(tail);
            text = String.join(" ", parts);
        }
        feedbackInfo = new JSONObject().put("t", now).put("kind", kind).put("text", text);
        lastWrite = 0;  // appliquer au prochain passage
        save();
        auto.action(kind.equals("dirty") ? "Avis : vitre noire / imbrûlés" : kind.equals("good") ? "Avis : belle flamme" : "Avis : flamme faible");
        return text;
    }

    private void move(JSONObject reg, int steps, String name, String panel, List<String> done, List<String> todo) throws Exception {
        if (reg != null && hasBase(reg.getString("key"))) {
            String key = reg.getString("key");
            Double before = base(key);
            double after = want(reg, steps);
            if (before == null || after != before) {
                setBase(key, after, false);
                done.add(name + " " + fmt(before) + " → " + fmt(after));
                return;
            }
            todo.add(name + " : déjà à la limite du fabricant");
            return;
        }
        todo.add(panel);
    }

    // ------------------------------------------------------------------- état
    JSONObject state() throws Exception {
        double now = now();
        JSONObject[] r = regs();
        String ctx = context;
        JSONObject p = purge;
        Object last = JSONObject.NULL;
        Double lp = lastPurge;
        if (lp != null) {
            LocalDateTime at = LocalDateTime.ofInstant(Instant.ofEpochMilli((long) (lp * 1000)), ZoneId.systemDefault());
            last = at.toLocalDate().equals(LocalDate.now()) ? hhmm(lp)
                : String.format(Locale.FRANCE, "%02d/%02d %s", at.getDayOfMonth(), at.getMonthValue(), hhmm(lp));
        }
        Integer in = minutesToPurge();
        Double lock = pelletLockUntil;
        return new JSONObject()
            .put("purge", new JSONObject()
                .put("enabled", eco().optBoolean("purge", true))
                .put("possible", stove().register("power_set") != null)
                .put("running", p == null ? JSONObject.NULL : hhmm(p.getDouble("until")))
                .put("power", purgePower())
                .put("last", last)
                .put("low_minutes", (int) (lowTime / 60))
                .put("in_minutes", in == null ? JSONObject.NULL : in))
            .put("context", ctx)
            .put("air", regState(r[0], "air", ctx, now))
            .put("pellet", regState(r[1], "pellet", ctx, now))
            .put("extractor", Num.json(stove().extractorSpeed()))
            .put("pellet_locked", lock != null && now < lock)
            .put("auto", eco().optBoolean("combustion_auto", true))
            .put("note", note == null ? JSONObject.NULL : note)
            .put("feedback", feedbackInfo == null ? JSONObject.NULL : feedbackInfo);
    }

    private Object regState(JSONObject reg, String kind, String ctx, double now) throws Exception {
        if (reg == null) return JSONObject.NULL;
        String key = reg.getString("key");
        Double b = base(key);
        int e = extra(kind, ctx, now);
        return new JSONObject().put("key", key).put("label", reg.optString("label")).put("value", reg.opt("value"))
            .put("base", b != null ? Num.json(b) : reg.opt("value")).put("min", reg.opt("min")).put("max", reg.opt("max"))
            .put("extra", e == 0 ? JSONObject.NULL : (e > 0 ? "+" + e : Integer.toString(e)));
    }
}
