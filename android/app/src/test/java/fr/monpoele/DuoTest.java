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

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** « Poêle Maison » et ses télécommandes, de bout en bout. home : téléphone neuf ; mine : celui qui pilote déjà. */
public class DuoTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();
    private Store homeStore, myStore;
    private Engine home, mine;
    private Api homeApi, myApi;
    private final java.util.List<Api> others = new java.util.ArrayList<>();
    private final java.util.List<Engine> engines = new java.util.ArrayList<>();

    @Before
    public void setUp() throws Exception {
        homeStore = new Store(tmp.newFolder());
        myStore = new Store(tmp.newFolder());
        myStore.save("account", new JSONObject().put("demo", true).put("email", "").put("password", "MOTDEPASSE"));
        JSONObject s = myStore.settings();
        s.getJSONObject("economy").put("bag_price", 9.5);
        myStore.saveSettings(s);
        home = new Engine(null, homeStore);
        mine = new Engine(null, myStore);
        homeApi = new Api(null, home, 0);
        myApi = new Api(null, mine, 0);
        homeApi.start(5000, true);
        myApi.start(5000, true);
    }

    @After
    public void tearDown() {
        homeApi.stop();
        myApi.stop();
        home.halt();
        mine.halt();
        for (Api a : others) a.stop();
        for (Engine e : engines) e.halt();
    }

    private static JSONObject call(Api api, String method, String path, JSONObject body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("http://127.0.0.1:" + api.getListeningPort() + path).openConnection();
        c.setRequestMethod(method);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
        }
        int code = c.getResponseCode();
        InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
        String text = new java.util.Scanner(in, "UTF-8").useDelimiter("\\A").next();
        return (text.startsWith("[") ? new JSONObject().put("list", text) : new JSONObject(text)).put("_code", code);
    }

    private JSONObject code(Api api) throws Exception {
        return call(api, "POST", "/api/duo/code", new JSONObject());
    }

    private JSONObject send(Api from, String path, String code, Api to) throws Exception {
        return call(from, "POST", path, new JSONObject().put("code", code).put("address", "127.0.0.1:" + to.getListeningPort()));
    }

    private static String wrong(String code) {
        return code.equals("111111") ? "222222" : "111111";
    }

    private Api remote() throws Exception {
        Engine e = new Engine(null, new Store(tmp.newFolder()), true);
        Api a = new Api(null, e, 0);
        a.start(5000, true);
        others.add(a);
        engines.add(e);
        return a;
    }

    /** Plusieurs télécommandes : température et marche/arrêt oui, réglages non. */
    @Test
    public void severalRemotes() throws Exception {
        Api r1 = remote(), r2 = remote();
        assertEquals("remote", call(r1, "GET", "/api/session", null).getString("role"));
        assertEquals(503, call(r1, "GET", "/api/state", null).getInt("_code")); // pas encore reliée
        for (Api r : new Api[]{r1, r2}) {
            JSONObject res = send(r, "/api/duo/link", code(myApi).getString("code"), myApi);
            assertEquals(res.toString(), 200, res.getInt("_code"));
            assertTrue(res.getBoolean("linked"));
        }
        assertEquals(2, mine.duo.state().getInt("peers"));
        assertTrue(mine.duo.pilot());
        for (int i = 0; i < 50 && mine.stove.updatedAt == 0; i++) Thread.sleep(100);
        JSONObject res = call(r1, "POST", "/api/target", new JSONObject().put("value", 19));
        assertEquals(res.toString(), 200, res.getInt("_code"));
        assertEquals(19, mine.stove.targetTemp(), 1e-9);
        assertEquals(19, call(r2, "GET", "/api/state", null).getJSONObject("automation").getJSONObject("goal").getDouble("temp"), 1e-9);
        assertEquals(400, call(r1, "POST", "/api/target", new JSONObject()).getInt("_code")); // erreurs transmises telles quelles
        assertEquals(403, call(r1, "PUT", "/api/settings", new JSONObject()).getInt("_code"));
        assertEquals(403, call(r1, "GET", "/api/account", null).getInt("_code"));
        assertEquals(403, call(r1, "GET", "/api/thermometre", null).getInt("_code"));
        call(myApi, "POST", "/api/duo/forget", new JSONObject());
        res = call(r2, "GET", "/api/state", null);
        assertEquals(503, res.getInt("_code"));
        assertTrue(res.getString("detail").contains("reliez-les"));
        assertTrue(call(r2, "GET", "/api/state", null).getString("detail").contains("reliez-les")); // la vraie cause reste affichée
        assertEquals(400, send(r1, "/api/duo/link", code(homeApi).getString("code"), homeApi).getInt("_code")); // maison pas installée
    }

    /** Déménagement : l'ancien s'arrête, tout suit, y compris les télécommandes. */
    @Test
    public void move() throws Exception {
        Api r1 = remote();
        send(r1, "/api/duo/link", code(myApi).getString("code"), myApi);
        String peers = myStore.object("duo").getJSONObject("peers").toString(), code = code(homeApi).getString("code");
        JSONObject r = send(myApi, "/api/duo/move", wrong(code), homeApi);
        assertEquals(400, r.getInt("_code"));
        assertTrue(r.getString("detail").contains("Code incorrect"));
        assertTrue(mine.duo.pilot()); // raté : ce téléphone garde le poêle
        r = send(myApi, "/api/duo/move", code, homeApi);
        assertEquals(r.toString(), 200, r.getInt("_code"));
        assertEquals("standby", r.getString("role"));
        assertTrue(home.duo.pilot());
        assertFalse(home.needsSetup);
        assertEquals(9.5, home.automation.settings.getJSONObject("economy").getDouble("bag_price"), 1e-9);
        assertEquals("MOTDEPASSE", homeStore.object("account").getString("password"));
        assertEquals(peers, homeStore.object("duo").getJSONObject("peers").toString());
        assertEquals(409, call(myApi, "POST", "/api/power", new JSONObject().put("on", true)).getInt("_code"));
        // et retour, avec le même mécanisme
        r = send(homeApi, "/api/duo/move", code(myApi).getString("code"), myApi);
        assertEquals("standby", r.getString("role"));
        assertTrue(mine.duo.pilot());
        assertEquals("", call(homeApi, "POST", "/api/duo/resume", new JSONObject()).getString("role"));
    }

    @Test
    public void asksBeforeReplacing() throws Exception {
        homeStore.save("account", new JSONObject().put("demo", true));
        home.configure();
        assertTrue(send(myApi, "/api/duo/move", code(homeApi).getString("code"), homeApi).getBoolean("question"));
        assertTrue(mine.duo.pilot());
    }

    @Test
    public void codeIsCancelledAfterFiveFailures() throws Exception {
        String code = code(myApi).getString("code");
        Api r1 = remote();
        for (int i = 0; i < 5; i++) assertEquals(400, send(r1, "/api/duo/link", wrong(code), myApi).getInt("_code"));
        assertEquals(503, send(r1, "/api/duo/link", code, myApi).getInt("_code"));
    }

    /** Parmi plusieurs appareils (muets ou autres), retient celui qui affiche un code, puis celui déjà associé. */
    @Test
    public void picksTheRightPhone() throws Exception {
        java.util.List<String> all = new java.util.ArrayList<>();
        all.add("127.0.0.1:1");
        for (Api a : new Api[]{homeApi, myApi}) all.add("127.0.0.1:" + a.getListeningPort());
        assertEquals(null, Duo.firstHello(all, null, 1000));
        code(myApi);
        JSONObject h = Duo.firstHello(all, null, 1000);
        assertEquals("127.0.0.1:" + myApi.getListeningPort(), h.getString("address"));
        assertEquals(h.getString("address"), Duo.firstHello(all, h.getString("id"), 1000).getString("address"));
        assertEquals(null, Duo.firstHello(all, "autre", 1000));
    }

    @Test
    public void homeUnreachable() throws Exception {
        Api r1 = remote();
        send(r1, "/api/duo/link", code(myApi).getString("code"), myApi);
        myApi.stop();
        JSONObject r = call(r1, "POST", "/api/power", new JSONObject().put("on", true));
        assertEquals(503, r.getInt("_code"));
        assertTrue(r.getString("detail").contains("ne répond pas"));
    }

    /** Un message capté sur le réseau ne peut pas être rejoué, ni un inconnu entrer. */
    @Test
    public void replayAndStrangersAreRefused() throws Exception {
        assertEquals(403, call(myApi, "GET", "/api/duo/hello", null).getInt("_code")); // n'attend personne : muet
        send(remote(), "/api/duo/link", code(myApi).getString("code"), myApi);
        JSONObject peers = myStore.object("duo").getJSONObject("peers");
        String id = peers.keys().next();
        byte[] key = java.util.Base64.getUrlDecoder().decode(peers.getString(id));
        JSONObject msg = new JSONObject().put("s", "").put("n", 1).put("method", "GET").put("path", "/api/duo/digest");
        JSONObject first = call(myApi, "POST", "/api/duo/tunnel", new JSONObject().put("id", id).put("box", Duo.seal(key, "req", msg)));
        msg.put("s", first.getString("session")).put("n", 5_000_000_000_000L);
        JSONObject box = new JSONObject().put("id", id).put("box", Duo.seal(key, "req", msg));
        assertEquals(200, call(myApi, "POST", "/api/duo/tunnel", box).getInt("_code"));
        assertEquals(403, call(myApi, "POST", "/api/duo/tunnel", box).getInt("_code"));
        box = new JSONObject().put("id", id).put("box", Duo.seal(new byte[32], "req", msg));
        assertEquals(403, call(myApi, "POST", "/api/duo/tunnel", box).getInt("_code"));
        assertEquals(403, call(myApi, "POST", "/api/duo/tunnel", new JSONObject().put("id", "x").put("box", "AAAA")).getInt("_code"));
    }
}
