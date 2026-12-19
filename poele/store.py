"""Petit stockage JSON dans le dossier de données."""

from __future__ import annotations

import copy
import json
import os
import secrets
import uuid
from pathlib import Path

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
        return _merge(DEFAULT_SETTINGS, self.load("settings", {}) or {})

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
