"""Programmation horaire et régulation par thermomètre externe."""

from __future__ import annotations

import datetime as dt
import logging
import time

_LOGGER = logging.getLogger(__name__)

DAYS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"]
CORRECTION_INTERVAL = 20 * 60  # secondes minimum entre deux corrections de consigne
MAX_CORRECTION = 5.0           # °C
HISTORY_STEP = 5 * 60
HISTORY_POINTS = 48 * 12       # 48 h


# ----------------------------------------------------------------- planning
def _minutes(hhmm: str) -> int:
    h, m = str(hhmm).split(":")
    return int(h) * 60 + int(m)


def slot_active(slot: dict, now: dt.datetime) -> bool:
    if not slot.get("enabled", True):
        return False
    start, end = _minutes(slot["start"]), _minutes(slot["end"])
    minute = now.hour * 60 + now.minute
    day, prev_day = now.weekday(), (now.weekday() - 1) % 7
    days = set(slot.get("days", []))
    if start < end:
        return day in days and start <= minute < end
    if start > end:  # passe minuit
        return (day in days and minute >= start) or (prev_day in days and minute < end)
    return day in days  # début = fin : toute la journée


def desired(program: dict, now: dt.datetime) -> dict:
    """Ce que le programme demande à cet instant."""
    active = [s for s in program.get("slots", []) if slot_active(s, now)]
    if active:
        slot = max(active, key=lambda s: float(s["temp"]))
        return {"on": True, "temp": float(slot["temp"]), "slot": slot}
    outside = program.get("outside", {})
    if outside.get("mode") == "temp":
        return {"on": True, "temp": float(outside.get("temp", 17)), "slot": None}
    return {"on": False, "temp": None, "slot": None}


def next_change(program: dict, now: dt.datetime):
    """Prochain changement du programme (date, ce qui sera demandé)."""
    now = now.replace(second=0, microsecond=0)
    current = desired(program, now)
    key = (current["on"], current["temp"])
    t = now
    for _ in range(8 * 24 * 60):
        t += dt.timedelta(minutes=1)
        nxt = desired(program, t)
        if (nxt["on"], nxt["temp"]) != key:
            return t, nxt
    return None, None


def describe_goal(goal: dict) -> str:
    if goal.get("on") is False:
        return "éteint"
    if goal.get("temp") is None:
        return "allumé"
    return f"{_fmt(goal['temp'])} °C"


def _fmt(value) -> str:
    value = float(value)
    return str(int(value)) if value.is_integer() else f"{value:.1f}".replace(".", ",")


def validate_program(program: dict) -> dict:
    slots = []
    for i, slot in enumerate(program.get("slots", [])):
        _minutes(slot["start"]), _minutes(slot["end"])
        temp = float(slot["temp"])
        if not 5 <= temp <= 35:
            raise ValueError("La température d'un créneau doit être entre 5 et 35 °C")
        days = sorted({int(d) for d in slot.get("days", []) if 0 <= int(d) <= 6})
        slots.append({
            "id": str(slot.get("id") or f"c{i}"), "enabled": bool(slot.get("enabled", True)),
            "days": days, "start": slot["start"], "end": slot["end"], "temp": temp,
        })
    outside = program.get("outside", {})
    return {
        "enabled": bool(program.get("enabled")),
        "slots": slots,
        "outside": {"mode": "temp" if outside.get("mode") == "temp" else "off",
                    "temp": float(outside.get("temp", 17))},
    }


# --------------------------------------------------------------- automatisme
class Automation:
    def __init__(self, stove, thermometer, store):
        self.stove = stove
        self.thermometer = thermometer
        self.store = store
        self.settings = store.settings()
        saved = store.load("automation", {}) or {}
        self.manual_target = saved.get("manual_target")
        self.manual_heat = saved.get("manual_heat", False)
        self.override = saved.get("override")  # {"until": ts, "on": bool|None, "temp": float|None}
        self.history = store.load("history", []) or []
        self.last_goal = None
        self.last_correction = 0.0
        self.last_action: str | None = None
        self.last_error: str | None = None
        self.regulation: str | None = None
        stove.listeners.append(self.tick)

    # ------------------------------------------------------------ réglages
    def _save_state(self):
        self.store.save("automation", {
            "manual_target": self.manual_target,
            "manual_heat": self.manual_heat,
            "override": self.override,
        })

    def update_settings(self, settings: dict):
        self.store.save_settings(settings)
        self.settings = self.store.settings()
        self.override = None
        self.last_goal = None  # réappliquer immédiatement
        self._save_state()
        self.stove.request_refresh()

    @property
    def program(self):
        return self.settings["program"]

    @property
    def therm(self):
        return self.settings["thermometer"]

    def external_temp(self):
        if not self.therm.get("enabled"):
            return None
        return self.thermometer.fresh_temperature(float(self.therm.get("max_age_minutes", 30)))

    def _override_active(self):
        if self.override and self.override.get("until", 0) > time.time():
            return self.override
        if self.override:
            self.override = None
            self._save_state()
        return None

    # ------------------------------------------------------------ objectif
    def goal(self, now: dt.datetime | None = None) -> dict:
        now = now or dt.datetime.now()
        thermostat = self.therm.get("enabled") and self.therm.get("mode") == "onoff"
        if self.program.get("enabled"):
            goal = desired(self.program, now)
            slot = goal.pop("slot")
            if slot:
                goal["reason"] = f"Créneau {slot['start']}–{slot['end']}"
            else:
                goal["reason"] = "Hors créneau"
            override = self._override_active()
            if override:
                if override.get("on") is not None:
                    goal["on"] = override["on"]
                    if not override["on"]:
                        goal["temp"] = None
                if override.get("temp") is not None:
                    goal["temp"] = override["temp"]
                    goal["on"] = True if override.get("on") is None else goal["on"]
                until = dt.datetime.fromtimestamp(override["until"]).strftime("%H:%M")
                goal["reason"] = f"Réglage manuel jusqu'à {until}"
            return goal
        if self.manual_target is None and self.stove.target_temp() is not None:
            # On part de la consigne actuelle du poêle, puis on la garde comme objectif.
            self.manual_target = float(self.stove.target_temp())
            self._save_state()
        temp = self.manual_target
        return {
            "on": self.manual_heat if thermostat else None,
            "temp": None if temp is None else float(temp),
            "reason": "Manuel",
        }

    # ------------------------------------------------------ actions manuelles
    def _hold_until(self):
        if not self.program.get("enabled"):
            return None
        at, _ = next_change(self.program, dt.datetime.now())
        return (at or dt.datetime.now() + dt.timedelta(hours=4)).timestamp()

    async def user_set_target(self, temp: float):
        temp = float(temp)
        lo, hi, _ = self.stove.target_limits()
        if not lo <= temp <= hi:
            raise ValueError(f"La consigne doit être entre {lo} et {hi} °C")
        self.manual_target = temp
        until = self._hold_until()
        if until:
            self.override = {**(self._override_active() or {}), "until": until, "temp": temp}
        self._save_state()
        if self.external_temp() is None:
            await self.stove.set_target(temp)  # pas de thermomètre : consigne directe
        self.stove.request_refresh()  # l'automatisme repasse après la relecture du poêle

    async def user_power(self, on: bool):
        self.manual_heat = bool(on)
        until = self._hold_until()
        if until:
            self.override = {**(self._override_active() or {}), "until": until, "on": bool(on)}
            if not on:
                self.override["temp"] = None
        self._save_state()
        thermostat = self.external_temp() is not None and self.therm.get("mode") == "onoff"
        if on and thermostat:
            pass  # le thermostat allumera le poêle si la pièce est trop froide
        elif on and not self.stove.is_on():
            await self.stove.turn_on()
        elif not on and self.stove.is_on():
            await self.stove.turn_off()
        self.last_goal = None
        self.stove.request_refresh()

    def cancel_override(self):
        self.override = None
        self.last_goal = None
        self._save_state()
        self.stove.request_refresh()

    # ------------------------------------------------------------- boucle
    async def tick(self):
        """Appelé après chaque lecture du poêle."""
        stove = self.stove
        self._record_history()
        if stove.phase() in ("alarm", "unknown"):
            return
        goal = self.goal()
        key = (goal["on"], goal["temp"])
        transition = key != self.last_goal
        ext = self.external_temp()
        mode = self.therm.get("mode")
        self.regulation = None
        try:
            # 1) consigne envoyée au poêle
            if goal["temp"] is not None and goal["on"] is not False:
                await self._apply_setpoint(goal["temp"], ext, mode, transition)
            # 2) marche / arrêt
            if goal["on"] is False:
                if transition and stove.is_on():
                    await stove.turn_off()
                    self._action(f"Extinction ({goal['reason'].lower()})")
            elif goal["on"] is True:
                if ext is not None and mode == "onoff" and goal["temp"] is not None:
                    await self._thermostat(goal["temp"], ext)
                elif transition and not stove.is_on():
                    await stove.turn_on()
                    self._action(f"Allumage ({goal['reason'].lower()})")
            self.last_goal = key
            self.last_error = None
        except Exception as err:  # noqa: BLE001
            self.last_error = str(err)
            _LOGGER.warning("Automatisation : %s", err)

    async def _apply_setpoint(self, target, ext, mode, transition):
        stove = self.stove
        current = stove.target_temp()
        if ext is not None and mode == "offset":
            room = stove.room_temp()
            if room is None:
                return
            correction = max(-MAX_CORRECTION, min(MAX_CORRECTION, room - ext))
            setpoint = stove.round_target(target + correction)
            self.regulation = (
                f"Sonde du poêle {_fmt(room)} °C, thermomètre {_fmt(ext)} °C → "
                f"consigne poêle {_fmt(setpoint)} °C pour {_fmt(target)} °C dans la pièce"
            )
            due = transition or time.time() - self.last_correction >= CORRECTION_INTERVAL
            if setpoint != current and due:
                await stove.set_target(setpoint)
                self.last_correction = time.time()
                self._action(f"Consigne poêle corrigée à {_fmt(setpoint)} °C")
        elif ext is not None and mode == "onoff":
            # Le poêle chauffe franchement ; c'est le thermomètre qui décide de l'arrêt.
            setpoint = stove.round_target(target + 2)
            if setpoint != current:
                await stove.set_target(setpoint)
                self._action(f"Consigne poêle à {_fmt(setpoint)} °C (mode thermostat)")
        elif transition:
            setpoint = stove.round_target(target)
            if setpoint != current:
                await stove.set_target(setpoint)
                self._action(f"Consigne à {_fmt(setpoint)} °C")

    async def _thermostat(self, target, ext):
        stove = self.stove
        hyst = float(self.therm.get("hysteresis", 0.5))
        min_on = float(self.therm.get("min_on_minutes", 45)) * 60
        min_off = float(self.therm.get("min_off_minutes", 30)) * 60
        if stove.is_on():
            if ext >= target + hyst:
                if stove.on_duration() >= min_on:
                    await stove.turn_off()
                    self._action(f"Extinction : {_fmt(ext)} °C atteint (objectif {_fmt(target)} °C)")
                else:
                    wait = int((min_on - stove.on_duration()) / 60) + 1
                    self.regulation = f"Température atteinte, extinction dans {wait} min (durée minimale de marche)"
            else:
                self.regulation = f"Chauffe : {_fmt(ext)} °C / objectif {_fmt(target)} °C"
        else:
            if ext <= target - hyst:
                if stove.off_duration() >= min_off:
                    await stove.turn_on()
                    self._action(f"Allumage : {_fmt(ext)} °C (objectif {_fmt(target)} °C)")
                else:
                    wait = int((min_off - stove.off_duration()) / 60) + 1
                    self.regulation = f"Trop froid, allumage dans {wait} min (durée minimale d'arrêt)"
            else:
                self.regulation = f"En attente : {_fmt(ext)} °C / objectif {_fmt(target)} °C"

    def _action(self, text):
        self.last_action = f"{dt.datetime.now():%H:%M} · {text}"
        _LOGGER.info(text)

    def _record_history(self):
        now = time.time()
        if self.history and now - self.history[-1]["t"] < HISTORY_STEP:
            return
        goal = self.goal()
        self.history.append({
            "t": int(now),
            "room": self.stove.room_temp(),
            "ext": self.external_temp(),
            "goal": goal["temp"] if goal["on"] is not False else None,
            "on": self.stove.is_on(),
        })
        self.history = self.history[-HISTORY_POINTS:]
        self.store.save("history", self.history)

    # ---------------------------------------------------------------- état
    def state(self) -> dict:
        now = dt.datetime.now()
        goal = self.goal(now)
        nxt = None
        if self.program.get("enabled"):
            at, upcoming = next_change(self.program, now)
            override = self._override_active()
            if override:
                at = dt.datetime.fromtimestamp(override["until"])
                upcoming = desired(self.program, at)
            if at:
                day = "aujourd'hui" if at.date() == now.date() else (
                    "demain" if at.date() == now.date() + dt.timedelta(days=1) else DAYS[at.weekday()])
                nxt = {"at": at.isoformat(timespec="minutes"),
                       "text": f"{day} à {at:%H:%M} → {describe_goal(upcoming)}"}
        return {
            "program_enabled": bool(self.program.get("enabled")),
            "goal": {"on": goal["on"], "temp": goal["temp"], "reason": goal["reason"],
                     "text": describe_goal(goal)},
            "next": nxt,
            "override": self._override_active() is not None,
            "thermometer": {
                **self.thermometer.state(),
                "enabled": bool(self.therm.get("enabled")),
                "mode": self.therm.get("mode"),
                "name": self.therm.get("name"),
                "used": self.external_temp() is not None,
            },
            "regulation": self.regulation,
            "last_action": self.last_action,
            "error": self.last_error,
        }
