"""Thermomètre Shelly lu par Internet (cloud Shelly), sans dépendre du Bluetooth du téléphone.

Le thermomètre (Shelly BLU H&T, avec ou sans écran) est relayé par une passerelle Shelly branchée à la maison ;
l'appli lit ensuite la mesure sur le compte Shelly, où que soit le téléphone. Un Shelly H&T Wi-Fi convient aussi.

La clé (« clé d'autorisation cloud » de l'appli Shelly) est gardée à part, dans ``shelly.json`` : elle n'est
jamais renvoyée par l'API, ni recopiée dans l'export, et n'est envoyée qu'à un serveur ``*.shelly.cloud``.
"""

from __future__ import annotations

import datetime as dt
import logging
import re
import time

_LOGGER = logging.getLogger(__name__)

POLL_SECONDS = 120
RETRY_SECONDS = 300
CLOCK_SLACK = 600   # avance d'horloge tolérée entre le cloud et nous


class ShellyError(Exception):
    """Message clair, destiné à l'utilisateur."""


def normalize_server(server: str) -> str:
    """« https://shelly-12-eu.shelly.cloud/ » → « shelly-12-eu.shelly.cloud » (seul domaine autorisé)."""
    host = re.sub(r"^https?://", "", str(server or "").strip().lower()).split("/")[0].split(":")[0]
    if not re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)*\.shelly\.cloud", host):
        raise ValueError("Adresse du serveur incorrecte : elle ressemble à « shelly-12-eu.shelly.cloud »")
    return host


def _number(value):
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def parse_sensors(body: dict) -> list:
    """Les appareils du compte qui mesurent une température."""
    data = (body or {}).get("data") or {}
    devices = data.get("devices_status") or {}
    out = []
    for key, st in devices.items():
        if not isinstance(st, dict):
            continue
        temp = _number((st.get("temperature:0") or {}).get("tC"))
        if temp is None or not -40 <= temp <= 80:
            continue
        info = st.get("_dev_info") or {}
        power = (st.get("devicepower:0") or {}).get("battery") or {}
        reporter = st.get("reporter") or {}
        hum = _number((st.get("humidity:0") or {}).get("rh"))
        out.append({
            "id": str(info.get("id") or key), "code": str(info.get("code") or ""),
            "temperature": temp, "humidity": hum, "battery": _number(power.get("percent")),
            "online": bool(info.get("online", True)), "updated": st.get("_updated"),
            # tout ce qui bouge quand le capteur envoie une nouvelle mesure
            "mark": repr([st.get("_updated"), st.get("serial"), st.get("ts"), temp, hum, reporter.get("rssi")]),
        })
    return sorted(out, key=lambda d: (not d["code"].startswith("SBHT"), d["id"]))


def parse_updated(text) -> float | None:
    """Date « 2026-12-23 07:59:18 » du cloud (heure universelle) → timestamp."""
    try:
        return dt.datetime.strptime(str(text), "%Y-%m-%d %H:%M:%S").replace(tzinfo=dt.timezone.utc).timestamp()
    except ValueError:
        return None


def measured_at(sensor: dict, last_mark: str | None, now: float) -> float | None:
    """Heure de la mesure, ou None si rien ne prouve qu'elle est nouvelle.

    Le cloud répète la dernière valeur connue même si la passerelle est débranchée : seule une mesure qui a
    changé depuis la lecture précédente (ou datée) est prise en compte."""
    at = parse_updated(sensor["updated"])
    if at is not None and at > now + CLOCK_SLACK:
        at = None  # horloge douteuse : on se fie aux changements
    if last_mark is None:
        return min(at, now) if at is not None else None
    return now if sensor["mark"] != last_mark else None


class ShellyCloud:
    def __init__(self, store, thermometer, client_factory=None):
        self.store, self.thermometer = store, thermometer
        self.conf = store.load("shelly", {}) or {}
        self.last_mark: str | None = None
        self.error: str | None = None
        self._client = client_factory

    @property
    def configured(self) -> bool:
        return bool(self.conf.get("server") and self.conf.get("key"))

    @property
    def active(self) -> bool:
        return self.configured and bool(self.conf.get("device"))

    def state(self) -> dict:
        return {"configured": self.configured, "server": self.conf.get("server", ""),
                "device": self.conf.get("device", ""), "error": self.error}

    async def _fetch(self, server, key) -> list:
        import httpx

        factory = self._client or (lambda: httpx.AsyncClient(timeout=15))
        try:
            async with factory() as client:
                r = await client.post(f"https://{server}/device/all_status", data={"auth_key": key})
        except httpx.HTTPError as err:
            # (jamais le détail de la requête : elle contient la clé)
            raise ShellyError("Serveur Shelly injoignable") from err
        if r.status_code in (401, 403):
            raise ShellyError("Clé Shelly refusée : recopiez la clé et l'adresse du serveur depuis l'appli Shelly "
                              "(la clé change avec le mot de passe)")
        if r.status_code == 429:
            raise ShellyError("Shelly demande de patienter, nouvel essai dans quelques minutes")
        try:
            body = r.json()
        except ValueError:
            body = {}
        if r.status_code != 200 or not isinstance(body, dict) or not body.get("isok"):
            raise ShellyError(f"Réponse inattendue de Shelly (code {r.status_code})")
        return parse_sensors(body)

    async def connect(self, server: str, key: str) -> list:
        """Vérifie la clé, l'enregistre et renvoie les thermomètres du compte."""
        server, key = normalize_server(server), str(key or "").strip() or self.conf.get("key", "")
        if not key:
            raise ValueError("Collez la clé d'autorisation de l'appli Shelly")
        sensors = await self._fetch(server, key)
        device = self.conf.get("device", "") if server == self.conf.get("server") else ""
        if device not in [s["id"] for s in sensors]:
            device = sensors[0]["id"] if len(sensors) == 1 else ""
        self._save({"server": server, "key": key, "device": device})
        self._use(sensors)
        return sensors

    def select(self, device: str):
        if not self.configured:
            raise ValueError("Connectez d'abord le compte Shelly")
        self._save({**self.conf, "device": str(device)})

    def forget(self):
        self._save({})

    def _save(self, conf):
        self.conf, self.last_mark, self.error = conf, None, None
        self.store.save("shelly", conf)

    async def poll(self):
        if not self.active:
            return
        try:
            self._use(await self._fetch(self.conf["server"], self.conf["key"]))
        except ShellyError as err:
            self.error = str(err)
            _LOGGER.info("Shelly : %s", err)

    def _use(self, sensors, now=None):
        now = time.time() if now is None else now
        self.error = None
        if not self.active:
            return
        sensor = next((s for s in sensors if s["id"] == self.conf["device"]), None)
        if sensor is None:
            self.error = "Le thermomètre n'apparaît plus sur le compte Shelly"
            return
        at = measured_at(sensor, self.last_mark, now)
        self.last_mark = sensor["mark"]
        if at is not None:
            self.thermometer.update(sensor["temperature"], sensor["humidity"], sensor["battery"], "shelly", at=at)
        elif not sensor["online"]:
            self.error = "La passerelle Shelly est hors ligne : vérifiez qu'elle est branchée et connectée au Wi-Fi"


async def shelly_loop(shelly: ShellyCloud):
    import asyncio

    while True:
        await shelly.poll()
        await asyncio.sleep(RETRY_SECONDS if shelly.error else POLL_SECONDS)
