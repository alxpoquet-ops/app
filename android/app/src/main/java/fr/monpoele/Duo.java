package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Deux applis, un seul pilote. « Poêle Maison » reste près du thermomètre et fait tourner le programme ;
 * « Mon Poêle » (la télécommande, sur autant de téléphones qu'on veut) lui transmet chaque demande.
 * « Poêle Maison » peut aussi déménager d'un téléphone à l'autre avec ses réglages : l'ancien s'arrête d'abord, le
 * nouveau ne démarre qu'à son dernier message. Jamais deux pilotes.
 *
 * Association : code à 6 chiffres affiché 10 min + échange de clés (ECDH). Ensuite tout est chiffré et authentifié
 * (AES-GCM) avec la clé commune, numéroté pour qu'un message capté ne puisse pas être rejoué.
 */
final class Duo {
    static final String PILOT = "", REMOTE = "remote", STANDBY = "standby";
    /** Ce qu'une télécommande a le droit de demander. */
    static final java.util.Set<String> ALLOWED = new java.util.HashSet<>(Arrays.asList("GET /api/state", "GET /api/settings",
        "GET /api/history", "GET /api/journal", "GET /api/duo/digest", "POST /api/power", "POST /api/target", "POST /api/power-level",
        "POST /api/alarm/reset", "POST /api/override/cancel", "POST /api/absence", "POST /api/refresh", "POST /api/wifi/check"));
    /** Ce qui suit le pilote d'un téléphone à l'autre. */
    static final String[] DATA = {"account", "settings", "migrations", "automation", "eeprom", "efficiency", "combustion",
        "history", "history_fine", "journal", "alarms", "shelly"};
    static final long CODE_MS = 10 * 60_000, SCAN_EVERY_MS = 60_000, FAIL_PAUSE_MS = 6_000, FRESH_MS = 30_000;
    static final int MAX_FAILURES = 5, WINDOW = 512;

    /** Le téléphone de la maison n'a pas pu être joint. */
    static final class Unreachable extends Exception {
        Unreachable(String m) {
            super(m);
        }
    }

    static final class Reply {
        final int code;
        final String body;

        Reply(int code, String body) {
            this.code = code;
            this.body = body;
        }
    }

    /** Traite une demande reçue par le tunnel, comme si elle venait de ce téléphone. */
    interface Handler {
        Reply handle(String method, String path, JSONObject query, JSONObject body);
    }

    private final Engine engine;
    private final Store store;
    final boolean remoteApp; // appli télécommande
    volatile int port = Api.PORT;
    private JSONObject conf;

    // association en cours (téléphone de la maison)
    private String code;
    private long codeUntil;
    private KeyPair pair;
    private int failures;
    private final Map<String, JSONObject> pending = new HashMap<>(); // associé, pas encore confirmé
    private final Map<String, String> movers = new HashMap<>();      // ancien « Poêle Maison », le temps de la passation

    // messages reçus
    private final String session = random(12);
    private final Map<String, TreeSet<Long>> seen = new HashMap<>();

    // liaison (téléphone emporté)
    private volatile String address, homeSession = "";
    private volatile long lastOk, lastFail, lastScan;
    private volatile String linkError;
    private long counter;

    Duo(Engine engine, Store store, boolean remoteApp) {
        this.remoteApp = remoteApp;
        this.engine = engine;
        this.store = store;
        this.conf = store.object("duo");
    }

    // ------------------------------------------------------------ chiffrement
    private static String random(int n) {
        byte[] b = new byte[n];
        new SecureRandom().nextBytes(b);
        return b64(b);
    }

    private static String b64(byte[] b) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    private static byte[] unb64(String s) {
        return Base64.getUrlDecoder().decode(s);
    }

    private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
        Mac m = Mac.getInstance("HmacSHA256");
        m.init(new SecretKeySpec(key, "HmacSHA256"));
        return m.doFinal(data);
    }

    private static KeyPair newPair() throws GeneralSecurityException {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        return g.generateKeyPair();
    }

    /** Clé commune : secret ECDH mélangé au code à 6 chiffres. */
    static byte[] sharedKey(KeyPair mine, String theirs, String code) throws GeneralSecurityException {
        KeyAgreement ka = KeyAgreement.getInstance("ECDH");
        ka.init(mine.getPrivate());
        ka.doPhase(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(unb64(theirs))), true);
        return hmac(hmac(("monpoele:" + code).getBytes(StandardCharsets.UTF_8), ka.generateSecret()), "duo-1".getBytes(StandardCharsets.UTF_8));
    }

    static String seal(byte[] key, String context, JSONObject o) throws Exception {
        ByteArrayOutputStream raw = new ByteArrayOutputStream();
        try (GZIPOutputStream z = new GZIPOutputStream(raw)) {
            z.write(o.toString().getBytes(StandardCharsets.UTF_8));
        }
        byte[] iv = new byte[12];
        new SecureRandom().nextBytes(iv);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        c.updateAAD(context.getBytes(StandardCharsets.UTF_8));
        byte[] body = c.doFinal(raw.toByteArray()), out = Arrays.copyOf(iv, 12 + body.length);
        System.arraycopy(body, 0, out, 12, body.length);
        return b64(out);
    }

    static JSONObject open(byte[] key, String context, String box) throws GeneralSecurityException {
        try {
            byte[] b = unb64(box);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, b, 0, 12));
            c.updateAAD(context.getBytes(StandardCharsets.UTF_8));
            byte[] raw = c.doFinal(b, 12, b.length - 12);
            return new JSONObject(new String(read(new GZIPInputStream(new ByteArrayInputStream(raw))), StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw e;
        } catch (Exception e) {
            throw new GeneralSecurityException("Message illisible");
        }
    }

    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }

    // ------------------------------------------------------------------- état
    synchronized String role() {
        return remoteApp ? REMOTE : conf.optString("role", PILOT);
    }

    /** Télécommande reliée à la maison ? */
    synchronized boolean linked() {
        return remoteApp && conf.has("key");
    }

    /** Ce téléphone donne-t-il des ordres au poêle ? */
    boolean pilot() {
        return PILOT.equals(role());
    }

    private synchronized void save(JSONObject c) {
        conf = c;
        store.save("duo", c);
    }

    private synchronized JSONObject copy() {
        try {
            return new JSONObject(conf.toString());
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private synchronized JSONObject peers() {
        JSONObject p = conf.optJSONObject("peers");
        return p == null ? new JSONObject() : p;
    }

    private synchronized String id() throws JSONException {
        if (conf.optString("id").isEmpty()) save(copy().put("id", random(9)));
        return conf.getString("id");
    }

    synchronized JSONObject state() throws JSONException {
        boolean coding = code != null && System.currentTimeMillis() < codeUntil;
        List<String> mine = remoteApp ? strings(conf.optJSONArray("addresses")) : addresses();
        boolean away = false;
        for (String a : mine) away |= a.startsWith("100.");
        return new JSONObject().put("role", role()).put("linked", linked()).put("peers", peers().length()).put("code", coding ? code : JSONObject.NULL)
            .put("addresses", new JSONArray(mine)).put("away", away)
            .put("reachable", lastOk > lastFail).put("error", linkError == null ? JSONObject.NULL : linkError);
    }

    private static List<String> strings(JSONArray a) {
        List<String> out = new ArrayList<>();
        for (int i = 0; a != null && i < a.length(); i++) out.add(a.optString(i));
        return out;
    }

    // -------------------------------------------------------------- adresses
    /** Adresses de ce téléphone : Wi-Fi (ou câble), et réseau privé Tailscale (100.64 à 100.127) s'il est installé. */
    List<String> addresses() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                String name = n.getName().toLowerCase(Locale.ROOT);
                boolean lan = name.startsWith("wlan") || name.startsWith("eth") || name.startsWith("en"), vpn = name.startsWith("tun") || name.startsWith("tailscale");
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address)) continue;
                    byte[] b = a.getAddress();
                    boolean tail = (b[0] & 0xff) == 100 && (b[1] & 0xc0) == 64;
                    if (lan && a.isSiteLocalAddress()) out.add(0, a.getHostAddress() + ":" + port);
                    else if (vpn && tail) out.add(a.getHostAddress() + ":" + port);
                }
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    /** Toutes les adresses voisines sur le Wi-Fi (même box). */
    private List<String> neighbours() {
        List<String> out = new ArrayList<>();
        for (String a : addresses()) {
            if (a.startsWith("100.")) continue;
            String base = a.substring(0, a.lastIndexOf('.') + 1), self = a.substring(0, a.indexOf(':'));
            for (int i = 1; i < 255; i++) if (remoteApp || !(base + i).equals(self)) out.add(base + i + ":" + Api.PORT);
        }
        return out;
    }

    // ------------------------------------------------- téléphone de la maison
    /** Affiche un code à taper sur l'autre téléphone (valable 10 min). */
    synchronized JSONObject newCode() throws Exception {
        if (remoteApp) throw new IllegalArgumentException("Le code s'affiche dans l'appli Poêle Maison");
        if (code == null || System.currentTimeMillis() >= codeUntil) {
            code = String.format(Locale.ROOT, "%06d", new SecureRandom().nextInt(1_000_000));
            pair = newPair();
            failures = 0;
            codeUntil = System.currentTimeMillis() + CODE_MS;
        }
        return state();
    }

    synchronized void cancelCode() {
        code = null;
        pair = null;
    }

    private boolean configured() {
        return pilot() && !engine.needsSetup;
    }

    /** Présentation aux autres téléphones ; null si celui-ci n'attend personne. */
    synchronized JSONObject hello() throws JSONException {
        boolean coding = code != null && System.currentTimeMillis() < codeUntil;
        if (!coding && peers().length() == 0) return null;
        JSONObject o = new JSONObject().put("app", "monpoele").put("id", id());
        if (coding) o.put("pub", b64(pair.getPublic().getEncoded())).put("configured", configured());
        return o;
    }

    synchronized JSONObject pair(JSONObject body) throws Exception {
        if (code == null || System.currentTimeMillis() >= codeUntil) throw new IllegalArgumentException("Code expiré : affichez-en un nouveau");
        byte[] key;
        JSONObject in;
        try {
            key = sharedKey(pair, body.getString("pub"), code);
            in = open(key, "pair", body.getString("box"));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            if (++failures >= MAX_FAILURES) cancelCode();
            throw new IllegalArgumentException("Code incorrect : recopiez celui affiché sur l'autre téléphone");
        }
        cancelCode();
        pending.put(in.getString("id"), new JSONObject().put("key", b64(key)).put("data", in.opt("data")));
        return new JSONObject().put("box", seal(key, "paired", new JSONObject().put("addresses", new JSONArray(addresses()))));
    }

    /** Premier message de l'autre téléphone. Pour un déménagement, l'ancien a lâché le poêle : celui-ci prend la main. */
    private void activate(String peer) throws Exception {
        JSONObject p, data;
        synchronized (this) {
            p = pending.remove(peer);
            if (p == null) return;
            data = p.optJSONObject("data");
            if (data == null) {
                save(copy().put("peers", new JSONObject(peers().toString()).put(peer, p.getString("key"))));
                return;
            }
            movers.put(peer, p.getString("key"));
        }
        engine.halt();
        restore(data);
        // les télécommandes déjà reliées suivent : elles retrouveront ce téléphone par son identifiant
        JSONObject old = new JSONObject(data.optString("duo", "{}"));
        save(new JSONObject().put("id", old.optString("id", random(9))).put("peers", old.optJSONObject("peers") == null ? new JSONObject() : old.getJSONObject("peers")));
        engine.configure();
    }

    JSONObject tunnel(JSONObject body, Handler handler) throws Exception {
        String peer = body.optString("id"), key;
        synchronized (this) {
            JSONObject p = pending.get(peer);
            key = p != null ? p.getString("key") : movers.containsKey(peer) ? movers.get(peer) : peers().optString(peer);
        }
        if (key.isEmpty()) throw new SecurityException("Téléphone non associé");
        byte[] k = unb64(key);
        JSONObject in;
        try {
            in = open(k, "req", body.optString("box"));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new SecurityException("Téléphone non associé");
        }
        if (!session.equals(in.optString("s"))) return new JSONObject().put("session", session); // à renvoyer avec le bon numéro
        long n = in.getLong("n");
        synchronized (seen) {
            TreeSet<Long> s = seen.computeIfAbsent(peer, x -> new TreeSet<>());
            if (s.contains(n) || s.size() >= WINDOW && n < s.first()) throw new SecurityException("Message déjà reçu");
            s.add(n);
            if (s.size() > WINDOW) s.pollFirst();
        }
        activate(peer);
        JSONObject b = in.optJSONObject("body"), q = in.optJSONObject("query");
        String method = in.getString("method"), path = in.getString("path");
        Reply r = !ALLOWED.contains(method + " " + path)
            ? new Reply(403, new JSONObject().put("detail", "Ce réglage se change dans l'appli Poêle Maison").toString())
            : handler.handle(method, path, q == null ? new JSONObject() : q, b == null ? new JSONObject() : b);
        return new JSONObject().put("box", seal(k, "res" + n, new JSONObject().put("code", r.code).put("body", r.body)
            .put("addresses", new JSONArray(addresses()))));
    }

    synchronized void forgetPeers() {
        JSONObject c = copy();
        c.remove("peers");
        save(c);
    }

    private JSONObject snapshot() throws JSONException {
        JSONObject o = new JSONObject();
        for (String n : DATA) {
            String v = store.read(n);
            if (v != null) o.put(n, v);
        }
        return o.put("duo", new JSONObject().put("id", id()).put("peers", peers()).toString());
    }

    private void restore(JSONObject data) {
        for (String n : DATA) {
            if (data.has(n)) store.save(n, data.optString(n));
            else store.delete(n);
        }
    }

    // ----------------------------------------- télécommande, et déménagement
    private static JSONObject http(String address, String path, JSONObject body, int connectMs, int readMs) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL("http://" + address + path).openConnection(Proxy.NO_PROXY);
        try {
            c.setConnectTimeout(connectMs);
            c.setReadTimeout(readMs);
            c.setInstanceFollowRedirects(false);
            if (body != null) {
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int code = c.getResponseCode();
            InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
            String text = in == null ? "" : new String(read(in), StandardCharsets.UTF_8);
            try {
                return new JSONObject(text).put("_code", code);
            } catch (JSONException e) {
                throw new IOException("Réponse inattendue");
            }
        } finally {
            c.disconnect();
        }
    }

    /** Interroge toutes les adresses en même temps ; renvoie la première qui convient ({address, …}) ou null. */
    static JSONObject firstHello(Collection<String> candidates, String homeId, int connectMs) {
        if (candidates.isEmpty()) return null;
        ExecutorService pool = Executors.newFixedThreadPool(Math.min(64, candidates.size()));
        try {
            List<Callable<JSONObject>> jobs = new ArrayList<>();
            for (String a : candidates) {
                jobs.add(() -> {
                    JSONObject h = http(a, "/api/duo/hello", null, connectMs, 4000);
                    boolean ok = "monpoele".equals(h.optString("app")) && (homeId == null ? h.has("pub") : homeId.equals(h.optString("id")));
                    if (!ok) throw new IOException("Autre appareil");
                    return h.put("address", a);
                });
            }
            return pool.invokeAny(jobs, 15, TimeUnit.SECONDS);
        } catch (Exception e) {
            return null;
        } finally {
            pool.shutdownNow();
        }
    }

    /** Cherche le téléphone qui affiche un code. manual : adresse tapée à la main (facultatif). */
    private JSONObject findCode(String manual) throws Unreachable {
        String m = manual.trim();
        JSONObject h = firstHello(m.isEmpty() ? neighbours() : Collections.singleton(m.contains(":") ? m : m + ":" + Api.PORT), null, 1500);
        if (h == null) {
            throw new Unreachable("Téléphone de la maison introuvable. Les deux téléphones doivent être sur le même Wi-Fi, "
                + "avec le code affiché à l'écran dans Poêle Maison.");
        }
        return h;
    }

    private static String clean(String typed) {
        String c = typed.replaceAll("\\D", "");
        if (c.length() != 6) throw new IllegalArgumentException("Le code a 6 chiffres");
        return c;
    }

    /** Échange de clés avec le téléphone trouvé ; renvoie {key, addresses}. */
    private JSONObject associate(JSONObject h, String c, String me, JSONObject data) throws Exception {
        KeyPair kp = newPair();
        byte[] key = sharedKey(kp, h.getString("pub"), c);
        JSONObject r = http(h.getString("address"), "/api/duo/pair", new JSONObject().put("pub", b64(kp.getPublic().getEncoded()))
            .put("box", seal(key, "pair", new JSONObject().put("id", me).put("data", data))), 3000, 30_000);
        if (r.getInt("_code") != 200) throw new IllegalArgumentException(r.optString("detail", "Association refusée"));
        return open(key, "paired", r.getString("box")).put("key", b64(key));
    }

    /** Télécommande : se relie à « Poêle Maison ». */
    JSONObject link(String typed, String manual) throws Exception {
        if (!remoteApp) throw new IllegalArgumentException("À faire dans l'appli Mon Poêle");
        String c = clean(typed);
        JSONObject h = findCode(manual);
        if (!h.getBoolean("configured")) throw new IllegalArgumentException("Terminez d'abord l'installation de Poêle Maison sur l'autre téléphone");
        JSONObject a;
        try {
            a = associate(h, c, id(), null);
        } catch (IOException e) {
            throw new Unreachable("Le téléphone de la maison n'a pas répondu, recommencez");
        }
        address = h.getString("address");
        lastOk = System.currentTimeMillis();
        lastFail = 0;
        homeSession = "";
        save(copy().put("key", a.getString("key")).put("home", h.getString("id")).put("addresses", merge(address, a.getJSONArray("addresses"))));
        call("GET", "/api/duo/digest", null, null); // confirme l'association
        engine.requestRefresh();
        return state();
    }

    void unlink() {
        JSONObject c = copy();
        for (String k : new String[]{"key", "home", "addresses"}) c.remove(k);
        save(c);
        address = null;
        linkError = null;
        engine.requestRefresh();
    }

    /** « Poêle Maison » déménage sur un autre téléphone, avec le compte, le programme et ce qu'il a appris. */
    JSONObject move(String typed, String manual, boolean replace) throws Exception {
        String c = clean(typed);
        if (!configured()) throw new IllegalArgumentException("Il n'y a rien à transférer depuis ce téléphone");
        JSONObject h = findCode(manual);
        if (h.getBoolean("configured") && !replace) return state().put("question", true);
        engine.halt(); // jamais deux pilotes : on lâche le poêle avant de passer la main
        String me = random(9);
        byte[] key;
        try {
            key = unb64(associate(h, c, me, snapshot()).getString("key"));
        } catch (Exception e) {
            engine.configure();
            if (e instanceof IOException) throw new Unreachable("L'autre téléphone n'a pas répondu, recommencez");
            throw e;
        }
        save(new JSONObject().put("role", STANDBY));
        engine.onUpdate.run();
        for (int i = 0; i < 3; i++) {
            try {
                exchange(h.getString("address"), me, key, "GET", "/api/duo/digest", null, null);
                return state();
            } catch (IOException e) {
                Thread.sleep(1000);
            }
        }
        throw new Unreachable("Transfert incertain : regardez l'autre téléphone. S'il n'affiche pas votre poêle, touchez « Piloter avec ce téléphone ».");
    }

    /** Ce téléphone, en veille après un déménagement, reprend le poêle. */
    void resume() {
        save(new JSONObject());
        engine.configure();
    }

    private static JSONArray merge(String first, JSONArray list) {
        LinkedHashSet<String> all = new LinkedHashSet<>();
        all.add(first);
        all.addAll(strings(list));
        return new JSONArray(all);
    }

    private String reach() throws Exception {
        long now = System.currentTimeMillis();
        String a = address;
        if (a != null && now - lastOk < FRESH_MS) return a;
        if (now - lastFail < FAIL_PAUSE_MS) throw linkError != null ? new Unreachable(linkError) : unreachable();
        JSONObject c = copy();
        String home = c.optString("home");
        JSONObject h = firstHello(strings(c.optJSONArray("addresses")), home, 3000);
        if (h == null && now - lastScan > SCAN_EVERY_MS) {
            lastScan = now; // la box a peut-être changé son adresse
            h = firstHello(neighbours(), home, 1500);
        }
        if (h == null) {
            lastFail = System.currentTimeMillis();
            throw unreachable();
        }
        address = h.getString("address");
        return address;
    }

    private Unreachable unreachable() {
        boolean away = false;
        for (String a : strings(copy().optJSONArray("addresses"))) away |= a.startsWith("100.");
        linkError = "Le téléphone de la maison ne répond pas. Vérifiez qu'il est allumé et connecté au Wi-Fi."
            + (away ? " Si vous êtes dehors, Tailscale doit être activé sur les deux téléphones."
            : " Si vous êtes dehors, c'est normal : il faut Tailscale sur les deux téléphones (onglet Liaison).");
        return new Unreachable(linkError);
    }

    private synchronized long next() {
        counter = Math.max(counter + 1, System.currentTimeMillis());
        return counter;
    }

    private static final class Refused extends IOException {
        Refused() {
            super("Téléphone non associé");
        }
    }

    /** Un aller-retour chiffré. Jamais renvoyé s'il a pu être reçu (pas de double ordre). */
    private JSONObject exchange(String a, String me, byte[] key, String method, String path, JSONObject query, JSONObject body) throws Exception {
        for (int i = 0; i < 2; i++) {
            long n = next();
            JSONObject req = new JSONObject().put("s", homeSession).put("n", n).put("method", method).put("path", path).put("query", query).put("body", body);
            JSONObject r = http(a, "/api/duo/tunnel", new JSONObject().put("id", me).put("box", seal(key, "req", req)), 3000, 60_000);
            if (r.getInt("_code") == 403) throw new Refused();
            if (r.has("session")) {
                homeSession = r.getString("session");
                continue;
            }
            if (!r.has("box")) throw new IOException("Réponse inattendue");
            return open(key, "res" + n, r.getString("box"));
        }
        throw new IOException("Réponse inattendue");
    }

    /** Transmet une demande au téléphone de la maison. */
    Reply call(String method, String path, JSONObject query, JSONObject body) throws Exception {
        if (!linked()) throw new Unreachable("Reliez d'abord ce téléphone à celui de la maison");
        JSONObject c = copy();
        String a = reach();
        JSONObject res;
        try {
            res = exchange(a, c.getString("id"), unb64(c.getString("key")), method, path, query, body);
        } catch (IOException e) {
            lastFail = System.currentTimeMillis();
            address = null;
            if (!(e instanceof Refused)) throw unreachable();
            linkError = "Le téléphone de la maison ne reconnaît plus celui-ci : reliez-les à nouveau (onglet Liaison).";
            throw new Unreachable(linkError);
        }
        lastOk = System.currentTimeMillis();
        linkError = null;
        JSONArray list = merge(a, res.getJSONArray("addresses"));
        if (linked() && !new TreeSet<>(strings(list)).equals(new TreeSet<>(strings(c.optJSONArray("addresses"))))) save(copy().put("addresses", list));
        return new Reply(res.getInt("code"), res.getString("body"));
    }
}
