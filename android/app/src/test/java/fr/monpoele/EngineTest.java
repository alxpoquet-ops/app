package fr.monpoele;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

import fi.iki.elonen.NanoHTTPD;

public class EngineTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();
    private Store store;

    @Before
    public void setUp() throws Exception {
        store = new Store(tmp.newFolder());
    }

    // --------------------------------------------------------------- registres
    @Test
    public void registers() throws Exception {
        JSONObject reg = new JSONObject().put("formula", "#/2").put("formula_inverse", "#*2").put("mask", 65535);
        assertEquals(21.5, Registers.decode(reg, 43), 1e-9);
        assertNull(Registers.decode(reg, 0x8000));
        assertEquals(43, Registers.encode(reg, 21.5));
        assertEquals(0.5, Registers.step(reg), 1e-9);
        assertEquals(-10, Registers.Expr.eval("IF((246)>127,(246)-256,(246))"), 1e-9);
        assertEquals(3, Registers.Expr.eval("int(7/2)"), 1e-9);
        assertEquals(1, Registers.Expr.eval("(10)%3"), 1e-9);
        JSONObject hex = new JSONObject().put("formula_inverse", "#").put("is_hex", true);
        assertEquals(0x21, Registers.encode(hex, 21));
    }

    // ---------------------------------------------------------------- planning
    static final LocalDateTime MONDAY = LocalDateTime.of(2026, 12, 14, 0, 0);

    private static JSONObject program() throws Exception {
        return new JSONObject("{\"slots\":["
            + "{\"enabled\":true,\"days\":[0],\"start\":\"06:30\",\"end\":\"08:30\",\"temp\":20},"
            + "{\"enabled\":true,\"days\":[0],\"start\":\"22:00\",\"end\":\"02:00\",\"temp\":19}],"
            + "\"outside\":{\"mode\":\"off\",\"temp\":17}}");
    }

    @Test
    public void planning() throws Exception {
        JSONObject p = program();
        JSONArray slots = p.getJSONArray("slots");
        assertTrue(Automation.slotActive(slots.getJSONObject(0), MONDAY.withHour(7)));
        assertFalse(Automation.slotActive(slots.getJSONObject(0), MONDAY.withHour(8).withMinute(30)));
        assertTrue(Automation.slotActive(slots.getJSONObject(1), MONDAY.plusDays(1).withHour(1)));
        assertFalse(Automation.slotActive(slots.getJSONObject(1), MONDAY.withHour(1)));
        assertEquals(20, Automation.desired(p, MONDAY.withHour(7)).getDouble("temp"), 1e-9);
        assertFalse(Automation.desired(p, MONDAY.withHour(12)).getBoolean("on"));
        assertEquals(MONDAY.withHour(8).withMinute(30), Automation.nextChange(p, MONDAY.withHour(7)));
        p.getJSONObject("outside").put("mode", "temp").put("temp", 16);
        assertEquals(16, Automation.desired(p, MONDAY.withHour(12)).getDouble("temp"), 1e-9);
        try {
            Automation.validateProgram(new JSONObject("{\"slots\":[{\"start\":\"25:99\",\"end\":\"x\",\"temp\":20}]}"));
            fail();
        } catch (IllegalArgumentException expected) {
            // ok
        }
    }

    // ------------------------------------------------------------- Bluetooth
    @Test
    public void bleParsers() {
        ByteBuffer b = ByteBuffer.allocate(9).order(ByteOrder.LITTLE_ENDIAN);
        b.put((byte) 0x40).put((byte) 0x01).put((byte) 97).put((byte) 0x02).putShort((short) 2145).put((byte) 0x03).putShort((short) 4830);
        double[] v = Thermometer.parseBthome(b.array());
        assertEquals(21.45, v[0], 1e-9);
        assertEquals(48.3, v[1], 1e-9);
        assertEquals(97, v[2], 1e-9);

        // Shelly BLU H&T Display : température en 0,1 °C (0x45), lumière 0x64 avant elle
        ByteBuffer sh = ByteBuffer.allocate(14).order(ByteOrder.LITTLE_ENDIAN);
        sh.put(new byte[]{0x44, 0x00, 0x12, 0x01, 100, 0x1E, 0, 0x2E, 48, 0x64, 3, 0x45}).putShort((short) 215);
        v = Thermometer.parseBthome(sh.array());
        assertEquals(21.5, v[0], 1e-9);
        assertEquals(48, v[1], 1e-9);
        assertEquals(100, v[2], 1e-9);

        ByteBuffer pv = ByteBuffer.allocate(15).order(ByteOrder.LITTLE_ENDIAN);
        pv.position(6);
        pv.putShort((short) 1987).putShort((short) 5012).putShort((short) 2950).put((byte) 80).put((byte) 1).put((byte) 0);
        v = Thermometer.parseEnv(pv.array());
        assertEquals(19.87, v[0], 1e-9);
        assertEquals(50.12, v[1], 1e-9);
        assertEquals(80, v[2], 1e-9);

        ByteBuffer atc = ByteBuffer.allocate(13).order(ByteOrder.BIG_ENDIAN);
        atc.position(6);
        atc.putShort((short) 215).put((byte) 45).put((byte) 90).putShort((short) 3000).put((byte) 1);
        v = Thermometer.parseEnv(atc.array());
        assertEquals(21.5, v[0], 1e-9);
        assertEquals(45, v[1], 1e-9);

        int raw = 215 * 1000 + 456;
        v = Thermometer.parseGovee(new byte[]{0, (byte) (raw >> 16), (byte) (raw >> 8), (byte) raw, 88, 0});
        assertEquals(21.5, v[0], 1e-9);
        assertEquals(45.6, v[1], 1e-9);
        assertEquals(88, v[2], 1e-9);
    }

    // ---------------------------------------------------------- automatismes
    private Stove stove(int limit) {
        Stove s = new Stove(new DemoStove(), store, limit, "");
        return s;
    }

    private static int status(Stove s) throws Exception {
        return s.backend.read(s.device).get(33);
    }

    @Test
    public void offsetRegulation() throws Exception {
        Stove s = stove(50);
        Thermometer th = new Thermometer();
        Automation a = new Automation(s, th, store);
        s.refresh(); // sonde poêle 17,5 °C
        JSONObject settings = store.settings();
        settings.getJSONObject("thermometer").put("enabled", true).put("mode", "offset");
        settings.getJSONObject("economy").put("auto_power", false);
        a.updateSettings(settings);
        th.update(16.0, null, null, "test");
        a.userSetTarget(20);
        s.refresh();
        assertEquals(22.0, s.targetTemp(), 1e-9); // 20 + (17,5 − 16) = 21,5 -> arrondi 22
        settings.getJSONObject("economy").put("auto_power", true);
        a.updateSettings(settings);
        a.userSetTarget(19);
        s.refresh();
        assertEquals(24.0, s.targetTemp(), 1e-9); // 19 + 1,5 + 3 de réserve quand c'est l'appli qui dose
    }

    @Test
    public void thermostatOnOff() throws Exception {
        Stove s = stove(50);
        Thermometer th = new Thermometer();
        Automation a = new Automation(s, th, store);
        s.refresh();
        JSONObject settings = store.settings();
        settings.getJSONObject("thermometer").put("enabled", true).put("mode", "onoff").put("min_on_minutes", 0).put("min_off_minutes", 0);
        a.updateSettings(settings);
        th.update(18.0, null, null, "test");
        a.userPower(true);
        s.refresh();
        assertEquals(1, status(s)); // allumage
        th.update(21.0, null, null, "test");
        a.manualTarget = 20.0;
        s.refresh();
        assertEquals(6, status(s)); // extinction : 21 >= 20 + 0,5
    }

    @Test
    public void programTurnsOn() throws Exception {
        Stove s = stove(50);
        Automation a = new Automation(s, new Thermometer(), store);
        s.refresh();
        JSONObject settings = store.settings();
        settings.put("program", new JSONObject("{\"enabled\":true,\"outside\":{\"mode\":\"off\",\"temp\":17},\"slots\":["
            + "{\"id\":\"x\",\"enabled\":true,\"days\":[0,1,2,3,4,5,6],\"start\":\"00:00\",\"end\":\"00:00\",\"temp\":23}]}"));
        a.updateSettings(settings);
        s.refresh();
        assertEquals(1, status(s));
        assertEquals(23.0, s.targetTemp(), 1e-9);
        JSONObject st = a.state();
        assertTrue(st.getBoolean("program_enabled"));
        assertEquals("23 °C", st.getJSONObject("goal").getString("text"));
    }

    @Test
    public void eepromLimit() throws Exception {
        Stove s = stove(2);
        s.refresh();
        s.setTarget(19);
        s.setTarget(20);
        try {
            s.setTarget(21);
            fail();
        } catch (Stove.WriteLimitException expected) {
            // ok
        }
    }

    // --------------------------------------------------------- cloud simulé
    static final class FakeCloud extends NanoHTTPD {
        JSONObject written;

        FakeCloud() {
            super("127.0.0.1", 0);
        }

        private static String jwt() {
            String body = java.util.Base64.getUrlEncoder().withoutPadding()
                .encodeToString(("{\"exp\":" + (System.currentTimeMillis() / 1000 + 3600) + "}").getBytes(StandardCharsets.UTF_8));
            return "x." + body + ".y";
        }

        private static Response ok(int code, String json) {
            return newFixedLengthResponse(Response.Status.lookup(code), "application/json", json);
        }

        @Override
        public Response serve(IHTTPSession s) {
            try {
                if (!"746318".equals(s.getHeaders().get("customer_code"))) return ok(400, "{}");
                String body = "{}";
                if (s.getMethod() == Method.POST) {
                    Map<String, String> files = new HashMap<>();
                    s.parseBody(files);
                    if (files.get("postData") != null) body = files.get("postData");
                }
                JSONObject b = new JSONObject(body);
                switch (s.getUri()) {
                    case "/appSignup":
                        return ok(201, "{}");
                    case "/userLogin":
                        if (!"secret".equals(b.optString("password"))) return ok(403, "{\"Success\":false,\"Error\":\"1104\",\"Text\":\"LOGIN_INVALID_PASSWORD\"}");
                        return ok(200, new JSONObject().put("token", jwt()).put("refresh_token", "r").toString());
                    default:
                }
                if (!s.getHeaders().getOrDefault("authorization", "").startsWith("x.")) return ok(401, "{}");
                switch (s.getUri()) {
                    case "/deviceList":
                        return ok(200, "{\"device\":[{\"id\":1,\"id_device\":\"D1\",\"id_product\":\"P1\",\"product_serial\":\"0000DEMO0001\","
                            + "\"name\":\"Maison\",\"is_online\":true,\"name_product\":\"Free Point\"}]}");
                    case "/deviceGetInfo":
                        return ok(200, "{\"device_info\":[{\"id_registers_map\":\"M1\"}]}");
                    case "/deviceGetRegistersMap": {
                        JSONArray regs = new JSONArray();
                        for (JSONObject r : new DemoStove().devices().get(0).registers.values()) regs.put(r);
                        return ok(200, new JSONObject().put("device_registers_map", new JSONObject().put("registers_map",
                            new JSONArray().put(new JSONObject().put("id", "M1").put("registers", regs)))).toString());
                    }
                    case "/deviceGetBufferReading":
                        return ok(200, "{\"idRequest\":\"R1\"}");
                    case "/deviceRequestWriting":
                        written = b;
                        return ok(200, "{\"idRequest\":\"W1\"}");
                    case "/deviceJobStatus/R1":
                        return ok(200, "{\"jobAnswerStatus\":\"completed\",\"jobAnswerData\":{\"Items\":[33,1,32893,32894,232,51],\"Values\":[4,43,21,3,85,0]}}");
                    case "/deviceJobStatus/W1":
                        return ok(200, "{\"jobAnswerStatus\":\"completed\",\"jobAnswerData\":{\"Cmd\":1}}");
                    default:
                        return ok(404, "{}");
                }
            } catch (Exception e) {
                return ok(500, "{}");
            }
        }
    }

    @Test
    public void cloudProtocol() throws Exception {
        FakeCloud fake = new FakeCloud();
        fake.start();
        try {
            String url = "http://127.0.0.1:" + fake.getListeningPort();
            Stove bad = new Stove(new AguaCloud("me@example.com", "faux", "app", "easyconnectplus", url), store, 20, "");
            try {
                bad.refresh();
                fail();
            } catch (Backend.AuthException expected) {
                assertTrue(expected.getMessage().startsWith("Mot de passe incorrect"));
            }
            Stove s = new Stove(new AguaCloud("me@example.com", "secret", "app", "easyconnectplus", url), store, 20, "");
            s.refresh();
            JSONObject st = s.state();
            assertEquals("Maison", st.getJSONObject("device").getString("name"));
            assertEquals(21.5, st.getDouble("room_temp"), 1e-9);
            assertEquals("Allumé", st.getJSONObject("status").getString("label"));
            assertTrue(st.getBoolean("on"));
            s.turnOff();
            assertNotNull(fake.written);
            assertEquals(232, fake.written.getJSONArray("Items").getInt(0));
            assertEquals(170, fake.written.getJSONArray("Values").getInt(0));
            assertEquals("RWMSmaster", fake.written.getString("Protocol"));
        } finally {
            fake.stop();
        }
    }
}
