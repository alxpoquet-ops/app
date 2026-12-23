"""Thermomètre externe : réception des mesures (HTTP ou Bluetooth).

Sources possibles :
* HTTP : n'importe quel appareil ou service envoie la température à
  ``/api/thermometre`` (Home Assistant, ESP32, Shelly H&T, raccourci iPhone…).
* Shelly : lecture par Internet d'un thermomètre relayé par une passerelle Shelly (voir ``shelly.py``).
* Bluetooth : si le serveur a une puce Bluetooth (Raspberry Pi, PC), il écoute
  les annonces des thermomètres BLE courants :
  - Xiaomi LYWSD03MMC / MHO-C401 avec firmware ATC ou pvvx (formats ATC, pvvx, BTHome),
  - tout capteur au format BTHome v2 (Shelly BLU H&T…),
  - Govee H5075 / H5072 / H5101 / H5102 / H5174 / H5177.
"""

from __future__ import annotations

import asyncio
import logging
import struct
import time

_LOGGER = logging.getLogger(__name__)

UUID_BTHOME = "0000fcd2-0000-1000-8000-00805f9b34fb"
UUID_ENV = "0000181a-0000-1000-8000-00805f9b34fb"  # formats ATC1441 et pvvx
GOVEE_COMPANY_ID = 0xEC88
SCAN_SECONDS = 70.0       # le Shelly BLU H&T Display n'émet qu'une fois par minute
SCAN_EXTRA = 4.0          # une fois un thermomètre trouvé, on laisse une chance aux autres
SHELLY_MAX_AGE = 60       # minutes : la passerelle n'envoie une mesure que lorsqu'elle change


class Thermometer:
    def __init__(self):
        self.temperature: float | None = None
        self.humidity: float | None = None
        self.battery: float | None = None
        self.source: str | None = None
        self.at: float | None = None

    def update(self, temperature, humidity=None, battery=None, source="http", at=None):
        temperature = float(temperature)
        if not -40 <= temperature <= 80:
            raise ValueError("Température invraisemblable")
        at = time.time() if at is None else at
        if self.at is not None and at < self.at:
            return  # une autre source a déjà donné plus récent
        self.temperature = round(temperature, 2)
        self.humidity = None if humidity is None else round(float(humidity), 1)
        self.battery = None if battery is None else round(float(battery))
        self.source = source
        self.at = at

    def age_minutes(self) -> float | None:
        return None if self.at is None else (time.time() - self.at) / 60

    def fresh_temperature(self, max_age_minutes: float) -> float | None:
        age = self.age_minutes()
        if self.source == "shelly":
            max_age_minutes = max(max_age_minutes, SHELLY_MAX_AGE)
        if age is None or age > max_age_minutes:
            return None
        return self.temperature

    def state(self) -> dict:
        age = self.age_minutes()
        return {
            "temperature": self.temperature,
            "humidity": self.humidity,
            "battery": self.battery,
            "source": self.source,
            "age_minutes": None if age is None else round(age, 1),
        }


# ------------------------------------------------------------ décodeurs BLE
# Taille des objets BTHome v2 courants (identifiant -> nb d'octets).
_BTHOME_SIZES = {
    0x00: 1, 0x01: 1, 0x02: 2, 0x03: 2, 0x04: 3, 0x05: 3, 0x06: 2, 0x07: 2, 0x08: 2, 0x09: 1,
    0x0A: 3, 0x0B: 3, 0x0C: 2, 0x0D: 2, 0x0E: 2, 0x0F: 1, 0x10: 1, 0x11: 1, 0x12: 2, 0x13: 2,
    0x14: 2, 0x15: 1, 0x16: 1, 0x17: 1, 0x18: 1, 0x19: 1, 0x1A: 1, 0x1B: 1, 0x1C: 1, 0x1D: 1,
    0x1E: 1, 0x1F: 1, 0x20: 1, 0x21: 1, 0x22: 1, 0x23: 1, 0x24: 1, 0x25: 1, 0x26: 1, 0x27: 1,
    0x28: 1, 0x29: 1, 0x2A: 1, 0x2B: 1, 0x2C: 1, 0x2D: 1, 0x2E: 1, 0x2F: 1, 0x3A: 1, 0x3D: 2,
    0x3F: 2, 0x40: 2, 0x41: 2, 0x42: 3, 0x43: 2, 0x44: 2, 0x45: 2, 0x46: 1, 0x47: 2, 0x48: 2,
    0x49: 2, 0x4A: 2, 0x4B: 3, 0x4C: 4, 0x4D: 4, 0x4E: 4, 0x4F: 4, 0x50: 4, 0x51: 2, 0x52: 2,
    0x5A: 1, 0x5B: 1, 0x5C: 1, 0x5D: 1, 0x5E: 2, 0x5F: 2, 0x60: 1,
    # Shelly BLU H&T Display : niveau de lumière, type d'appareil, versions du micrologiciel
    0x64: 1, 0xF0: 2, 0xF1: 4, 0xF2: 3,
}


def bthome_encrypted(data: bytes) -> bool:
    """Le capteur a été protégé par un code dans l'appli Shelly : seule sa passerelle sait le lire."""
    return bool(data) and bool(data[0] & 0x01)


def parse_bthome(data: bytes) -> dict | None:
    if not data or data[0] & 0x01:  # données chiffrées : non gérées
        return None
    out = {}
    i = 1
    while i < len(data):
        obj = data[i]
        size = _BTHOME_SIZES.get(obj)
        if size is None or i + 1 + size > len(data):
            break
        chunk = data[i + 1 : i + 1 + size]
        if obj == 0x01:
            out["battery"] = chunk[0]
        elif obj == 0x02:
            out["temperature"] = struct.unpack("<h", chunk)[0] / 100
        elif obj == 0x45:
            out["temperature"] = struct.unpack("<h", chunk)[0] / 10
        elif obj == 0x03:
            out["humidity"] = struct.unpack("<H", chunk)[0] / 100
        elif obj == 0x2E:
            out["humidity"] = chunk[0]
        i += 1 + size
    return out if "temperature" in out else None


def parse_env_service(data: bytes) -> dict | None:
    """Formats « ATC1441 » (13 octets) et « pvvx » (15 octets)."""
    if len(data) == 13:
        temp, hum, batt = struct.unpack(">hBB", data[6:10])
        return {"temperature": temp / 10, "humidity": hum, "battery": batt}
    if len(data) >= 15:
        temp, hum, _mv, batt = struct.unpack("<hHHB", data[6:13])
        return {"temperature": temp / 100, "humidity": hum / 100, "battery": batt}
    return None


def parse_govee(data: bytes) -> dict | None:
    if len(data) < 5:
        return None
    raw = int.from_bytes(data[1:4], "big")
    negative = raw & 0x800000
    raw &= 0x7FFFFF
    temp = (raw // 1000) / 10
    return {
        "temperature": -temp if negative else temp,
        "humidity": (raw % 1000) / 10,
        "battery": data[4] & 0x7F,
    }


def parse_advertisement(service_data: dict, manufacturer_data: dict) -> dict | None:
    """Décode une annonce BLE (dictionnaires fournis par bleak)."""
    service_data = {k.lower(): bytes(v) for k, v in (service_data or {}).items()}
    if UUID_BTHOME in service_data:
        return parse_bthome(service_data[UUID_BTHOME])
    if UUID_ENV in service_data:
        return parse_env_service(service_data[UUID_ENV])
    if GOVEE_COMPANY_ID in (manufacturer_data or {}):
        return parse_govee(bytes(manufacturer_data[GOVEE_COMPANY_ID]))
    return None


async def ble_listen(thermometer: Thermometer, get_mac):
    """Écoute en continu le thermomètre Bluetooth configuré (nécessite « bleak »)."""
    try:
        from bleak import BleakScanner
    except ImportError:
        _LOGGER.info("Bluetooth désactivé : installez le paquet « bleak » pour l'activer")
        return

    def on_advertisement(device, adv):
        mac = (get_mac() or "").replace("-", ":").upper()
        if not mac or device.address.upper() != mac:
            return
        reading = parse_advertisement(adv.service_data, adv.manufacturer_data)
        if reading:
            try:
                thermometer.update(source="bluetooth", **reading)
            except ValueError:
                pass

    while True:
        if not get_mac():
            await asyncio.sleep(30)
            continue
        try:
            async with BleakScanner(detection_callback=on_advertisement):
                while get_mac():
                    await asyncio.sleep(30)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Bluetooth indisponible : %s", err)
            await asyncio.sleep(120)


def describe_advertisement(service_data: dict, manufacturer_data: dict) -> dict | None:
    """Pour la recherche : mesure, capteur chiffré, ou capteur BTHome qui n'a pas encore envoyé sa température."""
    reading = parse_advertisement(service_data, manufacturer_data)
    if reading:
        return {**reading, "encrypted": False}
    data = {k.lower(): bytes(v) for k, v in (service_data or {}).items()}.get(UUID_BTHOME)
    return {"temperature": None, "encrypted": bthome_encrypted(data)} if data else None


async def ble_discover(seconds: float = SCAN_SECONDS) -> list:
    """Recherche les thermomètres Bluetooth à proximité (s'arrête peu après avoir trouvé)."""
    try:
        from bleak import BleakScanner
    except ImportError as err:
        raise RuntimeError("Le paquet « bleak » n'est pas installé sur le serveur") from err
    found = {}
    end = time.monotonic() + seconds

    def on_advertisement(device, adv):
        nonlocal end
        seen = describe_advertisement(adv.service_data, adv.manufacturer_data)
        if not seen:
            return
        old = found.get(device.address)
        if old and old["temperature"] is not None and seen["temperature"] is None:
            return
        found[device.address] = {"mac": device.address, "name": device.name or adv.local_name or "",
                                 "rssi": adv.rssi, **seen}
        if seen["temperature"] is not None or seen["encrypted"]:
            end = min(end, time.monotonic() + SCAN_EXTRA)

    async with BleakScanner(detection_callback=on_advertisement):
        while time.monotonic() < end:
            await asyncio.sleep(0.5)
    return sorted(found.values(), key=lambda d: -(d.get("rssi") or -200))
