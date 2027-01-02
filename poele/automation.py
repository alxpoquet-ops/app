"""Programmation horaire et régulation par thermomètre externe."""

from __future__ import annotations

import datetime as dt
import logging
import time

from .combustion import Combustion
from .efficiency import SMOOTH_THERMOMETER, SMOOTH_WINDOW, Efficiency

_LOGGER = logging.getLogger(__name__)

DAYS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"]
CORRECTION_INTERVAL = 60 * 60  # secondes minimum entre deux corrections de consigne…
LOWER_INTERVAL = 20 * 60       # … sauf quand la pièce est nettement trop chaude ou trop froide
MAX_CORRECTION = 5.0           # °C
ABSENCE_DROP = 2.0             # °C de moins quand le bouton « Absence » est enfoncé
TOO_WARM = 0.5                 # °C de trop au thermomètre : puissance mini tout de suite
HEADROOM = 3.0                 # °C de réserve sur la consigne : c'est l'appli qui dose, le poêle ne se bride plus seul
FAST_BLOCKERS = ("draught", "device", "overheat")  # alarmes après lesquelles on ne chauffe plus à fond sans contrôle
FAST_GAP = 1.0                 # chauffe rapide : écart au thermomètre qui la déclenche…
FAST_GAP_AGAIN = 1.5           # … et qui la relance, une fois l'objectif déjà approché
FAST_MARGIN = 0.1              # on lève le pied un peu avant l'objectif…
FAST_SETTLE = 20 * 60          # après une chauffe rapide, la sonde du poêle met ce temps à redevenir représentative
FAST_LEAD = 5 / 60            # … en comptant ce que la pièce va encore gagner sur sa lancée (heures)
HISTORY_STEP = 5 * 60
HISTORY_POINTS = 7 * 24 * 12   # 7 jours, un point toutes les 5 min
FINE_STEP = 55                 # et un point par minute…
FINE_POINTS = 6 * 60           # … pour les 6 dernières heures (courbe précise)
POWER_INTERVAL = 20 * 60       # secondes minimum entre deux changements de puissance automatiques
SHORT_HEAT_MINUTES = 30   # pas d'allumage si le chauffage s'arrête avant
SHORT_HEAT_TEXT = "Allumage annulé : le chauffage s'arrête dans moins de 30 min"
POWER_BOOST_INTERVAL = 10 * 60 # … sauf pour monter quand il fait vraiment froid
POWER_RESERVE = 6              # modifications du jour gardées pour vous et le programme
MAX_REMOTE_RESETS = 2         # réarmements à distance au plus…
RESET_WINDOW = 12 * 3600      # …sur 12 h, ensuite vérification sur place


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


def next_change(program: dict, now: dt.datetime, limit_minutes: int = 8 * 24 * 60):
    """Prochain changement du programme (date, ce qui sera demandé)."""
    now = now.replace(second=0, microsecond=0)
    current = desired(program, now)
    key = (current["on"], current["temp"])
    t = now
    for _ in range(limit_minutes):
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
        self.absence = bool(saved.get("absence", False))
        self.override = saved.get("override")  # {"until": ts, "on": bool|None, "temp": float|None}
        self.history = store.load("history", []) or []
        self.fine = store.load("history_fine", []) or []
        self.journal = store.load("journal", []) or []   # dernières actions de l'appli (pour l'analyse)
        self.last_goal = None
        self.last_correction = 0.0
        self.corrected = False      # la consigne du poêle a été décalée d'après le thermomètre
        self.last_action: str | None = None
        self.last_error: str | None = None
        self.regulation: str | None = None
        self.efficiency = Efficiency(store)
        self.fast = False           # chauffe rapide en cours
        self.headroom = 0.0         # réserve en place sur la consigne du poêle
        self.source = None          # sonde qui compte : thermomètre ou poêle
        self.fast_last = 0.0        # dernière minute de chauffe rapide
        self.fast_done = None       # objectif déjà approché par une chauffe rapide
        self.fast_ended = False     # vient de finir : consigne et puissance normales tout de suite
        self.preheat_for = None     # créneau (timestamp) pour lequel le préchauffage a démarré
        self.pause_for = None       # pause courte en cours (fin, timestamp)
        self.power_hold_until = saved.get("power_hold_until")
        self.last_power_change = 0.0
        self.power_note: str | None = None
        self._next_cache = {}
        self.pending_on = None      # allumage demandé mais refusé pour l'instant par le poêle (timestamp)
        self.ignition_check = None  # vérifier que l'allumage a bien démarré
        self.ign_attempts = 0       # ordres d'allumage envoyés (le cloud en perd parfois)
        self.saw_start = False      # le poêle a-t-il commencé son allumage ?
        self.off_check = None       # {"t", "n"} : vérifier que l'ordre d'extinction a été pris
        self.final_seen = False     # nettoyage final observé après l'extinction
        self.air_restore = None     # {clé: valeur} : réglage d'air à remettre après la fin de chauffe
        self.preheat_eval = None    # {"at", "target", "delta", "reached"} : bilan du préchauffage en cours
        self.notice: str | None = None
        self.burnout = None         # fin de chauffe en cours : {"until": ts, "reason": str}
        self.ash_watch = None       # surveillance du refroidissement des cendres (timestamp d'extinction)
        self.mild_since = None
        self.mild_pause = None      # objectif (°C) pendant une pause intersaison
        self.alarm_active = False   # une alarme est-elle en cours (pour la noter une seule fois) ?
        self.alarm_episode = 0      # +1 à chaque nouvelle alarme (notification du téléphone)
        self.alarm_log = store.load("alarms", []) or []   # [{"t", "title", "label"}]
        self.reset_at = None        # dernier réarmement à distance
        self.combustion = Combustion(self)
        stove.listeners.append(self.tick)

    # ------------------------------------------------------------ réglages
    def _save_state(self):
        self.store.save("automation", {
            "manual_target": self.manual_target,
            "manual_heat": self.manual_heat,
            "override": self.override,
            "power_hold_until": self.power_hold_until,
            "absence": self.absence,
        })

    def update_settings(self, settings: dict):
        before = self.program
        self.store.save_settings(settings)
        self.settings = self.store.settings()
        if self.program != before:
            # Seul un nouveau programme annule votre réglage manuel : changer la ville ou le thermomètre ne doit
            # pas rallumer un poêle que vous avez éteint.
            self.override = None
            self.last_goal = None  # réappliquer immédiatement
            self.preheat_for = self.pause_for = None
        self.last_correction = 0.0
        self._next_cache = {}
        self._save_state()
        self.stove.request_refresh()

    @property
    def program(self):
        return self.settings["program"]

    @property
    def therm(self):
        return self.settings["thermometer"]

    @property
    def eco(self):
        return self.settings["economy"]

    def control_temp(self):
        """Température qui compte : le thermomètre s'il répond, sinon la sonde du poêle (corrigée si l'écart
        avec le thermomètre est connu)."""
        ext = self.external_temp()
        if ext is None:
            ext = self.estimated_temp()
        return ext if ext is not None else self.stove.room_temp()

    def estimated_temp(self):
        """Thermomètre muet (téléphone hors de portée…) : la sonde du poêle corrigée de son écart appris."""
        if not self.therm.get("enabled") or self.external_temp() is not None:
            return None
        probe = self.stove.room_temp()
        bias = self.efficiency.probe_bias(self.stove.phase())
        return None if probe is None or bias is None else round(probe - bias, 1)

    def precision(self, hours=24):
        """Écart à l'objectif quand il ne change pas depuis 1 h 30 (hors montées en température)."""
        since = time.time() - hours * 3600
        errs, same, last = [], 0, None
        for h in self.history:
            if h["t"] < since:
                continue
            goal = h.get("goal")
            room = h.get("ext") if h.get("ext") is not None else h.get("room")
            if goal is None or room is None or not h.get("on", True):  # poêle éteint : rien à juger
                same, last = 0, None
                continue
            same = same + 1 if goal == last else 0
            last = goal
            if same >= 18:
                errs.append(room - goal)
        if len(errs) < 12:
            return None
        n = len(errs)
        return {"mae": round(sum(abs(e) for e in errs) / n, 2), "within": round(100 * sum(abs(e) <= 0.5 for e in errs) / n),
                "bias": round(sum(errs) / n, 2), "hours": round(n * HISTORY_STEP / 3600, 1)}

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
    def goal(self, now: dt.datetime | None = None, commit: bool = False) -> dict:
        """Objectif réel : le programme (ou le réglage manuel), optimisé pour consommer moins."""
        now = now or dt.datetime.now()
        return self._optimize(self.base_goal(now), now, commit)

    def _away(self, goal):
        """Absence : même programme, 2 °C de moins (les réglages eux-mêmes ne changent pas)."""
        if not self.absence or not goal or goal.get("on") is False or goal.get("temp") is None:
            return goal
        lo, _, _ = self.stove.target_limits()
        temp = float(goal["temp"])
        return {**goal, "temp": min(temp, max(float(lo), temp - ABSENCE_DROP))}

    def base_goal(self, now: dt.datetime) -> dict:
        return self._away(self._usual_goal(now))

    def _usual_goal(self, now: dt.datetime) -> dict:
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

    # ----------------------------------------------------------- économies
    def _next(self, at: dt.datetime, limit=8 * 24 * 60):
        key = (at.replace(second=0, microsecond=0), limit)
        if key not in self._next_cache:
            if len(self._next_cache) > 8:
                self._next_cache = {}
            self._next_cache[key] = next_change(self.program, at, limit)
        when, upcoming = self._next_cache[key]
        return when, self._away(upcoming)

    def _optimize(self, goal: dict, now: dt.datetime, commit: bool) -> dict:
        """Préchauffage et pause courte (seulement quand le programme pilote). Jamais d'arrêt avant l'heure de fin :
        la pièce doit être à la bonne température jusqu'au bout du créneau."""
        if not self.program.get("enabled") or self._override_active():
            if commit:
                self.preheat_for = self.pause_for = None
            return goal
        eco = self.eco
        at, upcoming = self._next(now)
        if at is None:
            return goal
        at_ts = at.timestamp()
        if commit:  # un verrou ne vaut que pour le changement qui l'a déclenché
            for name in ("preheat_for", "pause_for"):
                if getattr(self, name) not in (None, at_ts):
                    setattr(self, name, None)
        left = (at - now).total_seconds() / 60
        hhmm = at.strftime("%H:%M")
        room = self.control_temp()
        cur_on, cur_temp = goal["on"], goal["temp"]
        up_on, up_temp = upcoming["on"], upcoming["temp"]
        stove_on = self.stove.is_on()

        # 1) Préchauffage : allumer un temps fixe avant le créneau (1 h 30 par défaut, réglable),
        #    sauf si la pièce est déjà à température.
        warmer = up_on and up_temp is not None and (cur_on is False or cur_temp is None or cur_temp < up_temp - 0.4)
        if eco.get("anticipate") and warmer:
            lead = None
            if room is None or room < up_temp - 0.3:
                lead = float(eco.get("preheat_minutes", 90))
            if self.preheat_for == at_ts or (lead is not None and left <= lead):
                if commit and self.preheat_for != at_ts:
                    self.preheat_for = at_ts
                    self.preheat_eval = {"at": at_ts, "target": float(up_temp), "reached": None,
                                         "delta": float(up_temp) - room if room is not None else 1.0}
                    self._action(f"Préchauffage : {int(left)} min d'avance pour {_fmt(up_temp)} °C à {hhmm}")
                return {"on": True, "temp": up_temp,
                        "reason": f"Préchauffage pour {_fmt(up_temp)} °C à {hhmm}", "eco": "preheat"}

        # 2) Pause courte : ne pas éteindre pour rallumer peu après.
        pause = float(eco.get("min_pause_minutes", 60))
        if cur_on is False and up_on and pause > 0 and left <= pause and (stove_on or self.pause_for == at_ts):
            temp = max(5.0, float(up_temp if up_temp is not None else 19) - float(eco.get("pause_drop", 2)))
            if commit:
                self.pause_for = at_ts
            return {"on": True, "temp": temp, "eco": "pause",
                    "reason": f"Pause courte : maintien à {_fmt(temp)} °C jusqu'à {hhmm} (évite un rallumage)"}

        return goal

    def _update_fast(self, goal: dict):
        """Chauffe rapide : loin de l'objectif, pleine puissance et consigne haute (sinon le poêle se bride dès que
        sa sonde, dans l'air chaud, est satisfaite). Seulement avec le thermomètre, qui dit quand lever le pied."""
        stove, ext, target = self.stove, self.external_temp(), goal.get("temp")
        was = self.fast
        if not stove.is_on():
            self.fast_done = None
        if (not self.eco.get("fast_heat") or not self.eco.get("auto_power") or ext is None or target is None
                or goal.get("on") is False or self.burnout or self.combustion.purge or self.power_hold_until
                or stove.phase() not in ("starting", "heating")):
            self.fast = False
        else:
            gap = float(target) - ext
            if self.fast:
                if gap - max(0.0, self.efficiency.rise()) * FAST_LEAD <= FAST_MARGIN:
                    self.fast, self.fast_done = False, target
            elif gap >= (FAST_GAP_AGAIN if self.fast_done == target else FAST_GAP):
                budget = stove.write_budget()
                self.fast = budget["used"] < budget["limit"] - POWER_RESERVE - 4 and not self._heat_ends_soon()
        if self.fast and not was:
            self._action(f"Chauffe rapide : pièce à {_fmt(round(ext, 1))} °C, objectif {_fmt(target)} °C")
        self.fast_ended = was and not self.fast
        if self.fast or was:
            self.fast_last = time.time()

    async def _auto_power(self, goal: dict, ext):
        """Puissance la plus basse qui tient l'objectif : fumées moins chaudes, meilleur rendement."""
        stove = self.stove
        self.power_note = None
        if not self.eco.get("auto_power") or stove.register("power_set") is None:
            return
        if stove.phase() != "heating" or goal.get("on") is False or goal.get("temp") is None:
            self.efficiency.pi_reset()
            return
        if self.burnout:
            self.power_note = "Fin de chauffe : puissance minimale pour brûler les granulés restants"
            return
        if self.combustion.purge:
            until = dt.datetime.fromtimestamp(self.combustion.purge["until"])
            self.power_note = f"Décrassage : puissance {self.combustion.purge['power']} jusqu'à {until:%H:%M}"
            return
        if self.power_hold_until and time.time() < self.power_hold_until:
            self.power_note = "Puissance choisie à la main : l'automatique reprend au prochain changement de programme"
            return
        room = ext if ext is not None else stove.room_temp()
        if room is None:
            return
        pmin, pmax = stove.power_limits()
        if self.fast:
            self.efficiency.pi_reset()
            self.power_note = f"Chauffe rapide : puissance {pmax} jusqu'à l'approche de {_fmt(goal['temp'])} °C"
            if stove.values.get("power_set") != pmax:
                await stove.set_power(pmax)
                self.last_power_change = time.time()
                self._action(f"Puissance {pmax} (chauffe rapide)")
            return
        target = float(goal["temp"])
        # moyenne 40 min (la sonde du poêle bouge vite), 15 min avec le thermomètre
        smooth = self.efficiency.smoothed(
            window=SMOOTH_WINDOW if self.external_temp() is None else SMOOTH_THERMOMETER)
        if smooth is not None:
            room = smooth
        gap = target - room
        current = stove.values.get("power_set")
        pi = self.efficiency.pi_power(target, room)
        want = pi["power"]
        if isinstance(current, (int, float)):
            cur = int(current)
            if self.external_temp() is not None and gap <= -TOO_WARM:
                want = pmin                   # nettement trop chaud : inutile d'attendre un cran d'écart
            elif abs(pi["u"] - cur) < 1.0:
                want = cur                    # assez proche : on ne touche à rien (moins de modifications)
            elif want > cur + 1 and gap < 1.5:
                want = cur + 1                # on monte d'un cran à la fois, sauf s'il fait vraiment froid
        sign = "+" if gap > 0 else ""
        self.power_note = (f"Puissance auto : {want} sur {pmax} (écart {sign}{_fmt(round(gap, 1))} °C ; "
                           f"il en faut ≈ {_fmt(round(pi['hold'], 1))} pour tenir {_fmt(target)} °C)")
        if isinstance(current, (int, float)) and int(current) == want:
            return
        since = time.time() - self.last_power_change
        boost = isinstance(current, (int, float)) and want > current and gap > 2 and since >= POWER_BOOST_INTERVAL
        if since < POWER_INTERVAL and not boost and not self.fast_ended:
            return
        budget = stove.write_budget()
        if budget["used"] >= budget["limit"] - POWER_RESERVE:
            self.power_note += " · en pause (limite de modifications du jour)"
            return
        await stove.set_power(want)
        self.last_power_change = time.time()
        before = _fmt(current) if isinstance(current, (int, float)) else "?"
        self._action(f"Puissance {before} → {want} (écart {sign}{_fmt(round(gap, 1))} °C)")

    def _heat_target(self):
        g = self.goal()
        return float(g["temp"]) if g["on"] is not False and g["temp"] is not None else None

    def prediction(self):
        """« 21 °C vers 07:40 » : quand la pièce sera chaude à la puissance actuelle (modèle appris)."""
        stove, target, room = self.stove, self._heat_target(), self.control_temp()
        if self.burnout or stove.phase() not in ("starting", "heating") or target is None or room is None or room >= target - 0.2:
            return None
        level = stove.power_level() or stove.power_limits()[1]
        minutes = self.efficiency.eta_minutes(target, room, level)
        if minutes is None:
            return f"À cette puissance, la pièce n'atteindra pas {_fmt(target)} °C"
        if stove.phase() == "starting":
            minutes += 10
        at = dt.datetime.now() + dt.timedelta(minutes=minutes)
        return f"{_fmt(target)} °C prévus vers {at:%H:%M}"

    def efficiency_state(self) -> dict:
        stove = self.stove
        pmin, pmax = stove.power_limits()
        ctx = {
            "program": self.program, "therm_used": self.external_temp() is not None,
            "probe": stove.room_temp(), "ext": self.external_temp(), "room": self.control_temp(),
            "phase": stove.phase(), "level": stove.power_level(), "pmin": pmin, "pmax": pmax,
            "flue": stove.flue_temp(),
            "target": self._heat_target(),
        }
        report = self.efficiency.report(self.eco, ctx)
        temps = [{"label": "Pièce (sonde du poêle)", "value": stove.room_temp()}]
        if self.therm.get("enabled"):
            temps.append({"label": self.therm.get("name") or "Thermomètre", "value": self.external_temp()})
        if report["outdoor"]:
            temps.append({"label": "Extérieur (météo)", "value": report["outdoor"]["temp"]})
        for t in stove.temperatures():
            if t["key"] not in ("temp_air_get",):
                temps.append({"label": t["label"], "value": t["value"]})
        report["temperatures"] = temps
        return report

    def mark_cleaned(self):
        self.efficiency.mark_cleaned()

    async def update_outdoor(self, client):
        await self.efficiency.update_outdoor(client, self.eco.get("city", ""))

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
        self.absence = False  # une température choisie à la main compte telle quelle
        self._action(f"Vous : consigne {_fmt(temp)} °C")
        until = self._hold_until()
        if until:
            self.override = {**(self._override_active() or {}), "until": until, "temp": temp}
        self._save_state()
        if self.external_temp() is None:
            await self.stove.set_target(temp)  # pas de thermomètre : consigne directe
        self.stove.request_refresh()  # l'automatisme repasse après la relecture du poêle

    async def user_power_level(self, level: int):
        """Puissance choisie à la main : respectée jusqu'au prochain changement du programme."""
        self.power_hold_until = self._hold_until() or time.time() + 3 * 3600
        self._action(f"Vous : puissance {int(level)}")
        self._save_state()
        await self.stove.set_power(int(level))

    async def user_reset_alarm(self, relight: bool = False):
        """Réarme l'alarme à distance (si le poêle et le type d'alarme le permettent), puis rallume si demandé."""
        stove = self.stove
        info = stove.alarm_info()
        if not info:
            raise ValueError("Aucune alarme en cours.")
        if info["safety"]:
            raise ValueError(f"{info['title']} : alarme de sécurité, vérification sur place obligatoire. "
                            "Réarmez-la sur le poêle une fois la cause corrigée.")
        now = time.time()
        recent = [e for e in self.alarm_log if e.get("reset") and now - e["reset"] < RESET_WINDOW]
        if len(recent) >= MAX_REMOTE_RESETS:
            raise ValueError("Déjà deux réarmements à distance en 12 h : allez voir le poêle sur place "
                            "(brasier, granulés, conduit) avant de le rallumer.")
        await stove.reset_alarm()
        self.reset_at = now
        self.alarm_active = False  # si l'alarme revient, c'est une nouvelle alarme
        if self.alarm_log:
            self.alarm_log[-1]["reset"] = now
            self.store.save("alarms", self.alarm_log)
        self.pending_on = now if relight else None
        self.notice = ("Alarme réarmée : le poêle se rallumera dès qu'il sera prêt." if relight
                       else "Alarme réarmée : vous pouvez rallumer le poêle.")
        self._action(f"Alarme réarmée à distance ({info['title']})" + (", rallumage demandé" if relight else ""))
        stove.request_refresh()

    def _track_alarm(self):
        """Note chaque nouvelle alarme (historique, notification)."""
        info = self.stove.alarm_info()
        if info and not self.alarm_active:
            self.alarm_active = True
            self.alarm_episode += 1
            self.alarm_log.append({"t": time.time(), "title": info["title"], "label": info["label"]})
            self.alarm_log = self.alarm_log[-20:]
            self.store.save("alarms", self.alarm_log)
            self._action(f"Alarme : {info['title']}" + (f" ({info['label']})" if info["label"] else ""))
            if info["kind"] in FAST_BLOCKERS and self.eco.get("fast_heat"):
                self.settings["economy"]["fast_heat"] = False
                self.store.save_settings(self.settings)
                self._action("Chauffe rapide coupée : à réactiver après contrôle du conduit et de l'extracteur")
        elif not info and self.alarm_active:
            self.alarm_active = False

    def alarms_state(self):
        now = time.time()
        used = sum(1 for e in self.alarm_log if e.get("reset") and now - e["reset"] < RESET_WINDOW)
        return {
            "episode": self.alarm_episode,
            "resets_left": max(0, MAX_REMOTE_RESETS - used),
            "log": [{"at": dt.datetime.fromtimestamp(e["t"]).strftime("%d/%m %H:%M"), "title": e["title"],
                     "label": e.get("label"), "reset": bool(e.get("reset"))} for e in reversed(self.alarm_log[-10:])],
        }

    async def user_power(self, on: bool, now: bool = False):
        self.manual_heat = bool(on)
        until = self._hold_until()
        if until:
            self.override = {**(self._override_active() or {}), "until": until, "on": bool(on)}
            if not on:
                self.override["temp"] = None
        self._save_state()
        thermostat = self.external_temp() is not None and self.therm.get("mode") == "onoff"
        self.notice = None
        self.mild_pause = self.mild_since = None
        if on:
            self.burnout = None
            if thermostat:
                pass  # le thermostat allumera le poêle si la pièce est trop froide
            elif not self.stove.is_on():
                await self._turn_on("demandé")
        else:
            self.pending_on = None
            if self.burnout and now:
                self.burnout["until"] = 0  # « Éteindre tout de suite »
                await self._finish_burnout()
            elif self.stove.is_on():
                await self._turn_off("demandé", immediate=now)
        self.last_goal = None
        self.stove.request_refresh()

    # ---------------------------------------------------- allumer / éteindre
    async def _turn_on(self, reason: str):
        """Allume si le poêle l'accepte ; sinon explique et allume dès que possible."""
        stove = self.stove
        self.burnout = None
        if stove.phase() == "alarm":
            self.pending_on = None
            self.notice = stove.why_not_on()
            return False
        if not stove.can_turn_on():
            if not self.pending_on:
                self.pending_on = time.time()
                self._action(f"Allumage en attente ({reason}) : le poêle n'est pas encore prêt")
            self.notice = stove.why_not_on()
            return False
        await stove.turn_on()
        self.pending_on = None
        self.ash_watch = None
        self.off_check = None
        self.ignition_check = time.time()
        self.ign_attempts, self.saw_start = 1, False
        self.notice = None
        self._action(f"Allumage ({reason})")
        return True

    async def _turn_off(self, reason: str, immediate: bool = False):
        """Éteint ; avec la fin de chauffe propre, passe d'abord à la puissance mini."""
        stove = self.stove
        self.pending_on = None
        eco = self.eco
        minutes = float(eco.get("burnout_minutes", 15))
        if (not immediate and eco.get("clean_shutdown") and minutes > 0 and stove.phase() == "heating"
                and stove.register("power_set") is not None):
            if self.burnout:
                return
            pmin, _ = stove.power_limits()
            current = stove.values.get("power_set")
            budget = stove.write_budget()
            if isinstance(current, (int, float)) and int(current) != pmin and budget["used"] < budget["limit"] - 2:
                await stove.set_power(pmin)
            await self._boost_air()
            self.burnout = {"until": time.time() + minutes * 60, "reason": reason}
            at = dt.datetime.fromtimestamp(self.burnout["until"]).strftime("%H:%M")
            self._action(f"Fin de chauffe ({reason}) : puissance mini, extinction à {at}")
            return
        await stove.turn_off()
        self.burnout = None
        self._after_off()
        self._action(f"Extinction ({reason})")

    async def _finish_burnout(self):
        if self.burnout and time.time() >= self.burnout["until"]:
            reason = self.burnout["reason"]
            self.burnout = None
            if self.stove.is_on():
                await self.stove.turn_off()
                self._after_off()
                self._action(f"Extinction ({reason}) : le poêle souffle pour finir de brûler le brasier")

    def _after_off(self):
        self.ash_watch = time.time()
        self.ignition_check = None
        self.final_seen = False
        self.off_check = {"t": time.time(), "n": 1}

    async def _boost_air(self):
        """Fin de chauffe : un cran d'air de combustion en plus (si le poêle le permet) pour bien tout brûler."""
        if not self.eco.get("boost_air", True) or self.air_restore:
            return
        for reg in self.stove.air_registers():
            value, top = reg["value"], reg["max"]
            budget = self.stove.write_budget()
            if value is None or top is None or value >= top or budget["used"] >= budget["limit"] - POWER_RESERVE:
                continue
            new = min(float(top), float(value) + (reg["step"] or 1))
            await self.stove.write({reg["key"]: new})
            self.air_restore = {reg["key"]: value}
            self._action(f"Fin de chauffe : air renforcé ({reg['label']} {_fmt(value)} → {_fmt(new)})")
            return

    async def _restore_air(self):
        restore, self.air_restore = self.air_restore, None
        try:
            await self.stove.write(restore)
        except Exception as err:  # noqa: BLE001
            self.air_restore = restore
            _LOGGER.info("Réglage d'air non remis : %s", err)

    async def _check_commands(self):
        """Vérifie que les ordres ont été suivis ; un ordre perdu en route est renvoyé (3 essais au plus)."""
        stove, now = self.stove, time.time()
        phase = stove.phase()
        if self.ignition_check:
            if phase in ("starting", "heating", "idle"):
                self.saw_start = True
            if now - self.ignition_check > 240:
                if phase == "off" and not self.saw_start:
                    if self.ign_attempts < 3 and stove.can_turn_on():
                        # Le poêle n'a même pas commencé : l'ordre s'est perdu, aucun granulé chargé → on renvoie.
                        self.ign_attempts += 1
                        await stove.turn_on()
                        self.ignition_check = now
                        self._action(f"Le poêle n'a pas réagi à l'allumage : nouvel essai ({self.ign_attempts}/3)")
                        return
                    self.notice = ("Le poêle n'a pas réagi à l'ordre d'allumage (3 essais). Vérifiez qu'il est "
                                   "en ligne dans Easy Connect Plus et qu'aucune alarme n'est affichée.")
                elif phase == "off":
                    self.notice = ("Le poêle a essayé de s'allumer mais le feu n'a pas pris. Vérifiez sur le poêle : "
                                   "granulés dans le réservoir, brasier vide et bien en place, porte et cendrier fermés.")
                self.ignition_check = None
        if self.off_check and now - self.off_check["t"] > 180:
            still_on = phase in ("starting", "heating", "idle", "cleaning") and stove.values.get("status_get") != 6
            if still_on and self.off_check["n"] < 3:
                self.off_check = {"t": now, "n": self.off_check["n"] + 1}
                await stove.turn_off()
                self._action(f"Le poêle n'a pas pris l'ordre d'extinction : nouvel essai ({self.off_check['n']}/3)")
            else:
                if still_on:
                    self.notice = "Le poêle n'a pas pris l'ordre d'extinction (3 essais) : éteignez-le sur le poêle."
                self.off_check = None

    def _check_preheat(self):
        """À l'heure du créneau : la température atteinte est notée dans le journal."""
        e = self.preheat_eval
        if not e:
            return
        room, now = self.control_temp(), time.time()
        if now < e["at"]:
            if room is not None and room >= e["target"] - 0.2 and e["reached"] is None:
                e["reached"] = now
            return
        self.preheat_eval = None
        if now - e["at"] > 900:
            return  # trou dans les mesures : pas de bilan
        at = dt.datetime.fromtimestamp(e["at"]).strftime("%H:%M")
        self._action(f"Préchauffage : {_fmt(room)} °C à {at} pour un objectif de {_fmt(e['target'])} °C")

    def preheat_plan(self):
        """« Allumage prévu vers 05:40 pour 20 °C à 07:00 » (programme actif, créneau plus chaud à venir)."""
        if not self.program.get("enabled") or self._override_active() or not self.eco.get("anticipate"):
            return None
        now = dt.datetime.now()
        at, upcoming = self._next(now)
        room = self.control_temp()
        if at is None or not upcoming["on"] or upcoming["temp"] is None or room is None:
            return None
        cur = self.base_goal(now)
        target = float(upcoming["temp"])
        if not (cur["on"] is False or cur["temp"] is None or cur["temp"] < target - 0.4):
            return None
        if self.preheat_for == at.timestamp():
            return f"Préchauffage en cours pour {_fmt(target)} °C à {at:%H:%M}"
        if room >= target - 0.3:
            return None
        lead = float(self.eco.get("preheat_minutes", 90))
        start = at - dt.timedelta(minutes=lead)
        day = "" if start.date() == now.date() else "demain "
        return f"Allumage prévu {day}vers {start:%H:%M} pour {_fmt(target)} °C à {at:%H:%M}"

    def _ash_state(self):
        """Refroidissement après extinction : quand peut-on vider le brasier ?"""
        if not self.ash_watch:
            return None
        stove = self.stove
        elapsed = (time.time() - self.ash_watch) / 60
        if stove.phase() in ("starting", "heating") and elapsed > 3:
            self.ash_watch = None       # rallumé : plus rien à surveiller
            return None
        flue = stove.flue_temp()
        if elapsed > 6 * 60:
            self.ash_watch = None
            return None
        cleaning = stove.values.get("status_get") == 6 or "CLEAN" in (stove.status_eng() or "")
        if cleaning:
            self.final_seen = True
        stopped = stove.phase() == "off" and not cleaning
        # Prudence : même fumées froides, on attend au moins 45 min (2 h sans sonde de fumées).
        cold = stopped and ((flue is not None and flue <= 45 and elapsed >= 45) or (flue is None and elapsed >= 120))
        return {"cold": cold, "flue": flue, "minutes": int(elapsed), "cleaning": cleaning,
                "final": self.final_seen and stopped}

    def user_absence(self, on: bool):
        """Bouton « Absence » : 2 °C de moins, jusqu'à ce qu'on rappuie."""
        if bool(on) == self.absence:
            return
        self.absence = bool(on)
        self._save_state()
        temp = self.goal()["temp"]
        now = f" : {_fmt(temp)} °C" if temp is not None else ""
        self._action(f"Vous : absence{now}" if on else f"Vous : retour d'absence{now}")
        self.stove.request_refresh()

    def cancel_override(self):
        self.override = None
        self.power_hold_until = None
        self.last_goal = None
        self._save_state()
        self.stove.request_refresh()

    # ------------------------------------------------------------- boucle
    def _heat_ends_soon(self) -> bool:
        """Le chauffage s'arrête dans moins de 30 min : l'allumage (15-20 min) ne servirait à rien."""
        later = dt.datetime.now() + dt.timedelta(minutes=SHORT_HEAT_MINUTES)
        return self.goal(later)["on"] is False

    async def tick(self):
        """Appelé après chaque lecture du poêle (une seule à la fois : un rafraîchissement
        demandé pendant la lecture automatique ne doit pas envoyer deux fois le même ordre)."""
        if self._ticking:
            return
        self._ticking = True
        try:
            await self._tick()
        finally:
            self._ticking = False

    async def _tick(self):
        stove = self.stove
        goal = self.goal(commit=True)
        self._sample(goal)
        self._record_history(goal)
        self._track_alarm()
        if stove.phase() in ("alarm", "unknown"):
            if stove.phase() == "alarm":
                self.burnout = None
                self.combustion.on_alarm()
                if not (self.reset_at and time.time() - self.reset_at < 300):
                    self.pending_on = None  # (juste après un réarmement, le poêle peut encore afficher l'alarme)
                    self.notice = stove.why_not_on()
            return
        if self.notice and stove.phase() in ("starting", "heating"):
            self.notice = None
        if self.power_hold_until and time.time() >= self.power_hold_until:
            self.power_hold_until = None
            self._save_state()
        key = (goal["on"], goal["temp"])
        transition = key != self.last_goal
        ext = self.external_temp()
        estimated = False
        if ext is None:
            ext = self.estimated_temp()
            estimated = ext is not None
        mode = self.therm.get("mode")
        self.regulation = None
        try:
            # 0) commandes en attente : allumage refusé, fin de chauffe, démarrage raté
            if goal["on"] is False:
                self.pending_on = None
            if self.pending_on:
                if time.time() - self.pending_on > 2 * 3600:
                    self.pending_on = None
                elif stove.can_turn_on():
                    if self._heat_ends_soon():
                        self.pending_on = None
                        self._action(SHORT_HEAT_TEXT)
                    else:
                        await self._turn_on("en attente")
            if self.burnout:
                wants_heat = goal["on"] is True and transition
                if wants_heat:
                    self.burnout = None
                    self._action("Fin de chauffe annulée : le programme redemande du chauffage")
                else:
                    await self._finish_burnout()
            await self._check_commands()
            self._check_preheat()
            if self.air_restore and not self.burnout:
                await self._restore_air()
            self._update_fast(goal)
            # 1) consigne envoyée au poêle
            if goal["temp"] is not None and goal["on"] is not False:
                await self._apply_setpoint(goal["temp"], ext, mode, transition)
            # 2) marche / arrêt
            if goal["on"] is False:
                if transition and stove.is_on() and not self.burnout:
                    # fin de créneau : arrêt à l'heure dite, sans fin de chauffe avant (le poêle souffle
                    # et finit son brasier pendant son extinction)
                    await self._turn_off(goal["reason"].lower(), immediate=True)
            elif goal["on"] is True:
                if ext is not None and mode == "onoff" and goal["temp"] is not None:
                    await self._thermostat(goal["temp"], ext)
                elif transition and not stove.is_on():
                    if self._heat_ends_soon():
                        self._action(SHORT_HEAT_TEXT)
                    elif (self.last_goal is not None and self.external_temp() is not None and goal["temp"] is not None
                            and self.eco.get("mild_cycle") and ext > goal["temp"]):
                        self.mild_pause = float(goal["temp"])  # déjà assez chaud : il s'allumera quand il le faudra
                    else:
                        await self._turn_on(goal["reason"].lower())
            # 2 bis) pièce trop chaude depuis un moment : pause
            await self._mild_cycle(goal, ext, mode)
            # 2 ter) combustion : décrassage, air et granulés
            await self.combustion.run(goal)
            # 3) puissance
            await self._auto_power(goal, ext)
            if estimated and self.regulation:
                self.regulation += " · thermomètre muet : sonde du poêle corrigée de son écart appris"

            self.last_goal = key
            self.last_error = None
        except Exception as err:  # noqa: BLE001
            self.last_error = str(err)
            _LOGGER.warning("Automatisation : %s", err)

    async def _apply_setpoint(self, target, ext, mode, transition):
        stove = self.stove
        if self.combustion.purge:
            if not transition:
                return  # décrassage : la consigne est montée exprès, on n'y touche pas
            self.combustion.purge = None  # le programme change : le décrassage s'arrête
            self.last_power_change = 0.0
        current = stove.target_temp()
        if self.fast:
            setpoint = stove.round_target(target + MAX_CORRECTION)
            self.corrected, self.headroom = True, HEADROOM
            self.regulation = f"Chauffe rapide : poêle réglé à {_fmt(setpoint)} °C le temps d'approcher {_fmt(target)} °C au thermomètre"
            if setpoint != current:
                await stove.set_target(setpoint)
                self._action(f"Consigne poêle à {_fmt(setpoint)} °C (chauffe rapide)")
            return
        transition = transition or self.fast_ended
        if ext is not None and mode == "offset":
            await self._offset_setpoint(target, ext, transition, current)
        elif ext is not None and mode == "onoff":
            # Le poêle chauffe franchement ; c'est le thermomètre qui décide de l'arrêt.
            setpoint = stove.round_target(target + 2)
            self.corrected = True
            if setpoint != current:
                await stove.set_target(setpoint)
                self._action(f"Consigne poêle à {_fmt(setpoint)} °C (mode thermostat)")
        elif transition or self.corrected:
            # (thermomètre muet et écart inconnu : le poêle reprend la consigne exacte, il ne doit pas surchauffer)
            setpoint = stove.round_target(target)
            if setpoint != current:
                await stove.set_target(setpoint)
                self._action(f"Consigne à {_fmt(setpoint)} °C")
            self.corrected = False

    def _headroom(self, target, ext) -> float:
        """Réserve sur la consigne. La sonde du poêle prend 3 à 5 °C de trop en quelques minutes : sans réserve, il
        repasse à puissance 1 alors que la pièce est encore froide, puis repart, etc. Aucune réserve si l'appli ne
        dose pas elle-même la puissance, si le thermomètre se tait, ou si la pièce est déjà trop chaude."""
        if (self.external_temp() is None or not self.eco.get("auto_power") or self.power_hold_until
                or self.stove.register("power_set") is None):
            return 0.0
        if self.headroom:
            return 0.0 if ext >= target + 1 else HEADROOM
        return HEADROOM if ext <= target + 0.3 else 0.0

    async def _offset_setpoint(self, target, ext, transition, current):
        """Consigne du poêle = objectif + écart moyen entre sa sonde et le thermomètre. La sonde du poêle gagne et
        perd plusieurs degrés à chaque cycle : l'écart est moyenné sur 1 h, sinon la consigne danserait avec elle
        (et userait la limite de modifications du jour)."""
        stove = self.stove
        probe = stove.room_temp()
        if probe is None:
            return
        offset = self.efficiency.heating_offset()
        if offset is None:
            offset = probe - ext
        headroom = self._headroom(target, ext)
        transition = transition or (self.headroom > 0 and not headroom)  # retirer la réserve n'attend pas
        setpoint = stove.round_target(target + max(-MAX_CORRECTION, min(MAX_CORRECTION, offset + headroom)))
        self.regulation = (f"Thermomètre {_fmt(round(ext, 1))} °C, sonde du poêle {_fmt(probe)} °C → poêle réglé à "
                           f"{_fmt(setpoint)} °C pour {_fmt(target)} °C dans la pièce")
        self.corrected = True
        if current is not None and not transition:
            lower = setpoint < current and ext >= target + 0.5
            budget = stove.write_budget()
            if (abs(setpoint - current) < 1 or not stove.is_on()
                    or time.time() - self.last_correction < (LOWER_INTERVAL if lower or ext <= target - 1 else CORRECTION_INTERVAL)
                    or (not lower and budget["used"] >= budget["limit"] - POWER_RESERVE)):
                return
        if setpoint != current:
            await stove.set_target(setpoint)
            self.last_correction = time.time()
            self.headroom = headroom
            self._action(f"Consigne poêle corrigée à {_fmt(setpoint)} °C (pièce à {_fmt(round(ext, 1))} °C)")

    async def _thermostat(self, target, ext):
        stove = self.stove
        hyst = float(self.therm.get("hysteresis", 0.5))
        min_on = float(self.therm.get("min_on_minutes", 45)) * 60
        min_off = float(self.therm.get("min_off_minutes", 30)) * 60
        if stove.is_on():
            if ext >= target + hyst:
                if stove.on_duration() >= min_on:
                    await self._turn_off(f"{_fmt(ext)} °C atteint, objectif {_fmt(target)} °C")
                else:
                    wait = int((min_on - stove.on_duration()) / 60) + 1
                    self.regulation = f"Température atteinte, extinction dans {wait} min (durée minimale de marche)"
            else:
                if self.burnout and ext <= target - hyst:
                    self.burnout = None  # il refait froid : on continue de chauffer
                self.regulation = f"Chauffe : {_fmt(ext)} °C / objectif {_fmt(target)} °C"
        else:
            if ext <= target - hyst:
                if stove.off_duration() >= min_off:
                    await self._turn_on(f"{_fmt(ext)} °C, objectif {_fmt(target)} °C")
                else:
                    wait = int((min_off - stove.off_duration()) / 60) + 1
                    self.regulation = f"Trop froid, allumage dans {wait} min (durée minimale d'arrêt)"
            else:
                self.regulation = f"En attente : {_fmt(ext)} °C / objectif {_fmt(target)} °C"

    async def _mild_cycle(self, goal, ext, mode):
        """Pièce trop chaude depuis un moment : le poêle s'arrête, puis se rallume quand elle refroidit.
        Sans thermomètre, la sonde du poêle (dans l'air chaud) est peu fiable : il faut 1 °C de trop à puissance mini."""
        stove, eco = self.stove, self.eco
        target = goal.get("temp")
        if not eco.get("mild_cycle") or (ext is not None and mode == "onoff") or goal.get("on") is False or target is None:
            self.mild_since = self.mild_pause = None
            return
        room = self.control_temp()
        if room is None:
            return
        live = self.external_temp() is not None
        restart = float(target) if live else target - 0.5  # l'allumage dure 15 min : la pièce perd encore ≈ 0,5 °C
        min_on = float(self.therm.get("min_on_minutes", 45)) * 60
        min_off = float(self.therm.get("min_off_minutes", 30)) * 60
        if self.mild_pause is not None:
            if stove.is_on() and stove.on_duration() > 0 and not self.burnout:
                self.mild_pause = None  # rallumé (programme, vous…)
                return
            changed = float(target) != self.mild_pause  # nouvel objectif : on n'attend pas la durée minimale d'arrêt
            self.mild_pause = float(target)
            if (not stove.is_on() and room <= restart and (changed or stove.off_duration() >= min_off)
                    and not self._heat_ends_soon()):
                if await self._turn_on(f"la pièce refroidit, {_fmt(room)} °C"):
                    self.mild_pause = None
            else:
                self.regulation = (f"Pause : la pièce est assez chaude ({_fmt(round(room, 1))} °C). "
                                   f"Rallumage vers {_fmt(restart)} °C")
            return
        over = float(eco.get("mild_overshoot", 0.5))
        pmin, _ = stove.power_limits()
        if live:  # un dixième de moins un instant ne remet pas le compteur à zéro
            hot = room >= float(target) + over - (0.2 if self.mild_since else 0)
        else:
            hot = stove.power_level() == pmin and room >= float(target) + max(1.0, over)
        if not hot or stove.phase() != "heating" or self.combustion.purge or (live and self.power_hold_until):
            self.mild_since = None
            return
        self.mild_since = self.mild_since or time.time()
        if (time.time() - self.mild_since >= float(eco.get("mild_minutes", 30)) * 60
                and stove.on_duration() >= min_on):
            self.mild_pause = float(target)
            self.mild_since = None
            # déjà au minimum : pas besoin d'une fin de chauffe, le poêle finit son brasier en s'éteignant
            low = live and stove.values.get("power_set") == pmin
            await self._turn_off(f"trop chaud : {_fmt(round(room, 1))} °C pour {_fmt(target)} °C", immediate=low)

    _ticking = False

    def _action(self, text):
        self.last_action = f"{dt.datetime.now():%H:%M} · {text}"
        self.journal = (self.journal + [{"t": int(time.time()), "text": text}])[-80:]
        self.store.save("journal", self.journal)
        _LOGGER.info(text)

    def _sample(self, goal):
        stove = self.stove
        pmin, pmax = stove.power_limits()
        target = goal["temp"] if goal["on"] is not False else None
        try:
            now = time.time()
            source = self.external_temp() is not None
            if self.source is not None and source != self.source:  # ne pas mélanger deux sondes dans les moyennes
                self.efficiency.recent.clear()
                self.efficiency.pi_reset()
                self.last_power_change = 0.0
            self.source = source
            self.efficiency.sample(now, stove.phase(), stove.power_level(), self.control_temp(),
                                   stove.flue_temp(), target, self.eco, pmin, pmax)
            if not self.fast and now - self.fast_last > FAST_SETTLE:  # à pleine puissance l'écart est exagéré
                self.efficiency.learn_probe(now, stove.phase(), stove.room_temp(), self.external_temp())
        except Exception:  # noqa: BLE001 - les statistiques ne doivent jamais bloquer le pilotage
            _LOGGER.exception("Statistiques de consommation")

    def history_view(self) -> list:
        """Courbe : un point toutes les 5 min, puis un par minute sur les 6 dernières heures."""
        start = self.fine[0]["t"] if self.fine else float("inf")
        return [h for h in self.history if h["t"] < start] + self.fine

    def _record_history(self, goal):
        now = time.time()
        if self.fine and now - self.fine[-1]["t"] < FINE_STEP:
            return
        point = {
            "t": int(now),
            "room": self.stove.room_temp(),
            "ext": self.external_temp(),
            "goal": goal["temp"] if goal["on"] is not False else None,
            "on": self.stove.is_on(),
            "out": self.efficiency.outdoor_temp(),
            "flue": self.stove.flue_temp(),
            "power": self.stove.power_level(),
        }
        self.fine = [p for p in self.fine if p["t"] >= now - FINE_POINTS * 60] + [point]
        if self.history and now - self.history[-1]["t"] < HISTORY_STEP:
            return
        self.history = (self.history + [point])[-HISTORY_POINTS:]
        self.store.save("history", self.history)
        self.store.save("history_fine", self.fine)

    # ---------------------------------------------------------------- état
    def state(self) -> dict:
        now = dt.datetime.now()
        goal = self.goal(now)
        nxt = None
        if self.program.get("enabled"):
            at, upcoming = self._next(now)
            override = self._override_active()
            if override:
                at = dt.datetime.fromtimestamp(override["until"])
                upcoming = self._away(desired(self.program, at))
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
            "prediction": self.prediction(),
            "override": self._override_active() is not None,
            "absence": {"on": self.absence, "usual": self._usual_goal(now)["temp"]},
            "thermometer": {
                **self.thermometer.state(),
                "enabled": bool(self.therm.get("enabled")),
                "mode": self.therm.get("mode"),
                "name": self.therm.get("name"),
                "used": self.external_temp() is not None,
            },
            "regulation": self.regulation,
            "power_note": self.power_note,
            "fast": self.fast,
            "notice": self.notice,
            "alarms": self.alarms_state(),
            "preheat_plan": self.preheat_plan(),
            "preheat_factor": self.efficiency.learn.get("preheat_factor", 1.0),
            "pending_on": bool(self.pending_on),
            "burnout": {"until": dt.datetime.fromtimestamp(self.burnout["until"]).strftime("%H:%M")}
            if self.burnout else None,
            "ash": self._ash_state(),
            "mild_pause": self.mild_pause is not None,
            "combustion": self.combustion.state(),
            "precision": self.precision(),
            "estimated": self.estimated_temp(),
            "eco_mode": goal.get("eco"),
            "last_action": self.last_action,
            "error": self.last_error,
        }
