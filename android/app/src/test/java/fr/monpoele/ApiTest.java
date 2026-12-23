package fr.monpoele;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** L'API locale de l'appli, de bout en bout, avec le poêle simulé. */
public class ApiTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();
    private Engine engine;
    private Api api;
    private String base;

    @Before
    public void setUp() throws Exception {
        engine = new Engine(null, new Store(tmp.newFolder()));
        api = new Api(null, engine, 0);
        api.start(5000, true);
        base = "http://127.0.0.1:" + api.getListeningPort();
        for (int i = 0; i < 50 && engine.stove.updatedAt == 0; i++) Thread.sleep(100);
    }

    @After
    public void tearDown() {
        api.stop();
    }

    private static final class Res {
        int code;
        String body;

        JSONObject json() throws Exception {
            return new JSONObject(body);
        }
    }

    private Res call(String method, String path, String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection();
        c.setRequestMethod(method);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = c.getOutputStream()) {
                o.write(body.getBytes(StandardCharsets.UTF_8));
            }
        }
        Res r = new Res();
        r.code = c.getResponseCode();
        InputStream in = r.code >= 400 ? c.getErrorStream() : c.getInputStream();
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] b = new byte[4096];
        int n;
        while (in != null && (n = in.read(b)) > 0) buf.write(b, 0, n);
        r.body = buf.toString("UTF-8");
        return r;
    }

    @Test
    public void flow() throws Exception {
        JSONObject session = call("GET", "/api/session", null).json();
        assertEquals("android", session.getString("platform"));
        assertTrue(session.getBoolean("needs_setup"));

        // Premier lancement : choix du mode démo.
        Res acc = call("PUT", "/api/account", "{\"demo\":true}");
        assertEquals(acc.body, 200, acc.code);
        assertFalse(call("GET", "/api/session", null).json().getBoolean("needs_setup"));
        // Compte réel sans mot de passe : refusé clairement.
        assertEquals(400, call("PUT", "/api/account", "{\"email\":\"a@b.fr\",\"demo\":false}").code);

        for (int i = 0; i < 50 && engine.stove.updatedAt == 0; i++) Thread.sleep(100);
        JSONObject st = call("GET", "/api/state", null).json();
        assertTrue(st.getJSONObject("stove").getBoolean("connected"));
        assertEquals("Éteint", st.getJSONObject("stove").getJSONObject("status").getString("label"));

        Res on = call("POST", "/api/power", "{\"on\":true}");
        assertEquals(on.body, 200, on.code);
        Res target = call("POST", "/api/target", "{\"value\":23}");
        assertEquals(target.body, 200, target.code);
        assertEquals(23, target.json().getJSONObject("stove").getInt("target_temp"));
        assertEquals(400, call("POST", "/api/target", "{\"value\":99}").code);

        String prog = "{\"program\":{\"enabled\":true,\"outside\":{\"mode\":\"temp\",\"temp\":17},\"slots\":["
            + "{\"enabled\":true,\"days\":[0,1,2,3,4,5,6],\"start\":\"06:00\",\"end\":\"22:00\",\"temp\":20}]}}";
        Res saved = call("PUT", "/api/settings", prog);
        assertEquals(saved.body, 200, saved.code);
        assertTrue(saved.json().getJSONObject("program").getBoolean("enabled"));
        assertEquals(400, call("PUT", "/api/settings", "{\"program\":{\"slots\":[{\"start\":\"99:00\",\"end\":\"x\",\"temp\":20}]}}").code);
        assertTrue(call("GET", "/api/state", null).json().getJSONObject("automation").getBoolean("program_enabled"));

        String token = call("GET", "/api/thermometre", null).json().getString("token");
        assertEquals(403, call("GET", "/api/thermometre/push?token=faux&temp=20", null).code);
        Res push = call("GET", "/api/thermometre/push?token=" + token + "&temp=19.5&hum=40", null);
        assertEquals(push.body, 200, push.code);
        assertEquals(19.5, push.json().getDouble("temperature"), 1e-9);
        Res pushJson = call("POST", "/api/thermometre/push", "{\"token\":\"" + token + "\",\"temperature\":18.25}");
        assertEquals(pushJson.body, 200, pushJson.code);

        assertEquals(200, call("GET", "/api/history", null).code);
        assertEquals(200, call("GET", "/api/journal", null).code);
        assertTrue(call("GET", "/api/registers", null).body.contains("status_get"));
        assertEquals(503, call("GET", "/api/thermometre/scan", null).code);
        assertEquals(404, call("GET", "/api/inconnu", null).code);
    }

    @Test
    public void combustionApi() throws Exception {
        assertEquals(200, call("PUT", "/api/account", "{\"demo\":true}").code);
        for (int i = 0; i < 50 && engine.stove.updatedAt == 0; i++) Thread.sleep(100);
        Res purge = call("POST", "/api/purge", "{}");
        assertEquals(purge.body, 400, purge.code);                                   // poêle éteint
        assertTrue(purge.json().getString("detail").contains("chauffe"));
        Res dirty = call("POST", "/api/combustion/feedback", "{\"kind\":\"dirty\"}");
        assertEquals(dirty.body, 200, dirty.code);
        assertTrue(dirty.json().getString("message").contains("montez l'air"));     // pas réglable à distance
        assertEquals("dirty", dirty.json().getJSONObject("automation").getJSONObject("combustion")
            .getJSONObject("feedback").getString("kind"));
        assertEquals(400, call("POST", "/api/combustion/feedback", "{\"kind\":\"???\"}").code);
        assertTrue(call("POST", "/api/combustion/feedback", "{\"kind\":\"good\"}").json().getString("message").contains("garde"));
        Res params = call("GET", "/api/parameters", null);
        assertEquals(params.body, 200, params.code);
        assertTrue(params.body.contains("power_set"));
        Res eco = call("PUT", "/api/settings", "{\"economy\":{\"purge\":false,\"purge_hours\":20,\"purge_minutes\":2}}");
        assertEquals(eco.body, 200, eco.code);
        JSONObject e = eco.json().getJSONObject("economy");
        assertFalse(e.getBoolean("purge"));
        assertEquals(8, e.getDouble("purge_hours"), 1e-9);
        assertEquals(5, e.getInt("purge_minutes"));
        assertTrue(e.getBoolean("combustion_auto"));
    }

    @Test
    public void shellyRoute() throws Exception {
        Res r = call("PUT", "/api/shelly", "{\"server\":\"exemple.com\",\"key\":\"CLE\"}");
        assertEquals(400, r.code);
        assertTrue(r.body.contains("serveur"));
        r = call("PUT", "/api/shelly", "{\"forget\":true}");
        assertEquals(200, r.code);
        assertFalse(r.json().getBoolean("configured"));
        assertFalse(call("GET", "/api/state", null).json().getJSONObject("shelly").getBoolean("configured"));
    }
}
