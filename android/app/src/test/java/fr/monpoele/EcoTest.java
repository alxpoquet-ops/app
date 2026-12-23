package fr.monpoele;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.time.LocalDateTime;
import java.time.ZoneId;

/** Économies : mêmes scénarios que tests/test_app.py. */
public class EcoTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();
    private Store store;
    private static final LocalDateTime MONDAY = LocalDateTime.of(2026, 12, 14, 0, 0);

    @Before
    public void setUp() throws Exception {
        store = new Store(tmp.newFolder());
    }

    @Test
    public void formulas() {
        double[] gaps = {-1, 0.2, 0.8, 1.5, 2.5, 4};
        int[] want = {1, 1, 2, 3, 4, 5};
        for (int i = 0; i < gaps.length; i++) assertEquals(want[i], Efficiency.powerForGap(gaps[i], 1, 5));
        assertEquals(3, Efficiency.powerForGap(4, 1, 3));
        assertEquals(2, Efficiency.powerForGap(0.5, 1, 3));
        assertEquals(1.3, Efficiency.kgPerHour(3, 1, 5, 0.6, 2.0), 1e-9);
        assertEquals(0, Efficiency.kgPerHour(0, 1, 5, 0.6, 2.0), 1e-9);
        double e = Efficiency.efficiencyEstimate(170.0, 20.0, 5, 1, 5);
        assertTrue(e > 87 && e < 91);
        assertTrue(Efficiency.efficiencyEstimate(220.0, 20.0, 5, 1, 5) < Efficiency.efficiencyEstimate(150.0, 20.0, 5, 1, 5));
        assertNull(Efficiency.efficiencyEstimate(null, 20.0, 3, 1, 5));
    }

    @Test
    public void consumptionAndLearning() throws Exception {
        Efficiency eff = new Efficiency(store);
        JSONObject eco = Store.defaultSettings().getJSONObject("economy");
        double t = MONDAY.withHour(6).atZone(ZoneId.systemDefault()).toEpochSecond();
        double room = 17.0;
        eff.sample(t, "off", 0, room, 20.0, 21.0, eco, 1, 5);
        for (int i = 0; i < 15; i++) {
            t += 60;
            eff.sample(t, "starting", 0, room, 40.0, 21.0, eco, 1, 5);
        }
        for (int i = 0; i < 120; i++) {
            t += 60;
            room += 2.0 / 60;
            eff.sample(t, "heating", 3, Math.round(room * 2) / 2.0, 150.0, 21.0, eco, 1, 5);
        }
        JSONObject day = eff.days.getJSONObject("2026-12-14");
        assertEquals(1, day.getInt("ign"));
        assertEquals(2 * 1.3 + 0.25 * 0.3, day.getDouble("kg"), 0.06);
        assertTrue(eff.learn.getInt("heat_n") >= 2);
        assertTrue(eff.heatRate() > 1.5 && eff.heatRate() < 2.5);
        assertEquals(150, eff.flue.getJSONObject("3").getDouble("base"), 1e-9);
        assertTrue(eff.preheatMinutes(3, false) > 100 && eff.preheatMinutes(3, false) < 125);
        JSONObject r = eff.report(eco, new JSONObject().put("phase", "heating").put("level", 3).put("flue", 150).put("room", 20),
            t);
        assertEquals(1, r.getJSONObject("today").getInt("ignitions"));
        assertTrue(r.getJSONArray("tips").length() > 0);
    }

    private Object[] service(String slots, int status, double room) throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(status, room);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        JSONObject settings = store.settings();
        settings.put("program", new JSONObject("{\"enabled\":true,\"outside\":{\"mode\":\"off\",\"temp\":17},\"slots\":" + slots + "}"));
        a.updateSettings(settings);
        s.refresh();
        return new Object[]{s, a, demo};
    }

    private static String slot(String start, String end, double temp) {
        return "{\"enabled\":true,\"days\":[0,1,2,3,4,5,6],\"start\":\"" + start + "\",\"end\":\"" + end + "\",\"temp\":" + temp + "}";
    }

    @Test
    public void preheat() throws Exception {
        Object[] x = service("[" + slot("07:00", "09:00", 21) + "]", 0, 17.5);
        Stove s = (Stove) x[0];
        Automation a = (Automation) x[1];
        assertFalse(a.goal(MONDAY.withHour(4).withMinute(30)).getBoolean("on"));
        JSONObject g = a.goal(MONDAY.withHour(6), true);
        assertTrue(g.getBoolean("on"));
        assertEquals(21, g.getDouble("temp"), 1e-9);
        assertEquals("preheat", g.getString("eco"));
        s.values.put("temp_air_get", 20.9);
        assertTrue(a.goal(MONDAY.withHour(6).withMinute(50)).getBoolean("on")); // verrou : on ne s'arrête pas
    }

    @Test
    public void noEarlyStopAndShortPause() throws Exception {
        Object[] x = service("[" + slot("18:00", "22:00", 20) + "," + slot("06:00", "08:30", 20) + "," + slot("09:00", "12:00", 21) + "]", 4, 20.5);
        Automation a = (Automation) x[1];
        // jamais d'arrêt avant l'heure de fin : la pièce doit être à température jusqu'au bout
        JSONObject late = a.goal(MONDAY.withHour(21).withMinute(55), true);
        assertTrue(late.getBoolean("on"));
        assertEquals(20, late.getDouble("temp"), 1e-9);
        assertFalse(a.goal(MONDAY.withHour(22).withMinute(1)).getBoolean("on"));
        assertTrue(a.goal(MONDAY.withHour(8).withMinute(20)).getBoolean("on"));
        JSONObject pause = a.goal(MONDAY.withHour(8).withMinute(35));
        assertTrue(pause.getBoolean("on"));
        assertEquals("preheat", pause.getString("eco"));          // créneau suivant plus chaud
        assertEquals(21, pause.getDouble("temp"), 1e-9);
        ((Stove) x[0]).values.put("temp_air_get", 21.0);           // déjà chaud : simple pause
        pause = a.goal(MONDAY.withHour(8).withMinute(35));
        assertTrue(pause.getBoolean("on"));
        assertEquals("pause", pause.getString("eco"));
        assertEquals(19, pause.getDouble("temp"), 1e-9);
    }

    @Test
    public void autoPower() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(4, 17.5);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        a.manualTarget = 21.0;
        s.refresh();
        assertEquals(5, demo.power());
        demo.set(4, 21);
        s.refresh();
        assertEquals(5, demo.power());          // au plus un changement toutes les 20 min
        a.lastPowerChange -= 3_600_000;
        a.efficiency.recent.clear();            // (moyenne 10 min : mesures du test)
        s.refresh();
        int hold = (int) Math.max(1, Math.round(a.efficiency.holdLevel(21, System.currentTimeMillis() / 1000.0)));
        assertEquals(hold, demo.power());
        assertTrue(demo.power() < 5);
        assertTrue(a.state().getString("power_note").startsWith("Puissance auto"));
        a.userPowerLevel(4);
        a.lastPowerChange -= 3_600_000;
        s.refresh();
        assertEquals(4, demo.power());          // choix manuel respecté
        assertTrue(a.efficiencyState().getJSONArray("temperatures").length() >= 2);
    }

    @Test
    public void economySettingsValidation() throws Exception {
        JSONObject e = Api.validateEconomy(new JSONObject().put("kg_per_hour_min", 9).put("bag_price", 8).put("auto_power", false));
        assertEquals(3, e.getDouble("kg_per_hour_min"), 1e-9);
        assertEquals(8, e.getDouble("bag_price"), 1e-9);
        assertFalse(e.getBoolean("auto_power"));
    }

    @Test
    public void wifiOffline() throws Exception {
        DemoStove demo = new DemoStove();
        Stove s = new Stove(demo, store, 50, "");
        s.refresh();
        assertTrue(s.state().getJSONObject("wifi").getBoolean("online"));
        demo.setOnline(false);
        try {
            s.refresh();
            org.junit.Assert.fail("le poêle hors ligne aurait dû être signalé");
        } catch (Backend.StoveException e) {
            assertTrue(e.getMessage().contains("déconnecté du Wi-Fi"));
        }
        assertFalse(s.state().getJSONObject("wifi").getBoolean("online"));
        demo.setOnline(true);
        s.checkOnline(true);
        s.refresh();
        assertTrue(s.state().getJSONObject("wifi").getBoolean("online"));
    }

    // ------------------------------------------------- allumage, fin de chauffe
    @Test
    public void turnOnWaitsForShutdown() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(6, 17.5);                      // extinction (nettoyage final) en cours
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        assertFalse(s.canTurnOn());
        a.userPower(true);
        assertEquals(6, demo.status());
        assertTrue(a.pendingOn != null && a.notice.contains("extinction"));
        demo.set(0, 17.5);                      // le poêle a fini : l'appli l'allume
        s.refresh();
        assertEquals(1, demo.status());
        assertNull(a.pendingOn);
    }

    @Test
    public void alarmBlocksTurnOn() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(8, 17.5);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        a.userPower(true);
        assertEquals(8, demo.status());
        assertNull(a.pendingOn);
        assertTrue(a.notice.contains("alarme"));
        assertTrue(s.state().getJSONObject("alarm").getBoolean("resettable"));
    }

    @Test
    public void cleanShutdownAndAsh() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(4, 20);
        demo.setPower(4);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        a.userPower(false);
        assertEquals(4, demo.status());
        assertEquals(1, demo.power());          // fin de chauffe : puissance mini
        assertFalse(a.state().isNull("burnout"));
        a.burnoutUntil = 0L;
        s.refresh();
        assertEquals(6, demo.status());
        assertFalse(a.state().getJSONObject("ash").getBoolean("cold"));
        demo.set(0, 20);
        demo.setFlue(30);
        s.refresh();
        assertFalse(a.state().getJSONObject("ash").getBoolean("cold"));   // trop tôt, par prudence
        a.ashWatch -= 50 * 60_000L;
        assertTrue(a.state().getJSONObject("ash").getBoolean("cold"));
        demo.set(4, 20);                        // « Éteindre tout de suite »
        s.refresh();
        a.userPower(false, true);
        assertEquals(6, demo.status());
    }

    @Test
    public void mildWeatherCycle() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(4, 22.5);                      // déjà 1,5 °C de trop, le poêle module au minimum
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        a.manualTarget = 21.0;
        s.refresh();
        assertEquals(Integer.valueOf(1), s.powerLevel());
        assertTrue(a.mildSince != null);
        a.mildSince -= 3_600_000L;
        s.age(3 * 3_600_000L);
        s.refresh();
        assertTrue(a.burnoutUntil != null && a.mildPause == 21.0);   // arrêt propre lancé
        a.burnoutUntil = 0L;
        s.refresh();
        assertEquals(6, demo.status());
        demo.set(0, 20.4);
        s.refresh();
        s.age(3_600_000L);
        s.refresh();
        assertEquals(1, demo.status());         // relancé quand la pièce refroidit
        assertNull(a.mildPause);
    }

    @Test
    public void dosageAndNewSettings() throws Exception {
        DemoStove demo = new DemoStove();
        Stove s = new Stove(demo, store, 50, "");
        s.refresh();
        assertEquals(0, s.dosageRegisters().length());     // la plupart des poêles ne l'exposent pas
        demo.addRegister("ricetta_pellet_set", new JSONObject().put("reg_key", "ricetta_pellet_set").put("reg_type", "SET")
            .put("reg_name_app", "Ricetta pellet").put("offset", 32900).put("mask", 255).put("formula", "#")
            .put("formula_inverse", "#").put("set_min", 0).put("set_max", 6));
        assertEquals(6, s.dosageRegisters().getJSONObject(0).getInt("max"));
        JSONObject e = Api.validateEconomy(new JSONObject().put("burnout_minutes", 500).put("clean_shutdown", false).put("mild_overshoot", 0));
        assertEquals(45, e.getInt("burnout_minutes"));
        assertFalse(e.getBoolean("clean_shutdown"));
        assertEquals(0.3, e.getDouble("mild_overshoot"), 1e-9);
        assertTrue(Api.validateEconomy(new JSONObject()).getBoolean("mild_cycle"));
    }

    // ------------------------------------------------- modèle thermique appris
    @Test
    public void thermalModel() throws Exception {
        Efficiency eff = new Efficiency(store);
        JSONObject eco = Store.defaultSettings().getJSONObject("economy");
        double t = MONDAY.withHour(6).atZone(ZoneId.systemDefault()).toEpochSecond();
        eff.sample(t, "off", 0, 18.0, 20.0, 21.0, eco, 1, 5);
        java.util.Map<Integer, Double> g0 = eff.gains();
        assertTrue(g0.get(1) < g0.get(3) && g0.get(3) < g0.get(5));
        double room = 18.0;
        for (int i = 0; i < 180; i++) {          // 3 h à puissance 2 : +0,5 °C/h, pertes 1 °C/h → gain 1,5
            t += 60;
            room += 0.5 / 60;
            eff.sample(t, "heating", 2, room, 120.0, 22.0, eco, 1, 5);
        }
        java.util.Map<Integer, Double> g = eff.gains();
        assertTrue(eff.learn.getJSONObject("gain").getJSONObject("2").getInt("n") >= 2);
        assertEquals(1.5, g.get(2), 0.15);
        assertTrue(g.get(1) < g.get(2) && g.get(2) <= g.get(3) && g.get(3) <= g.get(5));
        double now = System.currentTimeMillis() / 1000.0;
        double[] hold = eff.powerNeeded(21, 21, now);
        assertEquals(1.0, hold[1], 1e-9);
        int p = (int) hold[0];
        assertTrue(g.get(p) >= 1.0 && (p == 1 || g.get(p - 1) < 1.0));
        assertEquals(5, (int) eff.powerNeeded(21, 17, now)[0]);
        assertEquals(120, eff.etaMinutes(21, 20, 2, now), 12);
        // météo prévue : plus froid dehors → préchauffage plus long
        eff.learn.put("loss_k", 0.08).put("loss_n", 3);
        long n = (long) now;
        JSONObject o = new JSONObject();
        Efficiency.parseForecast(o, new JSONObject().put("current", new JSONObject().put("temperature_2m", 5.0))
            .put("hourly", new JSONObject().put("time", new org.json.JSONArray().put(n).put(n + 3600).put(n + 7200))
                .put("temperature_2m", new org.json.JSONArray().put(5.0).put(10.0).put(-5.0))));
        eff.outdoor = o;
        assertEquals(7.5, eff.outdoorAt(n + 1800), 1e-9);
        assertTrue(eff.preheatMinutes(3, false, 17, n + 7200) > eff.preheatMinutes(3, false, 17, n + 3600));
        JSONObject ctx = new JSONObject().put("room", 20).put("target", 21).put("pmin", 1).put("pmax", 5).put("level", 2)
            .put("phase", "heating").put("program", new JSONObject()).put("therm_used", false);
        JSONObject model = eff.report(eco, ctx, now).getJSONObject("learned").getJSONObject("model");
        assertTrue(model.getJSONObject("hold").getInt("power") >= 1 && model.getBoolean("forecast"));
    }

    // ------------------------------------------------- alarmes à distance
    @Test
    public void remoteAlarmResetAndRelight() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(8, 17.5);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        JSONObject info = s.alarmInfo();
        assertEquals("ignition", info.getString("kind"));
        assertTrue(info.getBoolean("resettable"));
        assertEquals("register", info.getString("method"));
        assertEquals(1, a.alarmEpisode);
        a.userResetAlarm(true);
        assertEquals(0, demo.status());
        assertTrue(a.pendingOn != null);
        s.refresh();                            // plus d'alarme : l'appli rallume
        assertEquals(1, demo.status());
        assertNull(a.pendingOn);
        demo.set(8, 17.5);
        s.refresh();
        a.userResetAlarm(false);
        demo.set(8, 17.5);
        s.refresh();
        assertEquals(3, a.alarmEpisode);
        assertEquals(0, a.alarmsState().getInt("resets_left"));
        try {
            a.userResetAlarm(false);
            org.junit.Assert.fail("troisième réarmement refusé");
        } catch (IllegalArgumentException e) {
            assertTrue(e.getMessage().contains("sur place"));
        }
        assertEquals(8, demo.status());
    }

    @Test
    public void safetyAlarmNotResetRemotely() throws Exception {
        DemoStove demo = new DemoStove();
        demo.setAlarm(2);
        demo.set(8, 17.5);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        JSONObject info = s.alarmInfo();
        assertEquals("overheat", info.getString("kind"));
        assertFalse(info.getBoolean("resettable"));
        try {
            a.userResetAlarm(true);
            org.junit.Assert.fail("alarme de sécurité");
        } catch (IllegalArgumentException e) {
            assertTrue(e.getMessage().contains("sécurité"));
        }
        assertEquals(8, demo.status());
        String[][] cases = {{"a01 no ignition", "ignition"}, {"fumes probe failure", "device"}, {"black out", "power"},
            {"pressure switch", "draught"}, {"fumes overtemperature", "overheat"}, {"pellet finished", "flame"},
            {"door open", "door"}, {"e??", "other"}};
        for (String[] c : cases) assertEquals(c[1], Stove.alarmKind(c[0])[0]);
    }

    // ------------------------------------------- ordres vérifiés, préchauffage qui se corrige
    @Test
    public void writeRetries() throws Exception {
        DemoStove demo = new DemoStove();
        Stove s = new Stove(demo, store, 50, "");
        s.writeRetryDelayMs = 0;
        s.refresh();
        demo.failWrites = 2;                    // deux échecs réseau, le 3e essai passe
        s.setPower(2);
        assertEquals(2, demo.power());
        demo.failWrites = 3;
        try {
            s.setPower(4);
            org.junit.Assert.fail("3 échecs");
        } catch (Backend.StoveException e) {
            assertTrue(e.getMessage().contains("3 essais"));
        }
    }

    @Test
    public void lostCommandsAreResent() throws Exception {
        DemoStove demo = new DemoStove();
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        demo.ignoreWrites = 1;                  // l'ordre d'allumage se perd en route
        a.userPower(true);
        assertEquals(0, demo.status());
        a.ignitionCheck -= 300_000;
        s.refresh();
        assertEquals(1, demo.status());
        assertEquals(2, a.ignAttempts);
        // extinction perdue → renvoyée ; puis nettoyage final vérifié
        demo.set(4, 20);
        s.refresh();
        demo.ignoreWrites = 1;
        a.userPower(false, true);
        assertEquals(4, demo.status());
        a.offCheck[0] -= 300_000;
        s.refresh();
        assertEquals(6, demo.status());
        s.refresh();
        assertTrue(a.state().getJSONObject("ash").getBoolean("cleaning"));
        demo.set(0, 20);
        s.refresh();
        assertTrue(a.state().getJSONObject("ash").getBoolean("final"));
    }

    @Test
    public void failedIgnitionNotRetried() throws Exception {
        DemoStove demo = new DemoStove();
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        a.userPower(true);
        demo.set(2, 17.5);                      // l'allumage a commencé…
        s.refresh();
        demo.set(0, 17.5);                      // …puis le feu n'a pas pris
        s.refresh();
        a.ignitionCheck -= 300_000;
        s.refresh();
        assertEquals(0, demo.status());         // pas de 2e essai sur un brasier chargé
        assertTrue(a.notice.contains("feu n'a pas pris"));
    }

    @Test
    public void airBoostDuringBurnout() throws Exception {
        DemoStove demo = new DemoStove();
        demo.addRegister("aria_combustione_set", new JSONObject().put("reg_key", "aria_combustione_set").put("reg_type", "SET")
            .put("reg_name_app", "Correction air").put("offset", 32950).put("mask", 255).put("formula", "#")
            .put("formula_inverse", "#").put("set_min", 0).put("set_max", 5));
        demo.setExtra(32950, 2);
        demo.set(4, 20);
        demo.setPower(3);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        assertEquals(1, s.airRegisters().length());
        assertEquals(0, s.dosageRegisters().length());
        a.userPower(false);
        assertEquals(3.0, s.values.get("aria_combustione_set"), 1e-9);
        assertTrue(a.airRestore != null);
        a.burnoutUntil = 0L;
        s.refresh();
        assertEquals(6, demo.status());
        s.refresh();
        assertEquals(2.0, s.values.get("aria_combustione_set"), 1e-9);
        assertNull(a.airRestore);
    }

    @Test
    public void preheatCorrectsItself() throws Exception {
        Efficiency eff = new Efficiency(store);
        double base = eff.preheatMinutes(3, true, 17, System.currentTimeMillis() / 1000.0);
        assertTrue(eff.recordPreheat(20, 19.0, null, 3).contains("plus tôt"));
        assertTrue(eff.preheatMinutes(3, true, 17, System.currentTimeMillis() / 1000.0) > base * 1.2);
        double f = eff.preheatFactor();
        assertTrue(eff.recordPreheat(20, 20.1, 45.0, 3).contains("en avance"));
        assertTrue(eff.preheatFactor() < f);
        assertEquals(java.util.Arrays.asList("Saint-Jean-d'Angély", "Saint Jean d Angély", "Saint"), Efficiency.cityVariants("Saint-Jean-d'Angély"));
        assertEquals(java.util.Collections.singletonList("Lyon"), Efficiency.cityVariants("Lyon"));
    }

    // ------------------------------------------- combustion : décrassage, air, granulés
    private Object[] combustion(boolean pellet, int status, double room, int power) throws Exception {
        DemoStove demo = new DemoStove();
        demo.addRegister("aria_combustione_set", new JSONObject().put("reg_key", "aria_combustione_set").put("reg_type", "SET")
            .put("reg_name_app", "Correction air").put("offset", 32950).put("mask", 255).put("formula", "#")
            .put("formula_inverse", "#").put("set_min", 0).put("set_max", 5));
        demo.setExtra(32950, 2);
        if (pellet) {
            demo.addRegister("ricetta_pellet_set", new JSONObject().put("reg_key", "ricetta_pellet_set").put("reg_type", "SET")
                .put("reg_name_app", "Recette pellet").put("offset", 32900).put("mask", 255).put("formula", "#")
                .put("formula_inverse", "#").put("set_min", 1).put("set_max", 6));
            demo.setExtra(32900, 3);
        }
        demo.set(status, room);
        demo.setPower(power);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        a.manualTarget = 21.0;
        s.refresh();
        return new Object[]{s, a, demo};
    }

    private static double now() {
        return System.currentTimeMillis() / 1000.0;
    }

    @Test
    public void purgeEvery2hMigration() throws Exception {
        Store fresh = new Store(tmp.newFolder());
        JSONObject old = new JSONObject("{\"economy\":{\"purge_hours\":3}}");
        fresh.save("settings", old);                         // réglages enregistrés par une ancienne version
        assertEquals(2, fresh.settings().getJSONObject("economy").getDouble("purge_hours"), 1e-9);
        JSONObject s = fresh.settings();
        s.getJSONObject("economy").put("purge_hours", 3);
        fresh.saveSettings(s);                                // choisi ensuite : respecté
        assertEquals(3, fresh.settings().getJSONObject("economy").getDouble("purge_hours"), 1e-9);
    }

    @Test
    public void purgeCounterSurvivesAppRestart() throws Exception {
        Object[] o = combustion(false, 4, 21.2, 1);
        Automation a = (Automation) o[1];
        a.combustion.lowTime = 7200;
        a.combustion.save();
        assertEquals(7200, new Combustion(a).lowTime, 1e-9);
        JSONObject data = store.object("combustion");
        data.getJSONObject("low").put("t", now() - 3600);   // appli arrêtée depuis 1 h
        store.save("combustion", data);
        assertEquals(0, new Combustion(a).lowTime, 1e-9);
    }

    @Test
    public void purgeAfterHoursAtMinPower() throws Exception {
        Object[] o = combustion(false, 4, 21.2, 1);
        Stove s = (Stove) o[0];
        Automation a = (Automation) o[1];
        DemoStove demo = (DemoStove) o[2];
        Combustion comb = a.combustion;
        assertEquals(1, (int) s.powerLevel());
        assertEquals(21, demo.target(), 1e-9);
        // à puissance mini depuis 30 min : un cran d'air en plus
        comb.pendingCtx = new Object[]{"low", now() - 3600};
        s.refresh();
        assertEquals("low", comb.context);
        assertEquals(3, (int) demo.extra(32950));
        // 3 h à puissance mini : décrassage (puissance 4, consigne montée pour qu'il ne module pas, air +2)
        comb.lowTime = 3 * 3600 + 60;
        s.refresh();
        assertTrue(comb.purge != null);
        assertEquals(4, demo.power());
        assertTrue(demo.target() >= 23);
        assertEquals(4, (int) demo.extra(32950));
        assertTrue(a.powerNote, a.powerNote.contains("Décrassage"));
        s.refresh();
        assertEquals(4, (int) s.powerLevel());
        assertFalse(comb.state().getJSONObject("purge").isNull("running"));
        // fin : consigne et puissance économiques reviennent, air à +1 (toujours au minimum)
        comb.purge.put("until", 0);
        a.efficiency.recent.clear();            // (moyenne 10 min : mesures du test)
        s.refresh();
        s.refresh();
        assertNull(comb.purge);
        assertTrue(comb.lastPurge != null);
        assertEquals(21, demo.target(), 1e-9);
        assertEquals((int) Math.max(1, Math.round(a.efficiency.holdLevel(21, now()))), demo.power());
        assertEquals(3, (int) demo.extra(32950));
        // au plus deux décrassages automatiques par jour
        comb.setPurgesToday(2);
        comb.lowTime = 10 * 3600;
        s.refresh();
        assertNull(comb.purge);
    }

    @Test
    public void feedbackMovesAirAndPellet() throws Exception {
        Object[] o = combustion(true, 4, 18, 3);              // chauffe normale (pas au minimum)
        Stove s = (Stove) o[0];
        Automation a = (Automation) o[1];
        DemoStove demo = (DemoStove) o[2];
        assertEquals(2, (int) demo.extra(32950));
        assertEquals(3, (int) demo.extra(32900));
        String text = a.combustion.feedback("dirty");
        assertTrue(text, text.contains("air 2 → 3") && text.contains("granulés 3 → 2") && text.contains("brasier"));
        s.refresh();
        assertEquals(3, (int) demo.extra(32950));
        assertEquals(2, (int) demo.extra(32900));
        // réglage changé à la main sur le poêle : il devient la référence
        demo.setExtra(32950, 5);
        a.combustion.lastWrite -= 3600;
        s.refresh();
        assertEquals(5, a.combustion.base("aria_combustione_set"), 1e-9);
        assertEquals(5, (int) demo.extra(32950));
        text = a.combustion.feedback("weak");
        assertTrue(text, text.contains("granulés 2 → 3") && text.contains("air 5 → 4"));
        assertTrue(a.combustion.feedback("good").contains("garde"));
        try {
            a.combustion.feedback("???");
            org.junit.Assert.fail("avis inconnu");
        } catch (IllegalArgumentException expected) {
            // refusé
        }
    }

    @Test
    public void pelletCutRevertedAfterFlameOut() throws Exception {
        Object[] o = combustion(true, 4, 21.6, 1);            // intersaison : trop chaud même au minimum
        Stove s = (Stove) o[0];
        Automation a = (Automation) o[1];
        DemoStove demo = (DemoStove) o[2];
        a.combustion.pendingCtx = new Object[]{"mild", now() - 3600};
        s.refresh();
        assertEquals("mild", a.combustion.context);
        assertEquals(2, (int) demo.extra(32900));             // moins de granulés…
        assertEquals(3, (int) demo.extra(32950));             // …et plus d'air
        demo.setAlarm(1);                                     // A01 : le feu ne prend plus
        demo.set(8, 21.6);
        s.refresh();
        assertTrue(a.combustion.pelletLockUntil != null);
        assertTrue(a.combustion.state().getBoolean("pellet_locked"));
        assertEquals(0, a.combustion.extra("pellet", "mild", now()));
    }

    // ---------------------------------------------------------------- au degré près
    @Test
    public void planPower() throws Exception {
        Efficiency eff = new Efficiency(store);
        eff.limits = new double[]{1, 5, 0.6, 2.0};
        double t = now();
        assertEquals(5, eff.planPower(21, 17, null, t, false).getInt("power"));       // pièce froide : à fond
        assertEquals(1, eff.planPower(21, 21, 1, t, true).getInt("power"));           // objectif tenu : au minimum
        JSONObject plan = eff.planPower(21, 20.5, 1, t, true);
        assertTrue(plan.toString(), plan.getInt("power") >= 2 && Math.abs(plan.getDouble("in1h") - 21) < 0.4);
        // le poêle redescend seul à l'objectif : la simulation le reproduit
        double[] traj = eff.simulate(20.8, 21.0, 5, t, Efficiency.PLAN_HORIZON, eff.gains().get(1), 0);
        double max = 0;
        for (double v : traj) max = Math.max(max, v);
        assertTrue(max < 21.6 && traj[traj.length - 1] < 21.6);
    }

    @Test
    public void shortBiasAndProbe() throws Exception {
        Efficiency eff = new Efficiency(store);
        eff.limits = new double[]{1, 5, 0.6, 2.0};
        double t0 = now() - 2400;
        for (int i = 0; i < 36; i++) eff.recent.add(new double[]{t0 + 60 * i, 20 + 0.05 * i, 1, 1});   // monte de 3 °C/h
        assertEquals(1.0, eff.shortBias(), 1e-9);                                     // le modèle sous-estime : corrigé
        eff.heatingSince = now() - 3600;
        for (int i = 0; i < 40; i++) eff.learnProbe(now(), "heating", 22.0, 20.0);
        assertEquals(2.0, eff.probeBias("heating"), 1e-9);
        assertNull(eff.probeBias("off"));
    }

    @Test
    public void estimatedTempAndPrecision() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(4, 22);
        Stove s = new Stove(demo, store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        a.settings.getJSONObject("thermometer").put("enabled", true);
        a.efficiency.learn.put("probe", new JSONObject().put("heating", new JSONObject().put("b", 2.0).put("n", 50)));
        s.refresh();
        assertNull(a.externalTemp());
        assertEquals(20.0, a.estimatedTemp(), 1e-9);
        assertEquals(20.0, a.controlTemp(), 1e-9);
        double t = now();
        org.json.JSONArray h = new org.json.JSONArray();
        for (int i = 0; i < 40; i++) {
            h.put(new JSONObject().put("t", (long) (t - (40 - i) * 300)).put("room", 21.4).put("ext", JSONObject.NULL)
                .put("goal", 21).put("on", true));
        }
        a.history = h;
        JSONObject p = a.precision(24);
        assertEquals(0.4, p.getDouble("mae"), 1e-9);
        assertEquals(100, p.getInt("within"));
        assertEquals(0.4, p.getDouble("bias"), 1e-9);
        assertEquals(0.4, a.state().getJSONObject("precision").getDouble("mae"), 1e-9);
    }

    @Test
    public void parametersInventory() throws Exception {
        Object[] o = combustion(true, 0, 18, 3);
        Stove s = (Stove) o[0];
        java.util.Map<String, JSONObject> on = new java.util.HashMap<>(), off = new java.util.HashMap<>();
        org.json.JSONArray p = s.parameters(true), q = s.parameters(false);
        for (int i = 0; i < p.length(); i++) on.put(p.getJSONObject(i).getString("key"), p.getJSONObject(i));
        for (int i = 0; i < q.length(); i++) off.put(q.getJSONObject(i).getString("key"), q.getJSONObject(i));
        assertTrue(on.get("power_set").getBoolean("managed") && on.get("temp_air_set").getBoolean("managed"));
        assertEquals("combustion", on.get("aria_combustione_set").getString("group"));
        assertTrue(on.get("ricetta_pellet_set").getBoolean("managed"));
        assertFalse(on.containsKey("temp_air_get"));                                  // lecture seule
        assertFalse(off.get("aria_combustione_set").getBoolean("managed"));
        assertTrue(off.get("power_set").getBoolean("managed"));
    }

    @Test
    public void slotEndStopsOnTime() throws Exception {
        int other = (LocalDateTime.now().getDayOfWeek().getValue() - 1 + 3) % 7;
        String sl = "{\"enabled\":true,\"days\":[" + other + "],\"start\":\"07:00\",\"end\":\"09:00\",\"temp\":20}";
        Object[] x = service("[" + sl + "]", 4, 20);
        Stove s = (Stove) x[0];
        Automation a = (Automation) x[1];
        DemoStove demo = (DemoStove) x[2];
        s.refresh();
        assertEquals(6, demo.status());                       // arrêt tout de suite, sans fin de chauffe
        assertNull(a.burnoutUntil);
        // le bouton « Éteindre », lui, garde la fin de chauffe en douceur
        JSONObject settings = store.settings();
        settings.put("program", new JSONObject("{\"enabled\":false,\"slots\":[]}"));
        a.updateSettings(settings);
        demo.set(4, 20);
        s.refresh();
        a.userPower(false);
        assertTrue(a.burnoutUntil != null);
        assertEquals(4, demo.status());
    }

    @Test
    public void noIgnitionJustBeforeSlotEnd() throws Exception {
        java.time.format.DateTimeFormatter f = java.time.format.DateTimeFormatter.ofPattern("HH:mm");
        LocalDateTime n = LocalDateTime.now();
        Object[] x = service("[" + slot(n.minusMinutes(60).format(f), n.plusMinutes(20).format(f), 20) + "]", 0, 17);
        Automation a = (Automation) x[1];
        assertFalse(((Stove) x[0]).isOn());
        assertTrue(a.journalCopy().toString(), a.journalCopy().getJSONObject(a.journalCopy().length() - 1).getString("text").startsWith("Allumage annulé"));
        x = service("[" + slot(n.minusMinutes(60).format(f), n.plusMinutes(90).format(f), 21) + "]", 0, 17);
        assertTrue(((DemoStove) x[2]).status() != 0);              // créneau encore long : allumage
    }

    @Test
    public void piPowerIsSmooth() throws Exception {
        Efficiency eff = new Efficiency(store);
        eff.limits = new double[]{1, 5, 0.6, 2.0};
        double t = now();
        double hold = eff.holdLevel(21, t);
        assertTrue(hold >= 1 && hold <= 5);
        JSONObject near = eff.piPower(21, 20.5, t);
        assertTrue(near.toString(), near.getInt("power") <= Math.round(hold + 0.6) && near.getInt("power") < 5);
        assertEquals(5, eff.piPower(21, 17, t + 60).getInt("power"));
        eff.piReset();
        for (int k = 0; k < 40; k++) eff.piPower(21, 20.7, t + 600 * k);
        assertTrue(eff.piI > 0.5 && eff.piI <= 1.5);
        eff.piReset();
        assertTrue(eff.piPower(21, 22.5, t).getInt("power") <= Math.max(1, Math.round(hold)));
    }
}
