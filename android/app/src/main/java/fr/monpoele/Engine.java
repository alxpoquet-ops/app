package fr.monpoele;

import android.content.Context;

import org.json.JSONObject;

/** Cœur de l'appli : poêle, automatismes, thermomètre ; tourne dans le service en arrière-plan. */
final class Engine {
    static final int POLL_MS = 60_000;
    static final int LIVE_POLL_MS = 30_000; // quand l'appli est ouverte
    private volatile long liveUntil;
    static final int EEPROM_DAILY_LIMIT = 30;

    private static Engine instance;

    final Context ctx;
    final Store store;
    final Thermometer thermometer = new Thermometer();
    final Ble ble;
    final ShellyCloud shelly;
    volatile Stove stove;
    volatile Automation automation;
    volatile boolean demo;
    volatile boolean needsSetup;
    Runnable onUpdate = () -> { };

    private final Object wake = new Object();
    private boolean wakeFlag;
    private int generation;
    private long lastDemoThermo;
    private volatile long lastOutdoor;

    static synchronized Engine get(Context ctx) {
        if (instance == null) instance = new Engine(ctx.getApplicationContext());
        return instance;
    }

    private Engine(Context ctx) {
        this(ctx, new Store(ctx.getFilesDir()));
    }

    /** ctx peut être null (tests) : pas de Bluetooth. */
    Engine(Context ctx, Store store) {
        this.ctx = ctx;
        this.store = store;
        this.ble = ctx == null ? null : new Ble(ctx, thermometer);
        this.shelly = new ShellyCloud(store, thermometer);
        configure();
    }

    JSONObject account() {
        return store.object("account");
    }

    /** (Re)crée le poêle selon le compte enregistré, puis lance la boucle de lecture. */
    synchronized void configure() {
        JSONObject acc = account();
        String email = acc.optString("email", "").trim();
        needsSetup = email.isEmpty() && !acc.optBoolean("demo", false);
        demo = email.isEmpty() || acc.optBoolean("demo", false);
        Backend backend;
        try {
            backend = demo ? new DemoStove()
                : new AguaCloud(email, acc.optString("password", ""), store.secret("app_id", true), acc.optString("brand", "easyconnectplus"));
        } catch (Backend.StoveException e) {
            backend = new DemoStove();
            demo = true;
        }
        Stove s = new Stove(backend, store, EEPROM_DAILY_LIMIT, acc.optString("device", ""));
        s.refreshRequester = this::requestRefresh;
        Automation a = new Automation(s, thermometer, store);
        a.onAction = () -> onUpdate.run();
        stove = s;
        automation = a;
        final int gen = ++generation;
        Thread t = new Thread(() -> loop(gen, s), "poele-boucle");
        t.setDaemon(true);
        t.start();
        requestRefresh();
    }

    /** Relire la météo au prochain tour (ville modifiée). */
    void outdoorDue() {
        lastOutdoor = 0;
    }

    /** L'appli est ouverte : lecture toutes les 30 s pendant 90 s. */
    void markLive() {
        long now = System.currentTimeMillis();
        liveUntil = now + 90_000;
        Stove s = stove;
        if (s != null && s.updatedAt != 0 && now - s.updatedAt >= LIVE_POLL_MS) requestRefresh();
    }

    void requestRefresh() {
        synchronized (wake) {
            wakeFlag = true;
            wake.notifyAll();
        }
    }

    private boolean current(int gen) {
        synchronized (this) {
            return gen == generation;
        }
    }

    private void loop(int gen, Stove s) {
        long delay = 5000;
        while (current(gen)) {
            try {
                if (ble != null) ble.follow(automation.therm().optBoolean("enabled") ? automation.therm().optString("ble_mac") : "");
                if (demo && System.currentTimeMillis() - lastDemoThermo > 60_000 && s.roomTemp() != null) {
                    thermometer.update(s.roomTemp() - 1.5, 48.0, 90.0, "démo");
                    lastDemoThermo = System.currentTimeMillis();
                }
                shelly.poll(System.currentTimeMillis());
                if (System.currentTimeMillis() - lastOutdoor > 30 * 60_000) {
                    lastOutdoor = System.currentTimeMillis();
                    String city = automation.eco().optString("city", "");
                    if (ctx != null || city.isEmpty()) automation.efficiency.updateOutdoor(city);
                }
                s.refresh();
                delay = System.currentTimeMillis() < liveUntil ? LIVE_POLL_MS : POLL_MS;
            } catch (Exception e) {
                s.error = e.getMessage();
                delay = Math.min(Math.max(delay * 2, 30_000), 300_000);
            }
            onUpdate.run();
            synchronized (wake) {
                if (!wakeFlag) {
                    try {
                        wake.wait(delay);
                    } catch (InterruptedException ignored) {
                        return;
                    }
                }
                wakeFlag = false;
            }
        }
    }

    /** Texte court pour la notification permanente. */
    String summary() {
        Stove s = stove;
        if (s == null || s.updatedAt == 0) return s != null && s.error != null ? "⚠️ " + s.error : "Connexion au poêle…";
        StringBuilder b = new StringBuilder();
        try {
            Object label = s.state().getJSONObject("status").opt("label");
            b.append(label == null || label == JSONObject.NULL ? "?" : label.toString());
        } catch (Exception e) {
            b.append("?");
        }
        Double ext = automation.externalTemp();
        Double room = ext != null ? ext : s.roomTemp();
        b.append(" · pièce ").append(Num.fr(room)).append(" °C");
        try {
            JSONObject g = automation.goal(java.time.LocalDateTime.now());
            if (!Boolean.FALSE.equals(Automation.goalOn(g)) && Num.opt(g, "temp") != null) {
                b.append(" · objectif ").append(Num.fr(Num.opt(g, "temp"))).append(" °C");
            }
        } catch (Exception ignored) {
        }
        return b.toString();
    }
}
