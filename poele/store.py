"""Petit stockage JSON dans le dossier de données."""

from __future__ import annotations

import copy
import json
import os
import secrets
import uuid
from pathlib import Path

# Réglages d'anciennes versions, devenus inutiles (arrêt anticipé, préchauffage appris).
OBSOLETE_ECONOMY = ("early_stop", "max_early_stop_minutes", "max_preheat_minutes")

DEFAULT_SETTINGS = {
    "program": {
        "enabled": False,
        # Créneaux : jours 0 = lundi … 6 = dimanche ; fin < début = passe minuit.
        "slots": [
            {"id": "matin", "enabled": True, "days": [0, 1, 2, 3, 4], "start": "06:30", "end": "08:30", "temp": 20},
            {"id": "soir", "enabled": True, "days": [0, 1, 2, 3, 4], "start": "17:30", "end": "22:30", "temp": 21},
            {"id": "weekend", "enabled": True, "days": [5, 6], "start": "08:00", "end": "23:00", "temp": 21},
        ],
        # Hors créneau : "off" = poêle éteint, "temp" = température réduite.
        "outside": {"mode": "off", "temp": 17},
    },
    "thermometer": {
        "enabled": False,
        # "offset" : corrige la consigne du poêle selon l'écart entre sa sonde et le thermomètre.
        # "onoff"  : allume / éteint le poêle selon le thermomètre (thermostat).
        "mode": "offset",
        "hysteresis": 0.5,
        "min_on_minutes": 45,
        "min_off_minutes": 30,
        "max_age_minutes": 30,
        "ble_mac": "",
        "name": "Thermomètre salon",
    },
    "economy": {
        "auto_power": True,            # puissance la plus basse qui suffit
        "anticipate": True,            # préchauffage : allumer avant un créneau
        "preheat_minutes": 90,         # allumage 1 h 30 avant le début d'un créneau
        "min_pause_minutes": 60,       # pause plus courte : maintien réduit au lieu d'éteindre/rallumer
        "pause_drop": 2,               # °C de moins pendant une pause courte
        "kg_per_hour_min": 0.6,        # granulés/h à la puissance mini
        "kg_per_hour_max": 2.0,        # granulés/h à la puissance maxi
        "bag_price": 7.0,              # € le sac
        "bag_kg": 15,
        "flue_alert": 15,              # °C de dérive des fumées avant de conseiller un nettoyage
        "clean_shutdown": True,        # fin de chauffe : puissance mini avant d'éteindre (brasier vidé)
        "burnout_minutes": 15,
        "mild_cycle": True,            # intersaison : couper quand même la puissance mini chauffe trop
        "mild_overshoot": 0.5,         # °C au-dessus de l'objectif…
        "mild_minutes": 30,            # … pendant ce temps → pause
        "city": "",                    # ville pour la température extérieure (météo)
        "boost_air": True,             # fin de chauffe : un cran d'air en plus, si le poêle le permet
        "purge": True,                 # décrassage : un moment à forte puissance après des heures au minimum
        "purge_hours": 2,
        "purge_minutes": 15,
        "fast_heat": False,            # pleine puissance loin de l'objectif (avec thermomètre) : après ramonage du conduit
        "combustion_auto": True,       # air +1 cran à puissance mini, granulés -1 cran en intersaison (si possible)
    },
}


def _merge(defaults, values):
    if not isinstance(defaults, dict) or not isinstance(values, dict):
        return copy.deepcopy(values)
    out = copy.deepcopy(defaults)
    for key, value in values.items():
        out[key] = _merge(defaults.get(key), value) if key in defaults else copy.deepcopy(value)
    return out


class Store:
    def __init__(self, data_dir: str):
        self.dir = Path(data_dir)
        self.dir.mkdir(parents=True, exist_ok=True)

    def load(self, name: str, default=None):
        path = self.dir / f"{name}.json"
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return copy.deepcopy(default)

    def save(self, name: str, data):
        path = self.dir / f"{name}.json"
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, path)

    def settings(self) -> dict:
        s = _merge(DEFAULT_SETTINGS, self.load("settings", {}) or {})
        for old in OBSOLETE_ECONOMY:
            s["economy"].pop(old, None)
        done = self.load("migrations", []) or []
        if "purge_2h" not in done:  # ancien défaut 3 h : le conduit s'encrasse, décrassage toutes les 2 h
            if s["economy"].get("purge_hours") == 3:
                s["economy"]["purge_hours"] = 2
                self.save("settings", s)
            done = done + ["purge_2h"]
            self.save("migrations", done)
        if "mild_05" not in done:  # anciens défauts (1 °C, 20 min à puissance mini) : la pièce restait trop chaude
            if s["economy"].get("mild_overshoot") == 1 and s["economy"].get("mild_minutes") == 20:
                s["economy"].update(mild_overshoot=0.5, mild_minutes=30)
                self.save("settings", s)
            self.save("migrations", done + ["mild_05"])
        return s

    def save_settings(self, settings: dict):
        self.save("settings", _merge(DEFAULT_SETTINGS, settings))

    def secret(self, name: str, factory=lambda: secrets.token_urlsafe(24)) -> str:
        secrets_data = self.load("secrets", {}) or {}
        if name not in secrets_data:
            secrets_data[name] = factory()
            self.save("secrets", secrets_data)
        return secrets_data[name]

    def app_id(self) -> str:
        return self.secret("app_id", lambda: str(uuid.uuid4()))
