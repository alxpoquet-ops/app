package fr.monpoele;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/** Thermomètre Shelly par Internet, et pilotage du poêle d'après le thermomètre. */
public class ShellyTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();
    private Store store;

    @Before
    public void setUp() throws Exception {
        store = new Store(tmp.newFolder());
    }

    private static String body(double temp, String updated, boolean online, int rssi) {
        return "{\"isok\":true,\"data\":{\"devices_status\":{\"XB1\":{\"temperature:0\":{\"id\":0,\"tC\":" + temp + "},"
            + "\"humidity:0\":{\"id\":0,\"rh\":48.0},\"devicepower:0\":{\"id\":0,\"battery\":{\"percent\":95,\"V\":null}},"
            + "\"_updated\":" + (updated == null ? "null" : "\"" + updated + "\"") + ",\"reporter\":{\"id\":\"1\",\"rssi\":" + rssi + "},"
            + "\"_dev_info\":{\"id\":\"XB1\",\"gen\":\"GBLE\",\"code\":\"SBHT-103C\",\"online\":" + online + "}},"
            + "\"prise\":{\"switch:0\":{\"temperature\":{\"tC\":47.4}},\"_dev_info\":{\"id\":\"prise\",\"online\":true}}}}}";
    }

    private static ShellyCloud.Sensor sensor(String body) throws Exception {
        List<ShellyCloud.Sensor> l = ShellyCloud.parseSensors(new JSONObject(body));
        assertEquals(1, l.size());
        return l.get(0);
    }

    @Test
    public void parseAndFreshness() throws Exception {
        ShellyCloud.Sensor s = sensor(body(20.5, "2026-01-10 10:00:00", true, -60));
        assertEquals("XB1", s.id);
        assertEquals(20.5, s.temperature, 1e-9);
        assertEquals(48.0, s.humidity, 1e-9);
        assertEquals(95.0, s.battery, 1e-9);
        long at = 1768039200000L;
        assertEquals(at, (long) ShellyCloud.measuredAt(s, null, at + 30_000));
        assertNull(ShellyCloud.measuredAt(s, s.mark, at + 7_200_000));
        ShellyCloud.Sensor again = sensor(body(20.5, "2026-01-10 10:00:00", true, -61));
        assertEquals(at + 7_200_000, (long) ShellyCloud.measuredAt(again, s.mark, at + 7_200_000));
        assertNull(ShellyCloud.measuredAt(sensor(body(20.5, null, true, -60)), null, at));
        assertEquals("shelly-12-eu.shelly.cloud", ShellyCloud.normalizeServer("https://Shelly-12-eu.shelly.cloud/"));
        for (String bad : new String[]{"", "exemple.com", "https://shelly.cloud.exemple.com", "http://a@b.com/x.shelly.cloud"}) {
            try {
                ShellyCloud.normalizeServer(bad);
                fail(bad);
            } catch (IllegalArgumentException expected) {
                // ok
            }
        }
    }

    @Test
    public void cloud() throws Exception {
        String now = LocalDateTime.now(ZoneOffset.UTC).format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        List<String> seen = new ArrayList<>();
        Object[] reply = {200, body(20.5, now, true, -60)};
        Thermometer th = new Thermometer();
        ShellyCloud c = new ShellyCloud(store, th, (url, form) -> {
            seen.add(url + " " + form);
            return reply.clone();
        });
        JSONArray sensors = c.connect("shelly-12-eu.shelly.cloud", "CLE+SECRETE");
        assertEquals(1, sensors.length());
        assertTrue(c.active()); // un seul thermomètre : choisi d'office
        assertEquals("https://shelly-12-eu.shelly.cloud/device/all_status auth_key=CLE%2BSECRETE", seen.get(0));
        assertEquals("shelly", th.source);
        assertEquals(20.5, th.freshTemperature(30), 1e-9);
        assertFalse(c.state().toString().contains("SECRETE"));
        reply[0] = 401;
        c.poll(System.currentTimeMillis());
        assertTrue(c.state().getString("error").contains("Clé Shelly refusée"));
        int calls = seen.size();
        c.poll(System.currentTimeMillis() + 60_000); // après une erreur, on patiente
        assertEquals(calls, seen.size());
        try {
            c.connect("shelly-12-eu.shelly.cloud", "fausse");
            fail();
        } catch (Backend.StoveException expected) {
            assertEquals("CLE+SECRETE", store.object("shelly").getString("key")); // la bonne clé est gardée
        }
    }

    @Test
    public void olderReadingIsIgnored() {
        Thermometer th = new Thermometer();
        long now = System.currentTimeMillis();
        th.update(20, null, null, "bluetooth", now);
        th.update(25, null, null, "shelly", now - 600_000);
        assertEquals(20, th.temperature, 1e-9);
        assertTrue(Thermometer.bthomeEncrypted(new byte[]{0x41, 1, 2}));
        assertFalse(Thermometer.bthomeEncrypted(new byte[]{0x44, 1, 2}));
    }

    private Automation auto(Stove s, Thermometer th, String mode) throws Exception {
        Automation a = new Automation(s, th, store);
        s.refresh();
        JSONObject settings = store.settings();
        settings.getJSONObject("thermometer").put("enabled", true).put("mode", mode);
        a.updateSettings(settings);
        return a;
    }

    /** La sonde du poêle fait ±3 °C à chaque cycle : la consigne ne doit pas la suivre. */
    @Test
    public void offsetIgnoresProbeNoise() throws Exception {
        Stove s = new Stove(new DemoStove(), store, 50, "");
        Thermometer th = new Thermometer();
        Automation a = auto(s, th, "offset");
        s.values.put("status_get", 4.0);
        double now = System.currentTimeMillis() / 1000.0;
        for (int i = 0; i < 60; i++) a.efficiency.learnProbe(now - (60 - i) * 60, "heating", 20.0 + (i % 2 == 1 ? 3 : -1), 19.0);
        th.update(19, null, null, "test");
        a.applySetpoint(20, 19.0, "offset", true);
        int used = s.writeBudget().getInt("used");
        assertEquals(25, s.targetTemp(), 1e-9); // 20 + 2 d'écart moyen + 3 de réserve
        for (double probe : new double[]{18, 24, 18, 24}) {
            s.values.put("temp_air_get", probe);
            a.applySetpoint(20, 19.0, "offset", false);
        }
        assertEquals(25, s.targetTemp(), 1e-9); // 20 + 2 d'écart moyen + 3 de réserve
        assertEquals(used, s.writeBudget().getInt("used"));
    }

    @Test
    public void silentThermometerRestoresExactSetpoint() throws Exception {
        Stove s = new Stove(new DemoStove(), store, 50, "");
        Automation a = auto(s, new Thermometer(), "onoff");
        a.applySetpoint(20, 19.0, "onoff", true);
        assertEquals(22, s.targetTemp(), 1e-9);
        a.applySetpoint(20, null, "onoff", false);
        assertEquals(20, s.targetTemp(), 1e-9);
    }

    /** Éteint à la main : changer la ville ne doit pas rallumer le poêle ; changer le programme, si. */
    @Test
    public void settingsChangeKeepsManualOff() throws Exception {
        Stove s = new Stove(new DemoStove(), store, 50, "");
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        JSONObject settings = store.settings();
        settings.put("program", new JSONObject("{\"enabled\":true,\"outside\":{\"mode\":\"off\",\"temp\":17},\"slots\":["
            + "{\"id\":\"a\",\"enabled\":true,\"days\":[0,1,2,3,4,5,6],\"start\":\"00:00\",\"end\":\"00:00\",\"temp\":20},"
            + "{\"id\":\"b\",\"enabled\":true,\"days\":[0],\"start\":\"03:00\",\"end\":\"03:10\",\"temp\":25}]}"));
        a.updateSettings(settings);
        a.userPower(false, false);
        settings = store.settings();
        settings.getJSONObject("economy").put("city", "Lyon");
        a.updateSettings(settings);
        assertEquals(false, Automation.goalOn(a.goal(LocalDateTime.now())));
        settings = store.settings();
        settings.getJSONObject("program").getJSONArray("slots").getJSONObject(0).put("temp", 21);
        a.updateSettings(settings);
        assertEquals(true, Automation.goalOn(a.goal(LocalDateTime.now())));
    }

    @Test
    public void holdPowerAnticipatesWeather() throws Exception {
        Efficiency eff = new Automation(new Stove(new DemoStove(), store, 50, ""), new Thermometer(), store).efficiency;
        double now = Math.floor(System.currentTimeMillis() / 1000.0);
        eff.learn.put("loss_k", 0.1).put("loss_n", 5).put("gain", new JSONObject("{\"1\":{\"g\":1.0,\"n\":5},\"5\":{\"g\":4.0,\"n\":5}}"));
        eff.outdoor = new JSONObject().put("temp", 5.0).put("t", now).put("hourly", new JSONArray("[[" + (long) now + ",5],[" + (long) (now + 3600) + ",5]]"));
        double steady = eff.holdLevel(20, now);
        eff.outdoor.put("hourly", new JSONArray("[[" + (long) now + ",5],[" + (long) (now + 3600) + ",-5]]"));
        assertTrue(eff.holdLevel(20, now) > steady);
    }

    /** Loin de l'objectif : pleine puissance et consigne haute ; à l'approche, retour à la régulation douce. */
    @Test
    public void fastHeat() throws Exception {
        Stove s = new Stove(new DemoStove(), store, 50, "");
        Thermometer th = new Thermometer();
        Automation a = auto(s, th, "offset");
        JSONObject goal = new JSONObject().put("on", true).put("temp", 20.0);
        s.values.put("status_get", 4.0);
        s.values.put("power_set", 1.0);
        s.values.put("temp_air_get", 19.5);
        th.update(17, null, null, "test");
        a.updateFast(goal);
        assertFalse(a.fast); // éteinte tant qu'on ne l'a pas demandée
        JSONObject settings = store.settings();
        settings.getJSONObject("economy").put("fast_heat", true);
        a.updateSettings(settings);
        a.updateFast(goal);
        assertTrue(a.fast);
        a.applySetpoint(20, 17.0, "offset", false);
        a.autoPower(goal, 17.0);
        assertEquals(25, s.targetTemp(), 1e-9);
        assertEquals(5, s.values.get("power_set"), 1e-9);
        th.update(19.95, null, null, "test");
        a.updateFast(goal);
        assertFalse(a.fast);
        a.applySetpoint(20, 19.95, "offset", false);
        a.autoPower(goal, 19.95);
        assertTrue(s.targetTemp() < 25);
        assertTrue(s.values.get("power_set") < 5);
        th.update(18.8, null, null, "test");
        a.updateFast(goal);
        assertFalse(a.fast); // déjà approché : pas de nouvel à-coup pour un petit écart
        th.update(18.2, null, null, "test");
        a.updateFast(goal);
        assertTrue(a.fast);
    }

    /** Réserve sur la consigne tant que l'appli dose au thermomètre ; retirée aussitôt sinon. */
    @Test
    public void headroom() throws Exception {
        Stove s = new Stove(new DemoStove(), store, 50, "");
        Thermometer th = new Thermometer();
        Automation a = auto(s, th, "offset");
        s.values.put("status_get", 4.0);
        s.values.put("temp_air_get", 20.0);
        th.update(18, null, null, "test");
        a.applySetpoint(20, 18.0, "offset", true);
        assertEquals(25, s.targetTemp(), 1e-9); // 20 + 2 d'écart + 3 de réserve
        th.update(21.2, null, null, "test");
        a.applySetpoint(20, 21.2, "offset", false);
        assertTrue(s.targetTemp() <= 22);
        // défaut de tirage : la chauffe rapide se coupe
        JSONObject settings = store.settings();
        settings.getJSONObject("economy").put("fast_heat", true);
        a.updateSettings(settings);
        assertTrue(Automation.FAST_BLOCKERS.contains("draught"));
    }

    /** 0,5 °C de trop : puissance mini tout de suite ; pendant 30 min : arrêt ; retour à l'objectif : rallumage. */
    @Test
    public void pauseWhenTooWarm() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(4, 25);
        Stove s = new Stove(demo, store, 50, "");
        Thermometer th = new Thermometer();
        Automation a = auto(s, th, "offset");
        a.manualTarget = 20.0;
        th.update(20.6, null, null, "test");
        s.refresh();
        assertEquals(1, demo.power());
        assertTrue(a.mildSince != null);
        th.update(20.4, null, null, "test");
        s.refresh();
        assertTrue(a.mildSince != null); // un dixième de moins ne remet pas à zéro
        th.update(20.6, null, null, "test");
        a.mildSince -= 31 * 60_000L;
        s.age(3_600_000L);
        s.refresh();
        assertEquals(6, demo.status());
        assertEquals(20.0, a.mildPause, 1e-9);
        demo.set(0, 18);
        th.update(20.2, null, null, "test");
        s.refresh();
        s.age(3_600_000L);
        s.refresh();
        assertEquals(0, demo.status());
        th.update(20.0, null, null, "test");
        s.refresh();
        assertEquals(1, demo.status());
    }

    @Test
    public void oldPauseDefaultsAreMigrated() throws Exception {
        store.save("migrations", new org.json.JSONArray().put("purge_2h"));
        store.save("settings", new JSONObject().put("economy", new JSONObject().put("mild_overshoot", 1).put("mild_minutes", 20)));
        JSONObject e = store.settings().getJSONObject("economy");
        assertEquals(0.5, e.getDouble("mild_overshoot"), 1e-9);
        assertEquals(30, e.getInt("mild_minutes"));
    }

    /** Absence : 2 °C de moins, sans rallumer ; second appui : consigne d'origine, et rallumage si besoin. */
    @Test
    public void absenceButton() throws Exception {
        DemoStove demo = new DemoStove();
        demo.set(4, 22);
        Stove s = new Stove(demo, store, 50, "");
        Thermometer th = new Thermometer();
        Automation a = auto(s, th, "offset");
        a.manualTarget = 20.0;
        th.update(20.0, null, null, "test");
        s.refresh();
        a.userAbsence(true);
        java.time.LocalDateTime now = java.time.LocalDateTime.now();
        assertEquals(18, a.goal(now).getDouble("temp"), 1e-9);
        assertEquals(20, a.state().getJSONObject("absence").getDouble("usual"), 1e-9);
        assertTrue(new Automation(s, th, store).absence); // survit à un redémarrage
        a.mildSince = System.currentTimeMillis() - 31 * 60_000L;
        s.age(3_600_000L);
        s.refresh();
        assertEquals(6, demo.status());
        assertEquals(18.0, a.mildPause, 1e-9);
        demo.set(0, 18);
        th.update(19.0, null, null, "test");
        s.refresh();
        assertEquals(0, demo.status());
        a.userAbsence(false);
        s.refresh();
        assertEquals(20, a.goal(now).getDouble("temp"), 1e-9);
        assertEquals(1, demo.status()); // retour : rallumé tout de suite
        a.userAbsence(true);
        a.userSetTarget(21);
        assertFalse(a.absence);
        assertEquals(21, a.goal(now).getDouble("temp"), 1e-9);
        assertTrue(Duo.ALLOWED.contains("POST /api/absence"));
    }
}
