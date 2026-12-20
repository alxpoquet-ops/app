"""Poêle simulé, pour essayer l'application sans poêle ni compte."""

from __future__ import annotations

import time

from .agua import DeviceInfo


def _enc(pairs):
    out = []
    for value, eng, fre in pairs:
        out.append({"value": value, "description": eng, "lang": "ENG"})
        out.append({"value": value, "description": fre, "lang": "FRE"})
    return out


def _reg(key, name, offset, formula="#", inverse="#", set_min=0, set_max=255, enc=None, step=1):
    reg = {
        "reg_key": key,
        "reg_name_app": name,
        "offset": offset,
        "mask": 255 if offset >= 32768 else 65535,
        "formula": formula,
        "formula_inverse": inverse,
        "set_min": set_min,
        "set_max": set_max,
        "is_hex": False,
        "eeprom": offset >= 32768,
        "step": step,
    }
    if enc:
        reg["enc_val"] = _enc(enc)
    return reg


STATUS = [
    (0, "Off", "Éteint"),
    (1, "Ignition", "Allumage"),
    (2, "Awaiting flame", "Attente flamme"),
    (3, "Starting", "Démarrage"),
    (4, "On", "Allumé"),
    (5, "Cleaning", "Nettoyage"),
    (6, "Shut Off", "Extinction"),
    (7, "Stand-by", "Veille"),
    (8, "Alarm", "Alarme"),
    (9, "Mem. Alarm", "Mémoire alarme"),
]

REGISTERS = {
    r["reg_key"]: r
    for r in [
        _reg("status_get", "État", 33, enc=STATUS),
        _reg("status_managed_get", "Marche/Arrêt", 232, enc=[(85, "ON", "ON"), (170, "OFF", "OFF")]),
        _reg("temp_air_get", "Température ambiante", 1, "#/2", "#*2"),
        _reg("temp_air_set", "Consigne", 32893, set_min=5, set_max=35),
        _reg("power_set", "Puissance", 32894, set_min=1, set_max=5),
        _reg("real_power_get", "Puissance réelle", 34),
        _reg("temp_gas_flue_get", "Température fumées", 2),
        _reg("alarms_get", "Alarmes", 51, enc=[(0, "OK", "OK"), (1, "A01 No ignition", "A01 Allumage raté"),
                                               (2, "A04 Fumes overtemperature", "A04 Surchauffe fumées"),
                                               (3, "Black out", "Coupure de courant")]),
        _reg("allarm_reset_set", "Réarmement alarme", 33),
        _reg("ore_lavoro_tot_get", "Heures de fonctionnement", 100),
    ]
}
# Comme sur les vrais poêles : allumage permis seulement à l'arrêt complet (état 0).
for _key, _vals in (("status_managed_on_enable", [0]), ("status_managed_off_enable", [1, 2, 3, 4, 5, 7]),
                    ("allarm_reset_enable", [8, 9])):
    REGISTERS[_key] = {**_reg(_key, _key, 33), "reg_type": "ENABLE", "enable_val": [{"value": v} for v in _vals]}


class DemoStove:
    """Imite le cloud : même interface que AguaCloud."""

    def __init__(self):
        self.device = DeviceInfo(
            id_device="DEMO",
            id_product="DEMO",
            name="Maison (démo)",
            serial="0000DEMO0001",
            online=True,
            product="Free Point (simulé)",
            registers_map_id="demo",
            registers=REGISTERS,
        )
        self.status = 0
        self.alarm = 1  # code d'alarme affiché quand le poêle est en alarme (états 8 et 9)
        self.status_since = time.monotonic()
        self.room = 17.5
        self.flue = 22.0
        self.target = 21
        self.power = 3
        self.hours = 1234
        self.last = time.monotonic()
        self.extra = {}          # autres registres réglables (offset → valeur brute)
        self.fail_writes = 0     # tests : ordres qui échouent (réseau)
        self.ignore_writes = 0   # tests : ordres « perdus » (acceptés mais sans effet)

    async def close(self):
        pass

    async def devices(self):
        return [self.device]

    async def online_status(self):
        return {self.device.id_device: self.device.online}

    def _simulate(self):
        now = time.monotonic()
        dt = min(now - self.last, 600)
        self.last = now
        elapsed = now - self.status_since
        # Enchaînement des phases (accéléré).
        nxt = {1: (2, 20), 2: (3, 20), 3: (4, 20), 6: (0, 30)}
        if self.status in nxt and elapsed > nxt[self.status][1]:
            self.status, self.status_since = nxt[self.status][0], now
        heating = self.status in (3, 4)
        if heating and self.room < self.target + 0.5:
            self.room += dt * 0.004 * self.power
        else:
            self.room -= dt * 0.002 * (self.room - 12) / 10
        flue_goal = 60 + self.real_power() * 25 if heating else 20
        self.flue += (flue_goal - self.flue) * min(1, dt / 120)

    def real_power(self):
        # Comme un vrai poêle : il module à la puissance 1 une fois la consigne atteinte.
        return 0 if self.status not in (3, 4) else (1 if self.room >= self.target else self.power)

    async def read(self, device):
        if not self.device.online:
            from .agua import AguaError
            raise AguaError("Le poêle ne répond pas (délai dépassé). Est-il connecté au wifi ?")
        self._simulate()
        real_power = self.real_power()
        return {
            33: self.status,
            232: 85 if self.status in (1, 2, 3, 4) else 170,
            1: round(self.room * 2),
            32893: self.target,
            32894: self.power,
            34: real_power,
            2: round(self.flue),
            51: self.alarm if self.status in (8, 9) else 0,
            100: self.hours,
            **self.extra,
        }

    async def write(self, device, raw_values):
        if self.fail_writes:
            self.fail_writes -= 1
            from .agua import AguaError
            raise AguaError("Le poêle n'a pas confirmé l'ordre")
        if self.ignore_writes:
            self.ignore_writes -= 1
            return
        self._simulate()
        now = time.monotonic()
        for key, value in raw_values.items():
            if key == "status_managed_get":
                if value == 85 and self.status == 0:
                    self.status, self.status_since = 1, now
                elif value == 170 and self.status in (1, 2, 3, 4, 7):
                    self.status, self.status_since = 6, now
            elif key == "allarm_reset_set" and self.status in (8, 9):
                self.status, self.status_since = 0, now
            elif key == "temp_air_set":
                self.target = value
            elif key == "power_set":
                self.power = value
            elif key in device.registers and int(device.registers[key].get("offset", 33)) not in (33, 232, 51):
                self.extra[int(device.registers[key]["offset"])] = value
