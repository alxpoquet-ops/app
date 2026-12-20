"""Service poêle : lecture périodique, état lisible et commandes."""

from __future__ import annotations

import asyncio
import datetime as dt
import logging
import time

from . import registers as R
from .agua import AguaAuthError, AguaError

_LOGGER = logging.getLogger(__name__)
LIVE_POLL = 30  # secondes entre deux lectures quand l'appli est ouverte
WRITE_TRIES = 3          # un ordre qui échoue (réseau, cloud) est renvoyé jusqu'à 3 fois
WRITE_RETRY_DELAY = 4    # secondes (×1, ×2) entre deux essais

STATUS_OFF = {"OFF", "FINAL CLEANING", "CLEANING FINAL", "FINAL CLEAN", "STOP", "SHUT OFF", "0", "6"}
STATUS_IDLE = {"ECO STOP", "STANDBY", "STAND BY", "STAND-BY", "7"}
STATUS_ALARM = {"ALARM", "ALLARM", "MEMORY ALARM", "ALARM MEMORY", "ALARM MEM.", "MEM.ALM",
                "MEM. ALARM", "MEM-ALARM", "M. ALLARM", "8", "9"}
STATUS_STARTING = {"IGNITION", "AWAITING FLAME", "STARTING", "PRELOAD", "PREHEATING", "CHECK UP",
                   "IGNITION FAILED", "1", "2", "3"}
STATUS_CLEANING = {"CLEANING", "BRAZIER CLEANING", "5"}

ROOM_GET = ["temp_air_get", "temp_air2_get", "temp_air_palm_get", "temp_air_palm2_get"]
ROOM_SET = ["temp_air_set", "temp_air2_set", "temp_air_palm_set"]
EXTRA_SENSORS = [
    ("temp_gas_flue_get", "Fumées", "°C"),
    ("real_power_get", "Puissance réelle", ""),
    ("temp_water_get", "Eau", "°C"),
    ("pres_h2o_get", "Pression eau", "bar"),
    ("pellet_level_get", "Niveau pellets", ""),
    ("giri_estrattore_get", "Extracteur", "tr/min"),
    ("ore_lavoro_tot_get", "Heures de fonctionnement", "h"),
]


class WriteLimitError(Exception):
    pass


class StoveService:
    def __init__(self, backend, store, language="FRE", poll_interval=60, eeprom_daily_limit=30,
                 device_name: str | None = None):
        self.backend = backend
        self.store = store
        self.language = language
        self.poll_interval = poll_interval
        self.eeprom_daily_limit = eeprom_daily_limit
        self.device_name = device_name
        self.device = None
        self.all_devices = []
        self.values: dict = {}
        self.updated_at: float | None = None
        self.error: str | None = None
        self.lock = asyncio.Lock()
        self.listeners = []  # fonctions appelées après chaque lecture
        self._wake = asyncio.Event()
        self.offline = False             # le poêle ne répond plus au cloud (Wi-Fi coupé ?)
        self.last_ok: float | None = None
        self._online_checked = 0.0
        self._on_since: float | None = None
        self._off_since: float | None = time.time()

    # --------------------------------------------------------------- cycle
    async def connect(self):
        async with self.lock:
            self.all_devices = await self.backend.devices()
        if not self.all_devices:
            raise AguaError("Aucun poêle trouvé sur ce compte")
        self.device = next(
            (d for d in self.all_devices if self.device_name and d.name.lower() == self.device_name.lower()),
            self.all_devices[0],
        )

    async def refresh(self):
        if self.device is None:
            await self.connect()
        try:
            async with self.lock:
                raw = await self.backend.read(self.device)
        except AguaAuthError:
            raise
        except AguaError:
            await self.check_online()
            if not self.device.online:
                self.offline = True
                raise AguaError("Le poêle est déconnecté du Wi-Fi : le cloud ne le voit plus. "
                                "Réglages → « Reconnecter le poêle au Wi-Fi ».") from None
            raise
        self.device.online, self.offline, self.last_ok = True, False, time.time()
        values = {}
        for key, reg in self.device.registers.items():
            if "offset" in reg:
                values[key] = R.decode(reg, raw.get(int(reg["offset"])))
        was_on = self.is_on() if self.values else None
        self.values = values
        self.updated_at = time.time()
        self.error = None
        now_on = self.is_on()
        if now_on != was_on:
            if now_on:
                self._on_since, self._off_since = time.time(), None
            else:
                self._off_since, self._on_since = time.time(), None
        for listener in list(self.listeners):
            try:
                await listener()
            except Exception:  # une automatisation ne doit pas casser la lecture
                _LOGGER.exception("Erreur dans une automatisation")

    async def check_online(self, force=False):
        """Demande au cloud si le poêle est connecté (au plus toutes les 2 min, sauf si forcé)."""
        if self.device is None or not hasattr(self.backend, "online_status"):
            return
        if not force and time.time() - self._online_checked < 120:
            return
        self._online_checked = time.time()
        try:
            async with self.lock:
                status = await self.backend.online_status()
        except AguaError as err:
            _LOGGER.info("État Wi-Fi du poêle inconnu : %s", err)
            return
        if self.device.id_device in status:
            self.device.online = status[self.device.id_device]
            self.offline = not self.device.online

    def request_refresh(self):
        self._wake.set()

    def mark_live(self):
        """L'appli est ouverte : lecture toutes les 30 s pendant 90 s (sinon toutes les minutes)."""
        now = time.time()
        self.live_until = now + 90
        if self.updated_at and now - self.updated_at >= LIVE_POLL:
            self.request_refresh()

    async def run(self):
        """Boucle de lecture ; ne s'arrête jamais (les erreurs sont affichées)."""
        delay = 2
        while True:
            try:
                await self.refresh()
                delay = self.poll_interval
                if time.time() < getattr(self, "live_until", 0):
                    delay = min(delay, LIVE_POLL)
            except Exception as err:  # noqa: BLE001
                self.error = str(err)
                _LOGGER.warning("Lecture du poêle impossible : %s", err)
                delay = min(max(delay * 2, 30), 300)
            self._wake.clear()
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=delay)
            except asyncio.TimeoutError:
                pass

    # -------------------------------------------------------------- lecture
    def register(self, key):
        return self.device.registers.get(key) if self.device else None

    def find(self, keys, need_value=True):
        for key in keys:
            if key in (self.device.registers if self.device else {}):
                if not need_value or self.values.get(key) is not None:
                    return key
        return None

    def status_eng(self) -> str | None:
        value = self.values.get("status_get")
        if value is None:
            return None
        return str(R.describe(self.register("status_get"), value, "ENG")).strip().upper()

    def phase(self) -> str:
        eng = self.status_eng()
        if eng is None:
            return "unknown"
        if eng in STATUS_ALARM:
            return "alarm"
        if eng in STATUS_OFF or self.values.get("status_get") == 0:
            return "off"
        if eng in STATUS_IDLE:
            return "idle"
        if eng in STATUS_STARTING:
            return "starting"
        if eng in STATUS_CLEANING:
            return "cleaning"
        return "heating"

    def is_on(self) -> bool:
        return self.phase() in ("starting", "heating", "idle", "cleaning")

    def on_duration(self) -> float:
        return time.time() - self._on_since if self._on_since else 0

    def off_duration(self) -> float:
        return time.time() - self._off_since if self._off_since else 0

    def room_temp(self):
        key = self.find(ROOM_GET)
        return self.values.get(key) if key else None

    def target_key(self):
        return self.find(ROOM_SET, need_value=False)

    def target_temp(self):
        key = self.target_key()
        return self.values.get(key) if key else None

    def target_limits(self):
        reg = self.register(self.target_key()) if self.target_key() else None
        if not reg:
            return 5, 35, 1
        return reg.get("set_min", 5), reg.get("set_max", 35), R.step(reg)

    def round_target(self, value: float) -> float:
        lo, hi, step = self.target_limits()
        value = round(float(value) / step) * step
        value = min(max(value, lo), hi)
        return int(value) if float(value).is_integer() else value

    # ------------------------------------------------ autorisations du poêle
    def enabled(self, base: str):
        """Le poêle autorise-t-il la commande `base` (registre `<base>_enable`) ? None si inconnu."""
        reg = self.register(f"{base}_enable")
        if not reg:
            return None
        return R.enable_ok(reg, self.values.get(f"{base}_enable"))

    def can_turn_on(self) -> bool:
        allowed = self.enabled("status_managed_on")
        if allowed is not None:
            return allowed
        eng = self.status_eng() or ""
        return self.phase() == "off" and self.values.get("status_get") != 6 and "CLEAN" not in eng

    def why_not_on(self) -> str:
        """Explication en clair quand le poêle refuse de s'allumer maintenant."""
        phase = self.phase()
        label = R.describe(self.register("status_get"), self.values.get("status_get"), self.language) \
            if self.register("status_get") else None
        if phase == "alarm":
            alarm = self.state_alarm_label()
            return (f"Le poêle est en alarme{f' ({alarm})' if alarm else ''} : il refuse de s'allumer. "
                    "Corrigez la cause (granulés, brasier, porte…), puis réarmez-le.")
        if phase == "idle":
            return "Le poêle est en veille (ECO) : il repartira tout seul quand la pièce refroidira."
        if phase in ("starting", "heating"):
            return "Le poêle est déjà allumé."
        if label and "extinction" in label.lower():
            label = None
        return (f"Le poêle termine son extinction{f' ({label})' if label else ''}. "
                "Il ne peut pas se rallumer avant la fin (souvent 10 à 20 min) : l'appli l'allumera toute seule juste après.")

    def state_alarm_label(self):
        reg = self.register("alarms_get")
        value = self.values.get("alarms_get")
        return R.describe(reg, value, self.language) if reg and value else None

    def alarm_info(self) -> dict | None:
        """Alarme en cours, expliquée : type, conseils, réarmement à distance possible ou non."""
        reg, value = self.register("alarms_get"), self.values.get("alarms_get")
        if not value and self.phase() != "alarm":
            return None
        label = self.state_alarm_label()
        eng = R.describe(reg, value, "ENG") if reg and value else None
        text = f"{label or ''} {eng or ''} {self.status_eng() or ''}".lower()
        kind, title, advice, safety = alarm_kind(text)
        method = self.alarm_reset_method()
        return {
            "code": value, "label": label, "kind": kind, "title": title, "advice": advice, "safety": safety,
            "method": method, "resettable": method is not None and not safety,
        }

    def alarm_reset_method(self):
        """Comment ce poêle se réarme à distance : registre dédié, ordre d'arrêt, ou pas du tout (None)."""
        if self.register("allarm_reset_set") is not None and self.enabled("allarm_reset") is not False:
            return "register"
        if self.register("status_managed_get") is not None and self.enabled("status_managed_off") is not False:
            return "off"  # sur les cartes Micronova, l'arrêt acquitte l'alarme (comme l'appui long sur le bouton)
        return None

    def can_reset_alarm(self) -> bool:
        info = self.alarm_info()
        return bool(info and info["resettable"])

    async def reset_alarm(self):
        method = self.alarm_reset_method()
        if method == "register":
            await self.write({"allarm_reset_set": 0})
        elif method == "off":
            await self.write({"status_managed_get": self._option_value("status_managed_get", "OFF", 170)})
        else:
            raise AguaError("Ce poêle ne permet pas de réarmer l'alarme à distance : en général, maintenez le "
                            "bouton marche/arrêt du poêle appuyé quelques secondes.")

    def dosage_registers(self) -> list:
        """Réglages de dosage des granulés que le fabricant rend accessibles à distance (souvent aucun)."""
        return self._tuning(("ricett", "recipe", "recette", "correz", "pellet_corr", "corr_pellet", "coclea_corr", "dosag"),
                            ("aria", "air", "estratt", "extract"))

    def air_registers(self) -> list:
        """Réglages de l'air de combustion / de l'extracteur accessibles à distance (souvent aucun)."""
        return self._tuning(("aria", "air_", "_air", "estratt", "extract", "combust", "giri", "aspira", "smoke_fan"),
                            ("temp", "ambient", "room", "canal", "_get"))

    def parameters(self, combustion_auto=True) -> list:
        """Tous les réglages que le poêle laisse modifier à distance, rangés, avec ce que l'appli en fait."""
        if self.device is None:
            return []
        air = {r["key"] for r in self.air_registers()}
        pellet = {r["key"] for r in self.dosage_registers()}
        target = self.target_key()
        out = []
        for key, reg in sorted(self.device.registers.items()):
            k = key.lower()
            if reg.get("reg_type", "SET") != "SET" or "offset" not in reg:
                continue
            if not (k.endswith("_set") or k == "status_managed_get"):
                continue  # lecture seule
            name = str(reg.get("reg_name_app") or reg.get("reg_name") or key)
            text = (k + " " + name.lower())
            if k == "status_managed_get":
                group, managed, note = "base", True, "Allumage et extinction selon votre programme"
            elif key == target:
                group, managed, note = "base", True, "Consigne corrigée d'après le thermomètre"
            elif k == "power_set":
                group, managed, note = "base", True, "Puissance choisie par simulation des 90 prochaines minutes"
            elif key in air:
                group, managed = "combustion", bool(combustion_auto)
                note = "Plus d'air à puissance mini et pendant le décrassage" if managed else "Réglage automatique désactivé"
            elif key in pellet:
                group, managed = "combustion", bool(combustion_auto)
                note = "Un cran de moins quand il fait doux, remis si le feu s'éteint" if managed else "Réglage automatique désactivé"
            elif "allarm" in k or "alarm" in k:
                group, managed, note = "base", True, "Réarmement à distance quand c'est sans danger"
            elif any(w in text for w in ("chrono", "crono", "prog")):
                group, managed, note = "chrono", False, "Programmateur du poêle : à laisser désactivé, c'est l'appli qui programme"
            elif any(w in text for w in ("fan", "vent", "ventil", "ventola", "canal")):
                group, managed, note = "fan", False, "Ventilation : à votre goût (bruit, répartition de la chaleur)"
            else:
                group, managed, note = "other", False, "Non utilisé par l'appli"
            value = self.values.get(key)
            out.append({"key": key, "label": name, "value": R.describe(reg, value, self.language),
                        "min": reg.get("set_min"), "max": reg.get("set_max"), "group": group,
                        "managed": managed, "note": note, "eeprom": R.is_eeprom(reg)})
        order = {"base": 0, "combustion": 1, "fan": 2, "chrono": 3, "other": 4}
        return sorted(out, key=lambda p: (order[p["group"]], not p["managed"], p["label"]))

    def extractor_speed(self):
        """Vitesse de l'extracteur de fumées, si le poêle la publie (lecture seule)."""
        words = ("giri", "rpm", "estratt", "extract", "aspira", "smoke_fan", "fumes_fan", "fan_fumi")
        for key, reg in sorted((self.device.registers if self.device else {}).items()):
            name = str(reg.get("reg_name_app") or reg.get("reg_name") or key)
            text = (key + " " + name).lower()
            if "_get" not in key.lower() or "temp" in key.lower() or not any(w in text for w in words):
                continue
            value = self.values.get(key)
            if isinstance(value, (int, float)):
                return {"key": key, "label": name, "value": value}
        return None

    def _tuning(self, words, exclude) -> list:
        out = []
        for key, reg in sorted((self.device.registers if self.device else {}).items()):
            name = str(reg.get("reg_name_app") or reg.get("reg_name") or key)
            text = (key + " " + name).lower()
            if reg.get("reg_type", "SET") != "SET" or key.startswith("chrono") or not any(w in text for w in words) \
                    or any(w in key.lower() for w in exclude) or "offset" not in reg:
                continue
            out.append({"key": key, "label": name, "value": self.values.get(key),
                        "min": reg.get("set_min"), "max": reg.get("set_max"), "step": R.step(reg)})
        return out

    def power_limits(self):
        reg = self.register("power_set")
        if not reg:
            return 1, 5
        return int(reg.get("set_min", 1)), int(reg.get("set_max", 5))

    def power_level(self):
        """Puissance à laquelle le poêle brûle vraiment (0 s'il ne chauffe pas)."""
        if self.phase() != "heating":
            return 0
        real = self.values.get("real_power_get")
        if isinstance(real, (int, float)) and real > 0:
            return int(real)
        power = self.values.get("power_set")
        return int(power) if isinstance(power, (int, float)) else None

    def flue_temp(self):
        value = self.values.get("temp_gas_flue_get")
        return value if isinstance(value, (int, float)) else None

    def temperatures(self) -> list:
        """Toutes les températures que ce poêle publie (lecture seule)."""
        out = []
        for key, reg in sorted((self.device.registers if self.device else {}).items()):
            value = self.values.get(key)
            if "temp" in key and key.endswith("_get") and isinstance(value, (int, float)):
                out.append({"key": key, "label": reg.get("reg_name_app") or reg.get("reg_name") or key,
                            "value": value})
        return out

    def state(self) -> dict:
        dev = self.device
        status_reg = self.register("status_get")
        alarm_reg = self.register("alarms_get")
        alarm_value = self.values.get("alarms_get")
        alarm_label = R.describe(alarm_reg, alarm_value, self.language) if alarm_reg else None
        lo, hi, step = self.target_limits()
        power_reg = self.register("power_set")
        sensors = []
        for key, label, unit in EXTRA_SENSORS:
            if self.values.get(key) is not None:
                sensors.append({"key": key, "label": label, "unit": unit,
                                "value": R.describe(self.register(key), self.values[key], self.language)})
        return {
            "connected": self.updated_at is not None,
            "error": self.error,
            "updated_at": dt.datetime.fromtimestamp(self.updated_at).isoformat(timespec="seconds")
            if self.updated_at else None,
            "device": {
                "name": dev.name, "serial": dev.serial, "online": dev.online, "product": dev.product,
                "others": [d.name for d in self.all_devices],
            } if dev else None,
            "status": {
                "code": self.values.get("status_get"),
                "label": R.describe(status_reg, self.values.get("status_get"), self.language)
                if status_reg else None,
                "phase": self.phase(),
            },
            "on": self.is_on(),
            "room_temp": self.room_temp(),
            "target_temp": self.target_temp(),
            "target": {"min": lo, "max": hi, "step": step},
            "power": {
                "value": self.values.get("power_set"),
                "min": power_reg.get("set_min", 1) if power_reg else 1,
                "max": power_reg.get("set_max", 5) if power_reg else 5,
            } if power_reg else None,
            "wifi": {
                "online": bool(dev.online) and not self.offline if dev else None,
                "last_ok": dt.datetime.fromtimestamp(self.last_ok).isoformat(timespec="minutes")
                if self.last_ok else None,
            },
            "alarm": {
                "code": alarm_value,
                "label": alarm_label,
                "active": bool(alarm_value) or self.phase() == "alarm",
                "resettable": self.can_reset_alarm(),
                "info": self.alarm_info(),
            },
            "sensors": sensors,
            "writes": self.write_budget(),
        }

    def all_registers(self) -> list:
        out = []
        for key, reg in sorted((self.device.registers if self.device else {}).items()):
            value = self.values.get(key)
            out.append({
                "key": key,
                "name": reg.get("reg_name_app") or reg.get("reg_name") or key,
                "value": value,
                "label": R.describe(reg, value, self.language),
                "min": reg.get("set_min"), "max": reg.get("set_max"),
                "eeprom": R.is_eeprom(reg),
            })
        return out

    # ------------------------------------------------------------ écriture
    def write_budget(self) -> dict:
        today = dt.date.today().isoformat()
        data = self.store.load("eeprom", {}) or {}
        used = data.get("count", 0) if data.get("date") == today else 0
        return {"used": used, "limit": self.eeprom_daily_limit}

    def _consume_budget(self, count: int):
        budget = self.write_budget()
        if budget["used"] + count > self.eeprom_daily_limit:
            raise WriteLimitError(
                f"Limite de {self.eeprom_daily_limit} modifications par jour atteinte "
                "(protection de la mémoire du poêle). Réessayez demain ou augmentez EEPROM_DAILY_LIMIT."
            )
        self.store.save("eeprom", {"date": dt.date.today().isoformat(), "count": budget["used"] + count})

    async def write(self, items: dict):
        """Écrit des valeurs lisibles : {clé: valeur}."""
        if self.device is None:
            raise AguaError("Poêle non connecté")
        raw = {}
        eeprom = 0
        for key, value in items.items():
            reg = self.register(key)
            if reg is None:
                raise AguaError(f"Ce poêle n'a pas de registre « {key} »")
            described = value in R.options(reg, "ENG")
            if not described and not (reg.get("set_min", 0) <= float(value) <= reg.get("set_max", 255)):
                raise ValueError(f"Valeur hors limites pour {key} : {value}")
            raw[key] = R.encode(reg, value)
            eeprom += R.is_eeprom(reg)
        if eeprom:
            self._consume_budget(eeprom)
        for attempt in range(WRITE_TRIES):
            try:
                async with self.lock:
                    await self.backend.write(self.device, raw)
                break
            except AguaAuthError:
                raise
            except AguaError as err:
                if attempt == WRITE_TRIES - 1:
                    raise AguaError(f"{err} ({WRITE_TRIES} essais)") from err
                _LOGGER.info("Ordre non pris (%s), nouvel essai", err)
                await asyncio.sleep(WRITE_RETRY_DELAY * (attempt + 1))
        for key, value in items.items():
            self.values[key] = value
        asyncio.get_running_loop().call_later(4, self.request_refresh)

    def _option_value(self, key, wanted: str, fallback: int):
        for value, label in R.options(self.register(key) or {}, "ENG").items():
            if str(label).strip().upper() == wanted:
                return value
        return fallback

    async def turn_on(self):
        await self.write({"status_managed_get": self._option_value("status_managed_get", "ON", 85)})
        self._on_since, self._off_since = time.time(), None

    async def turn_off(self):
        await self.write({"status_managed_get": self._option_value("status_managed_get", "OFF", 170)})
        self._off_since, self._on_since = time.time(), None

    async def set_target(self, value: float):
        key = self.target_key()
        if not key:
            raise AguaError("Ce poêle n'expose pas de consigne de température")
        value = self.round_target(value)
        if self.values.get(key) == value:
            return value
        await self.write({key: value})
        return value

    async def set_power(self, value: int):
        if self.values.get("power_set") == int(value):
            return
        await self.write({"power_set": int(value)})


# ------------------------------------------------------------------ alarmes
# (type, mots-clés dans le libellé de l'alarme, titre, conseils, sécurité : vérification sur place obligatoire)
ALARM_KINDS = [
    ("power", ("black", "power fail", "blackout", "tension", "coupure", "mains"),
     "Coupure de courant",
     "Le courant a été coupé pendant que le poêle fonctionnait. Il s'est mis en sécurité.", False),
    ("door", ("door", "porta", "porte"),
     "Porte ouverte", "La porte du foyer ou le cendrier est ouvert : refermez-le bien.", False),
    ("device", ("probe", "sonda", "sonde", "sensor", "encoder", "motor", "estrat", "extract", "fan", "ventil",
                "coclea", "auger"),
     "Panne d'un composant",
     "Une sonde, l'extracteur de fumées ou la vis sans fin est en défaut : contactez votre installateur.", True),
    ("overheat", ("overheat", "over temp", "sovratemp", "surchauffe", "thermostat", "termostat", "safety",
                  "sicurezza", "fumes", "fumi", "flue", "smoke", "high temp", "temp. max"),
     "Surchauffe",
     "Le poêle ou les fumées sont trop chauds (souvent un conduit encrassé ou un ventilateur bloqué). "
     "Laissez refroidir, faites vérifier : certains poêles ont un thermostat de sécurité à réarmer à la main.", True),
    ("draught", ("press", "depress", "vacuum", "draught", "draft", "tirage", "air flow", "aria", "flow"),
     "Défaut de tirage",
     "L'air ou les fumées circulent mal : conduit ou échangeur bouché, prise d'air obstruée, vent fort. "
     "Faites vérifier et nettoyer le conduit avant de rallumer.", True),
    ("ignition", ("ignit", "accens", "allumage", "no fire", "mancata", "start fail"),
     "Allumage raté",
     "Le feu n'a pas pris : réservoir de granulés vide, brasier encrassé ou mal en place, bougie usée. "
     "Avant de rallumer, il faut que le brasier soit vide de granulés non brûlés.", False),
    ("flame", ("flame", "fiamma", "flamme", "pellet", "fuel", "spegn", "extinguish", "no pellet"),
     "Flamme éteinte",
     "Le feu s'est éteint pendant la chauffe, le plus souvent parce que le réservoir est vide. "
     "Remplissez-le ; le brasier doit être vide de granulés non brûlés avant de rallumer.", False),
]


def alarm_kind(text: str):
    """Classe une alarme d'après son libellé → (type, titre, conseils, sécurité)."""
    for kind, words, title, advice, safety in ALARM_KINDS:
        if any(w in text for w in words):
            return kind, title, advice, safety
    return ("other", "Alarme du poêle",
            "Regardez l'écran du poêle et sa notice (code de l'alarme), corrigez la cause, puis réarmez.", False)

