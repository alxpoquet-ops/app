"""Serveur web de l'application « Mon Poêle »."""

from __future__ import annotations

import asyncio
import contextlib
import copy
import hashlib
import hmac
import logging
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import automation as A
from .agua import AguaCloud, AguaError
from .demo import DemoStove
from .automation import Automation
from .stove import StoveService, WriteLimitError
from .shelly import ShellyCloud, ShellyError, shelly_loop
from .store import Store
from .thermometer import Thermometer, ble_discover, ble_listen

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(message)s")
_LOGGER = logging.getLogger("poele")

STATIC = Path(__file__).parent / "static"


class Login(BaseModel):
    password: str


class Absence(BaseModel):
    on: bool


class Power(BaseModel):
    on: bool
    now: bool = False


class Feedback(BaseModel):
    kind: str


class AlarmReset(BaseModel):
    relight: bool = False


class Dosage(BaseModel):
    key: str
    value: float


class Value(BaseModel):
    value: float


class Config:
    def __init__(self):
        self.email = os.getenv("STOVE_EMAIL", "").strip()
        self.password = os.getenv("STOVE_PASSWORD", "")
        self.brand = os.getenv("STOVE_BRAND", "easyconnectplus").strip().lower()
        self.device = os.getenv("STOVE_DEVICE", "").strip() or None
        self.demo = os.getenv("DEMO", "").lower() in ("1", "true", "oui", "yes") or not self.email
        self.poll = int(os.getenv("POLL_INTERVAL", "60"))
        self.eeprom_limit = int(os.getenv("EEPROM_DAILY_LIMIT", "30"))
        self.app_password = os.getenv("APP_PASSWORD", "")
        self.data_dir = os.getenv("DATA_DIR", "data")
        self.bluetooth = os.getenv("BLUETOOTH", "1").lower() not in ("0", "false", "non", "no")


def create_app(config: Config | None = None, backend=None) -> FastAPI:
    config = config or Config()
    store = Store(config.data_dir)
    if backend is None:
        if config.demo:
            backend = DemoStove()
        else:
            backend = AguaCloud(config.email, config.password, store.app_id(), config.brand)
    stove = StoveService(backend, store, poll_interval=config.poll,
                         eeprom_daily_limit=config.eeprom_limit, device_name=config.device)
    thermometer = Thermometer()
    automation = Automation(stove, thermometer, store)
    shelly = ShellyCloud(store, thermometer)
    thermo_token = store.secret("thermometer_token")
    session_key = store.secret("session_key")
    session_value = hmac.new(session_key.encode(), config.app_password.encode(), hashlib.sha256).hexdigest()

    @contextlib.asynccontextmanager
    async def lifespan(app):
        tasks = [asyncio.create_task(stove.run())]
        if config.bluetooth:
            tasks.append(asyncio.create_task(
                ble_listen(thermometer, lambda: automation.therm.get("enabled") and automation.therm.get("ble_mac"))))
        if config.demo:
            tasks.append(asyncio.create_task(_demo_thermometer(stove, thermometer)))
        tasks.append(asyncio.create_task(_outdoor_loop(automation)))
        tasks.append(asyncio.create_task(shelly_loop(shelly)))
        yield
        for task in tasks:
            task.cancel()
        await backend.close()

    app = FastAPI(title="Mon Poêle", lifespan=lifespan)
    app.state.stove, app.state.automation, app.state.thermometer = stove, automation, thermometer

    # ---------------------------------------------------------- sécurité
    def authenticated(request: Request) -> bool:
        if not config.app_password:
            return True
        return hmac.compare_digest(request.cookies.get("poele_session", ""), session_value)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        path = request.url.path
        public = path in ("/api/login", "/api/session") or path.startswith("/api/thermometre/push")
        if path.startswith("/api/") and not public and not authenticated(request):
            return JSONResponse({"detail": "Mot de passe requis"}, status_code=401)
        return await call_next(request)

    @app.get("/api/session")
    async def session(request: Request):
        return {"auth_required": bool(config.app_password), "authenticated": authenticated(request),
                "demo": config.demo, "platform": "server", "needs_setup": False}

    @app.post("/api/login")
    async def login(body: Login):
        if not config.app_password or not hmac.compare_digest(body.password, config.app_password):
            await asyncio.sleep(1)
            raise HTTPException(401, "Mot de passe incorrect")
        response = JSONResponse({"ok": True})
        response.set_cookie("poele_session", session_value, max_age=365 * 86400, httponly=True, samesite="lax")
        return response

    # ------------------------------------------------------------ actions
    async def run(action):
        try:
            return await action
        except WriteLimitError as err:
            raise HTTPException(429, str(err)) from err
        except ValueError as err:
            raise HTTPException(400, str(err)) from err
        except AguaError as err:
            raise HTTPException(502, str(err)) from err

    def full_state():
        return {"stove": {**stove.state(), "dosage": stove.dosage_registers(), "air": stove.air_registers()}, "automation": automation.state(),
                "efficiency": automation.efficiency_state(), "shelly": shelly.state(), "demo": config.demo}

    @app.get("/api/state")
    async def state():
        stove.mark_live()  # appli ouverte : lectures plus fréquentes
        return full_state()

    @app.post("/api/power")
    async def power(body: Power):
        await run(automation.user_power(body.on, now=body.now))
        return full_state()

    @app.post("/api/alarm/reset")
    async def alarm_reset(body: AlarmReset | None = None):
        await run(automation.user_reset_alarm(relight=bool(body and body.relight)))
        return full_state()

    @app.post("/api/combustion/feedback")
    async def combustion_feedback(body: Feedback):
        try:
            text = automation.combustion.feedback(body.kind)
        except ValueError as err:
            raise HTTPException(400, str(err)) from err
        stove.request_refresh()
        return {**full_state(), "message": text}

    @app.post("/api/purge")
    async def purge_now():
        await run(automation.combustion.start_purge(automation.goal(), manual=True))
        return full_state()

    @app.post("/api/dosage")
    async def dosage(body: Dosage):
        reg = next((d for d in stove.dosage_registers() + stove.air_registers() if d["key"] == body.key), None)
        if reg is None:
            raise HTTPException(400, "Réglage de dosage inconnu pour ce poêle")
        value = body.value
        if reg["min"] is not None:
            value = max(float(reg["min"]), value)
        if reg["max"] is not None:
            value = min(float(reg["max"]), value)   # jamais hors des limites prévues par le fabricant
        await run(stove.write({body.key: value}))
        automation.combustion.user_set(body.key, value)
        return full_state()

    @app.post("/api/target")
    async def target(body: Value):
        await run(automation.user_set_target(body.value))
        return full_state()

    @app.post("/api/power-level")
    async def power_level(body: Value):
        await run(automation.user_power_level(int(body.value)))
        return full_state()

    @app.post("/api/wifi/check")
    async def wifi_check():
        """Bouton « Vérifier la connexion » de l'assistant Wi-Fi."""
        await run(stove.check_online(force=True))
        try:
            await stove.refresh()
        except AguaError as err:
            stove.error = str(err)
        return full_state()

    @app.post("/api/efficiency/cleaned")
    async def cleaned():
        automation.mark_cleaned()
        return full_state()

    @app.post("/api/refresh")
    async def refresh():
        await run(stove.refresh())
        return full_state()

    @app.post("/api/absence")
    async def absence(body: Absence):
        automation.user_absence(body.on)
        return full_state()

    @app.post("/api/override/cancel")
    async def cancel_override():
        automation.cancel_override()
        return full_state()

    @app.get("/api/settings")
    async def get_settings():
        return automation.settings

    @app.put("/api/settings")
    async def put_settings(body: dict):
        settings = copy.deepcopy(automation.settings)  # rien n'est modifié si un réglage est refusé
        try:
            if "program" in body:
                settings["program"] = A.validate_program(body["program"])
            if "thermometer" in body:
                t = body["thermometer"]
                settings["thermometer"] = {
                    "enabled": bool(t.get("enabled")),
                    "mode": "onoff" if t.get("mode") == "onoff" else "offset",
                    "hysteresis": max(0.1, min(3.0, float(t.get("hysteresis", 0.5)))),
                    "min_on_minutes": max(0, int(t.get("min_on_minutes", 45))),
                    "min_off_minutes": max(0, int(t.get("min_off_minutes", 30))),
                    "max_age_minutes": max(5, int(t.get("max_age_minutes", 30))),
                    "ble_mac": str(t.get("ble_mac", "")).strip().upper(),
                    "name": str(t.get("name", "Thermomètre"))[:40],
                }
            if "economy" in body:
                settings["economy"] = validate_economy(body["economy"])
        except (KeyError, TypeError, ValueError) as err:
            raise HTTPException(400, f"Réglage invalide : {err}") from err
        city_changed = settings["economy"]["city"] != (automation.efficiency.outdoor or {}).get("city", "")
        automation.update_settings(settings)
        if city_changed:
            asyncio.create_task(_refresh_outdoor(automation))
        return automation.settings

    @app.get("/api/history")
    async def history():
        return automation.history_view()

    @app.get("/api/journal")
    async def journal():
        return automation.journal

    @app.get("/api/registers")
    async def registers():
        return stove.all_registers()

    @app.get("/api/parameters")
    async def parameters():
        return stove.parameters(automation.eco.get("combustion_auto", True))

    # -------------------------------------------------------- thermomètre
    @app.api_route("/api/thermometre/push", methods=["GET", "POST"])
    async def thermometer_push(request: Request):
        params = dict(request.query_params)
        if request.method == "POST":
            with contextlib.suppress(Exception):
                params.update(await request.json())
        token = str(params.get("token") or request.headers.get("x-token") or "")
        if not (hmac.compare_digest(token, thermo_token) or authenticated(request) and token == ""):
            raise HTTPException(403, "Jeton invalide")
        temp = params.get("temperature", params.get("temp", params.get("t")))
        if temp is None:
            raise HTTPException(400, "Paramètre « temperature » manquant")
        hum = params.get("humidity", params.get("hum", params.get("h")))
        bat = params.get("battery", params.get("bat"))
        try:
            thermometer.update(temp, hum, bat, source=str(params.get("source", "http"))[:20])
        except ValueError as err:
            raise HTTPException(400, str(err)) from err
        return {"ok": True, "temperature": thermometer.temperature}

    @app.get("/api/thermometre")
    async def thermometer_info(request: Request):
        base = str(request.base_url).rstrip("/")
        return {
            **thermometer.state(),
            "shelly": shelly.state(),
            "token": thermo_token,
            "push_url": f"{base}/api/thermometre/push?token={thermo_token}&temperature=",
        }

    @app.put("/api/shelly")
    async def shelly_setup(body: dict):
        """Compte Shelly : {server, key} pour connecter, {device} pour choisir, {forget} pour oublier."""
        sensors = []
        try:
            if body.get("forget"):
                shelly.forget()
            elif body.get("device"):
                shelly.select(body["device"])
                await shelly.poll()
            else:
                sensors = await shelly.connect(body.get("server", ""), body.get("key", ""))
        except ValueError as err:
            raise HTTPException(400, str(err)) from err
        except ShellyError as err:
            raise HTTPException(502, str(err)) from err
        if shelly.active and not automation.therm.get("enabled"):
            settings = copy.deepcopy(automation.settings)
            settings["thermometer"]["enabled"] = True
            automation.update_settings(settings)
        stove.request_refresh()
        return {**shelly.state(), "sensors": [{k: v for k, v in s.items() if k not in ("mark", "updated")} for s in sensors],
                "settings": automation.settings}

    @app.get("/api/thermometre/scan")
    async def thermometer_scan():
        try:
            return await ble_discover()
        except Exception as err:  # noqa: BLE001
            raise HTTPException(503, f"Recherche Bluetooth impossible : {err}") from err

    # ----------------------------------------------------------- fichiers
    app.mount("/static", StaticFiles(directory=STATIC), name="static")

    @app.get("/")
    async def index():
        return FileResponse(STATIC / "index.html")

    @app.get("/sw.js")
    async def service_worker():
        return FileResponse(STATIC / "sw.js", media_type="application/javascript")

    @app.get("/manifest.webmanifest")
    async def manifest():
        return FileResponse(STATIC / "manifest.webmanifest", media_type="application/manifest+json")

    return app


def _clamp(value, lo, hi):
    return max(lo, min(hi, float(value)))


def validate_economy(e: dict) -> dict:
    kg_min = _clamp(e.get("kg_per_hour_min", 0.6), 0.1, 3)
    return {
        "auto_power": bool(e.get("auto_power", True)),
        "anticipate": bool(e.get("anticipate", True)),
        "preheat_minutes": int(_clamp(e.get("preheat_minutes", 90), 0, 360)),
        "min_pause_minutes": int(_clamp(e.get("min_pause_minutes", 60), 0, 240)),
        "pause_drop": _clamp(e.get("pause_drop", 2), 0, 6),
        "kg_per_hour_min": kg_min,
        "kg_per_hour_max": _clamp(e.get("kg_per_hour_max", 2.0), kg_min, 5),
        "bag_price": _clamp(e.get("bag_price", 7), 0, 50),
        "bag_kg": _clamp(e.get("bag_kg", 15), 5, 30),
        "flue_alert": _clamp(e.get("flue_alert", 15), 5, 60),
        "clean_shutdown": bool(e.get("clean_shutdown", True)),
        "burnout_minutes": int(_clamp(e.get("burnout_minutes", 15), 0, 45)),
        "mild_cycle": bool(e.get("mild_cycle", True)),
        "mild_overshoot": _clamp(e.get("mild_overshoot", 0.5), 0.3, 3),
        "mild_minutes": int(_clamp(e.get("mild_minutes", 30), 5, 120)),
        "boost_air": bool(e.get("boost_air", True)),
        "purge": bool(e.get("purge", True)),
        "purge_hours": _clamp(e.get("purge_hours", 2), 1, 8),
        "purge_minutes": int(_clamp(e.get("purge_minutes", 15), 5, 30)),
        "combustion_auto": bool(e.get("combustion_auto", True)),
        "fast_heat": bool(e.get("fast_heat", False)),
        "city": str(e.get("city", "")).strip()[:60],
    }


async def _refresh_outdoor(automation):
    import httpx

    async with httpx.AsyncClient(timeout=15) as client:
        await automation.update_outdoor(client)


async def _outdoor_loop(automation):
    """Température extérieure toutes les 30 minutes, si une ville est indiquée."""
    while True:
        if automation.eco.get("city"):
            await _refresh_outdoor(automation)
        await asyncio.sleep(30 * 60)


async def _demo_thermometer(stove, thermometer):
    """En démo, un faux thermomètre placé loin du poêle (1,5 °C plus frais)."""
    while True:
        room = stove.room_temp()
        if room is not None:
            thermometer.update(room - 1.5, 48, 90, source="démo")
        await asyncio.sleep(60)

