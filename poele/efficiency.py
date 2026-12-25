"""Économies : consommation de granulés, apprentissage de la maison, rendement et conseils.

Tout est calculé à partir de ce que le poêle et les thermomètres donnent :
- la phase du poêle et sa puissance réelle → granulés brûlés (kg, €), allumages ;
- la température de la pièce → vitesse de chauffe et de refroidissement de la maison ;
- la température des fumées → rendement estimé et encrassement ;
- la température extérieure (météo, facultatif) → pertes de la maison.

Modèle thermique appris (« l'IA » de l'appli, sans Internet ni abonnement) :
    vitesse de la pièce (°C/h) = gain du poêle à la puissance p − k × (intérieur − extérieur)
k (pertes de la maison) s'apprend poêle éteint, le gain de chaque puissance pendant la chauffe.
Le modèle sert à choisir la puissance la plus basse qui tient l'objectif, à calculer l'heure
d'allumage du préchauffage d'après la météo prévue, et à prédire l'heure où la pièce sera chaude.

Régulation au plus près (« au degré près ») :
- la puissance est choisie en simulant les 90 prochaines minutes pour chaque puissance possible
  (retard de chauffe du poêle, sa propre régulation à l'objectif, météo prévue) : on garde celle qui
  tient la pièce le plus près de l'objectif pour le moins de granulés ;
- l'erreur du modèle sur les 40 dernières minutes (soleil, porte ouverte, vent…) est corrigée aussitôt ;
- l'écart entre la sonde du poêle et le thermomètre est appris : si le thermomètre se tait (téléphone
  hors de portée), la sonde corrigée prend le relais.
"""

from __future__ import annotations

import datetime as dt
import logging
import math
import time

_LOGGER = logging.getLogger(__name__)

KEEP_DAYS = 62
SAVE_EVERY = 300               # secondes entre deux sauvegardes
IGNITION_MINUTES = 15          # allumage → première chaleur
DEFAULT_HEAT_RATE = 2.5        # °C/h tant que rien n'est appris
DEFAULT_COOL_RATE = 1.0        # °C/h
COAST_DROP = 0.5               # °C que l'on accepte de perdre en fin de créneau
SHUTDOWN_HEAT_MINUTES = 10     # le poêle souffle encore de l'air chaud pendant l'extinction
FLUE_BASE_SAMPLES = 60         # mesures (≈ 1 h) pour fixer la référence des fumées
FLUE_ALERT_SAMPLES = 120
OUTDOOR_MAX_AGE = 3 * 3600
GAP_STEPS = (0.3, 1.0, 2.0, 3.0)  # écarts (°C) qui font monter d'un cran de puissance
GAIN_WINDOW = 2400             # secondes de chauffe stable pour une mesure du gain d'une puissance
GAIN_ALPHA = 0.25
CATCH_UP_HOURS = 1.0           # rattraper un écart en 1 h environ, pas plus vite (granulés)
LAG_MINUTES = 12.0             # la chaleur du poêle suit un changement de puissance avec ≈ 12 min de retard
PLAN_HORIZON = 90              # minutes simulées pour choisir la puissance
PLAN_STEP = 5
COLD_WEIGHT = 1.5              # être sous l'objectif gêne plus qu'être un peu au-dessus
POWER_COST = 0.04              # « prix » d'un cran de puissance (granulés), comparé à l'écart² (°C²)
RECENT_WINDOW = 2400           # secondes de mesures pour corriger l'erreur du moment
PROBE_MIN_N = 30               # mesures pour faire confiance à l'écart sonde / thermomètre
# Régulation PI (douce) de la puissance
PI_KP = 1.2                    # crans de puissance par °C d'écart
PI_KI = 0.8                    # crans par °C·h d'écart qui dure
PI_I_MAX = 1.5                 # °C·h : mémoire de l'écart bornée
SMOOTH_WINDOW = 2400           # moyenne des 40 dernières minutes : un cycle complet du thermostat du poêle
SMOOTH_THERMOMETER = 900       # 15 min suffisent avec le thermomètre, loin de l'air chaud du poêle
FORECAST_LEAD = 3600           # la maison réagit en ≈ 1 h : on vise le temps qu'il fera alors
OFFSET_WINDOW = 3600           # écart sonde du poêle − thermomètre, moyenné sur 1 h
OFFSET_MIN_N = 20

GEO_URL = "https://geocoding-api.open-meteo.com/v1/search"
METEO_URL = "https://api.open-meteo.com/v1/forecast"


# ------------------------------------------------------------ calculs purs
def kg_per_hour(level, pmin, pmax, kg_min, kg_max) -> float:
    """Granulés brûlés par heure à une puissance donnée (interpolation P mini → P maxi)."""
    if not level or level <= 0:
        return 0.0
    if pmax <= pmin:
        return float(kg_max)
    f = (min(max(level, pmin), pmax) - pmin) / (pmax - pmin)
    return kg_min + f * (kg_max - kg_min)


def efficiency_estimate(flue, room, level, pmin, pmax):
    """Rendement de combustion indicatif (formule de Siegert, taux d'O2 supposé selon la puissance)."""
    if flue is None or room is None or flue <= room:
        return None
    f = 0.5 if pmax <= pmin else (min(max(level or pmin, pmin), pmax) - pmin) / (pmax - pmin)
    o2 = 14 - 4 * f  # plus d'air en excès à petite puissance
    loss = (flue - room) * (0.65 / (21 - o2) + 0.008)
    return round(max(50.0, min(99.0, 100 - loss)), 1)


def power_for_gap(gap, pmin, pmax) -> int:
    """Puissance la plus basse qui suffit pour l'écart à combler."""
    idx = sum(gap > t for t in GAP_STEPS)
    return int(pmin + int(idx * (pmax - pmin) / len(GAP_STEPS) + 0.5))


def lowest_power(gains: dict, need: float, pmin: int, pmax: int) -> int:
    """Puissance la plus basse dont le gain (°C/h) couvre le besoin."""
    for p in range(pmin, pmax + 1):
        if gains.get(p, 0) >= need - 1e-9:
            return p
    return pmax


def _ema(old, new, alpha):
    return new if old is None else old + alpha * (new - old)


def _r(value, digits=2):
    return None if value is None else round(value, digits)


# --------------------------------------------------------------- suivi
class Efficiency:
    def __init__(self, store):
        self.store = store
        data = store.load("efficiency", {}) or {}
        self.days: dict = data.get("days", {})
        self.learn = {"heat_rate": None, "heat_n": 0, "cool_rate": None, "cool_n": 0, "loss_k": None, "loss_n": 0,
                      "gain": {}, "preheat_factor": 1.0, "preheat_n": 0}
        self.learn.update(data.get("learn", {}))
        self.flue: dict = data.get("flue", {})
        self.cleaned = data.get("cleaned")
        self.outdoor = data.get("outdoor")  # {"city", "label", "lat", "lon", "temp", "t"}
        self.outdoor_error = None
        self.prev = None
        self.heat_win = None
        self.cool_win = None
        self.heating_since = None
        self.off_since = None
        self.level_since = None
        self.gain_win = None
        self.recent = []            # [(t, pièce, puissance, phase)] des 40 dernières minutes
        self.offsets = []           # [(t, sonde − thermomètre)] pendant la chauffe, dernière heure
        self.pi = {"i": 0.0, "t": None, "target": None}   # mémoire de la régulation PI
        self.limits = (1, 5, 0.6, 2.0)  # puissance mini/maxi, kg/h mini/maxi (mis à jour à chaque mesure)
        self.saved_at = 0.0

    # ----------------------------------------------------------- stockage
    def save(self, force=False, now=None):
        now = time.time() if now is None else now
        if not force and now - self.saved_at < SAVE_EVERY:
            return
        self.saved_at = now
        self.store.save("efficiency", {
            "days": self.days, "learn": self.learn, "flue": self.flue,
            "cleaned": self.cleaned, "outdoor": self.outdoor,
        })

    def _day(self, now):
        key = dt.date.fromtimestamp(now).isoformat()
        day = self.days.setdefault(key, {"kg": 0.0, "on_s": 0, "ign": 0, "lvl": {}})
        if len(self.days) > KEEP_DAYS:
            for old in sorted(self.days)[:-KEEP_DAYS]:
                del self.days[old]
        return day

    # ------------------------------------------------------------ mesure
    def sample(self, now, phase, level, room, flue, goal_temp, eco, pmin, pmax):
        """Appelé après chaque lecture du poêle (≈ chaque minute)."""
        self.limits = (int(pmin), int(pmax), float(eco.get("kg_per_hour_min", 0.6)), float(eco.get("kg_per_hour_max", 2.0)))
        prev = self.prev
        if phase == "heating":
            self.heating_since = self.heating_since or now
        else:
            self.heating_since = None
        self.off_since = (self.off_since or now) if phase == "off" else None
        if prev is None or level != prev["level"]:
            self.level_since = now
        self.prev = {"t": now, "phase": phase, "level": level}
        if room is not None:
            self.recent.append((now, float(room), level or 0, phase))
            self.recent = [x for x in self.recent if now - x[0] <= RECENT_WINDOW]
        if prev is None:
            return
        elapsed = now - prev["t"]
        if elapsed <= 0 or elapsed > 900:  # trou dans les mesures : on n'invente rien
            self.heat_win = self.cool_win = self.gain_win = None
            return

        # Consommation sur l'intervalle écoulé, d'après l'état précédent.
        day = self._day(now)
        kg_min, kg_max = float(eco.get("kg_per_hour_min", 0.6)), float(eco.get("kg_per_hour_max", 2.0))
        rate = 0.0
        if prev["phase"] == "heating" and prev["level"]:
            rate = kg_per_hour(prev["level"], pmin, pmax, kg_min, kg_max)
            lvl = str(int(prev["level"]))
            day["lvl"][lvl] = day["lvl"].get(lvl, 0) + elapsed
        elif prev["phase"] == "starting":
            rate = kg_min * 0.5  # préchargement de granulés pendant l'allumage
        if prev["phase"] in ("heating", "starting"):
            day["on_s"] += elapsed
        day["kg"] += rate * elapsed / 3600
        if phase == "starting" and prev["phase"] != "starting":
            day["ign"] += 1

        self._learn_heat(now, phase, room, goal_temp)
        self._learn_cool(now, phase, room)
        self._learn_gain(now, phase, level, room)
        self._learn_flue(now, phase, level, flue)
        self.save(now=now)

    def _learn_heat(self, now, phase, room, goal_temp):
        """Vitesse de montée en température quand le poêle chauffe franchement."""
        climbing = (phase == "heating" and room is not None and goal_temp is not None
                    and room < goal_temp - 0.3 and now - (self.heating_since or now) >= 600)
        if not climbing:
            self.heat_win = None
            return
        if self.heat_win is None:
            self.heat_win = (now, room)
            return
        t0, r0 = self.heat_win
        if now - t0 >= 1800:
            rate = (room - r0) / ((now - t0) / 3600)
            if 0 <= rate < 15:
                self.learn["heat_rate"] = _r(_ema(self.learn["heat_rate"], rate, 0.3))
                self.learn["heat_n"] += 1
            self.heat_win = (now, room)

    def _learn_cool(self, now, phase, room):
        """Vitesse de refroidissement poêle éteint (et pertes selon l'extérieur)."""
        if phase != "off" or room is None or now - (self.off_since or now) < 1800:
            self.cool_win = None
            return
        if self.cool_win is None:
            self.cool_win = (now, room)
            return
        t0, r0 = self.cool_win
        if now - t0 >= 3600:
            rate = (r0 - room) / ((now - t0) / 3600)
            if -1 < rate < 10:
                rate = max(rate, 0.0)
                self.learn["cool_rate"] = _r(_ema(self.learn["cool_rate"], rate, 0.3))
                self.learn["cool_n"] += 1
                out = self.outdoor_temp(now)
                diff = (r0 + room) / 2 - out if out is not None else 0
                if diff > 3:
                    self.learn["loss_k"] = _r(_ema(self.learn["loss_k"], rate / diff, 0.3), 4)
                    self.learn["loss_n"] += 1
            self.cool_win = (now, room)

    def _learn_gain(self, now, phase, level, room):
        """Gain de chaque puissance : montée observée + pertes du moment (chauffe stable seulement)."""
        stable = (phase == "heating" and level and room is not None
                  and now - (self.heating_since or now) >= 900 and now - (self.level_since or now) >= 900)
        if not stable or (self.gain_win and self.gain_win[2] != level):
            self.gain_win = None
            if not stable:
                return
        if self.gain_win is None:
            self.gain_win = (now, room, level)
            return
        t0, r0, _ = self.gain_win
        if now - t0 >= GAIN_WINDOW:
            rate = (room - r0) / ((now - t0) / 3600)
            gain = rate + self.loss_rate((r0 + room) / 2, now)
            if -3 < rate < 15 and 0 < gain < 20:
                e = self.learn.setdefault("gain", {}).setdefault(str(int(level)), {"g": None, "n": 0})
                e["g"] = _r(_ema(e["g"], gain, GAIN_ALPHA))
                e["n"] += 1
            self.gain_win = (now, room, level)

    def _learn_flue(self, now, phase, level, flue):
        """Référence de température des fumées par puissance, pour repérer l'encrassement."""
        if (phase != "heating" or flue is None or not level or now - (self.heating_since or now) < 1800
                or now - (self.level_since or now) < 900):
            return
        e = self.flue.setdefault(str(int(level)), {"base": float(flue), "n": 0, "recent": float(flue)})
        e["n"] += 1
        if e["n"] <= FLUE_BASE_SAMPLES:
            e["base"] = _r(e["base"] + (flue - e["base"]) / e["n"])
        e["recent"] = _r(e["recent"] + 0.02 * (flue - e["recent"]))

    def mark_cleaned(self):
        self.flue = {}
        self.cleaned = dt.date.today().isoformat()
        self.save(force=True)

    # ------------------------------------------------------------- modèle
    def heat_rate(self) -> float:
        return max(0.3, self.learn.get("heat_rate") or DEFAULT_HEAT_RATE)

    def cool_rate(self, room=None, now=None, out=None) -> float:
        out = self.outdoor_temp(now) if out is None else out
        k = self.learn.get("loss_k")
        if k and room is not None and out is not None and room > out:
            return max(0.1, k * (room - out))
        return max(0.1, self.learn.get("cool_rate") or DEFAULT_COOL_RATE)

    def loss_rate(self, room, now=None, out=None) -> float:
        """Pertes de la maison (°C/h) à cette température intérieure."""
        return self.cool_rate(room, now, out)

    def gains(self) -> dict:
        """Gain (°C/h) de chaque puissance : appris, sinon déduit des granulés brûlés à cette puissance."""
        pmin, pmax, kg_min, kg_max = self.limits
        learned = {int(p): e["g"] for p, e in (self.learn.get("gain") or {}).items()
                   if e.get("g") and e.get("n", 0) >= 2 and pmin <= int(p) <= pmax}
        kg = {p: kg_per_hour(p, pmin, pmax, kg_min, kg_max) for p in range(pmin, pmax + 1)}
        if not learned:
            # Tant que rien n'est appris : la montée « poêle à fond » observée + les pertes habituelles.
            top = self.heat_rate() + max(0.1, self.learn.get("cool_rate") or DEFAULT_COOL_RATE)
            return {p: round(top * kg[p] / kg[pmax], 2) for p in kg}
        out = {}
        for p in kg:
            if p in learned:
                out[p] = learned[p]
            else:  # la chaleur produite suit la quantité de granulés : on part de la puissance apprise la plus proche
                q = min(learned, key=lambda x: abs(x - p))
                out[p] = round(learned[q] * kg[p] / kg[q], 2)
        for p in range(pmin + 1, pmax + 1):  # jamais moins de chaleur à une puissance plus forte
            out[p] = max(out[p], out[p - 1])
        return out

    def power_needed(self, target, room, now=None):
        """Puissance la plus basse pour tenir `target` (et rattraper l'écart en ≈ 1 h) → (puissance, besoin °C/h)."""
        pmin, pmax = self.limits[:2]
        need = max(0.0, target - room) / CATCH_UP_HOURS + self.loss_rate(min(room, target), now)
        return lowest_power(self.gains(), need, pmin, pmax), round(need, 2)

    # ---------------------------------------------- régulation PI (douce)
    def hold_level(self, target, now=None) -> float:
        """Puissance (avec décimales) qui compense juste les pertes de la maison à `target`, avec la
        température extérieure prévue dans une heure (la maison met ce temps à réagir)."""
        now = time.time() if now is None else now
        pmin, pmax = int(self.limits[0]), int(self.limits[1])
        g, loss = self.gains(), self.loss_rate(target, now, self.outdoor_at(now + FORECAST_LEAD))
        if g[pmin] >= loss:
            return float(pmin)
        for p in range(pmin, pmax):
            if g[p] < loss <= g[p + 1]:
                return p + (loss - g[p]) / max(1e-6, g[p + 1] - g[p])
        return float(pmax)

    def smoothed(self, now=None, window=SMOOTH_WINDOW):
        """Température moyenne sur `window` secondes (None si pas de mesure)."""
        now = time.time() if now is None else now
        pts = [p[1] for p in self.recent if now - p[0] <= window]
        return round(sum(pts) / len(pts), 2) if pts else None

    def rise(self, now=None, window=SMOOTH_THERMOMETER) -> float:
        """Vitesse à laquelle la pièce se réchauffe en ce moment (°C/h), sur les 15 dernières minutes."""
        now = time.time() if now is None else now
        pts = [p for p in self.recent if now - p[0] <= window]
        if len(pts) < 2 or pts[-1][0] - pts[0][0] < window / 2:
            return 0.0
        return (pts[-1][1] - pts[0][1]) / (pts[-1][0] - pts[0][0]) * 3600

    def pi_reset(self):
        self.pi = {"i": 0.0, "t": None, "target": None}

    def pi_power(self, target, room, now=None) -> dict:
        """Puissance = celle qui compense les pertes + correction proportionnelle à l'écart + correction de
        l'écart qui dure (intégrale). Pas de « tout ou rien » : la pièce monte et se stabilise sans à-coups."""
        now = time.time() if now is None else now
        pmin, pmax = int(self.limits[0]), int(self.limits[1])
        pi = self.pi
        if pi["target"] is None or abs(target - pi["target"]) > 0.3:
            pi["i"] = 0.0  # nouvel objectif : on repart de zéro
        dt = 0.0 if pi["t"] is None else min(max(0.0, now - pi["t"]), 600.0)
        e = target - room
        hold = self.hold_level(target, now)
        u = hold + PI_KP * e + PI_KI * pi["i"]
        if not ((u >= pmax and e > 0) or (u <= pmin and e < 0)):  # pas d'emballement quand on est en butée
            pi["i"] = max(-PI_I_MAX, min(PI_I_MAX, pi["i"] + e * dt / 3600))
        u = hold + PI_KP * e + PI_KI * pi["i"]
        pi["t"], pi["target"] = now, target
        return {"power": int(max(pmin, min(pmax, round(u)))), "u": round(u, 2), "hold": round(hold, 2),
                "i": round(pi["i"], 2)}

    # -------------------------------------------- régulation au plus près
    def short_bias(self) -> float:
        """Erreur du modèle sur les 40 dernières minutes de chauffe (°C/h), à moitié corrigée."""
        pts = self.recent
        if len(pts) < 10 or pts[-1][0] - pts[0][0] < 1500 or any(p[3] != "heating" for p in pts):
            return 0.0
        n = len(pts)
        mt = sum(p[0] for p in pts) / n
        mr = sum(p[1] for p in pts) / n
        var = sum((p[0] - mt) ** 2 for p in pts)
        if var <= 0:
            return 0.0
        observed = sum((p[0] - mt) * (p[1] - mr) for p in pts) / var * 3600  # pente (°C/h)
        gains = self.gains()
        predicted = sum(gains.get(int(p[2]), 0) - self.loss_rate(p[1], p[0], self.outdoor_at(p[0])) for p in pts) / n
        return round(max(-1.0, min(1.0, 0.5 * (observed - predicted))), 2)

    def simulate(self, room, target, level, now=None, minutes=PLAN_HORIZON, start_gain=None, bias=0.0):
        """Température de la pièce toutes les 5 min si le poêle reste à `level`. Comme un vrai poêle, il
        redescend au minimum une fois l'objectif atteint, et sa chaleur suit avec ≈ 12 min de retard."""
        now = time.time() if now is None else now
        gains = self.gains()
        pmin = self.limits[0]
        g = gains.get(int(level), 0) if start_gain is None else start_gain
        follow = 1 - math.exp(-PLAN_STEP / LAG_MINUTES)
        t, out = float(room), []
        for i in range(int(minutes // PLAN_STEP)):
            at = now + (i + 0.5) * PLAN_STEP * 60
            aim = gains.get(pmin if target is not None and t >= target else int(level), 0)
            g += (aim - g) * follow
            t += (g - self.loss_rate(t, at, self.outdoor_at(at)) + bias) * PLAN_STEP / 60
            out.append(round(t, 3))
        return out

    def plan_power(self, target, room, current=None, now=None, heating=True) -> dict:
        """Puissance qui tient la pièce au plus près de l'objectif sur 90 min, pour le moins de granulés."""
        pmin, pmax = self.limits[:2]
        gains = self.gains()
        bias = self.short_bias() if heating else 0.0
        start = gains.get(int(current), 0) if heating and current else (0.0 if not heating else None)
        costs, trajs = {}, {}
        for p in range(pmin, pmax + 1):
            traj = self.simulate(room, target, p, now, start_gain=start, bias=bias)
            err = sum((x - target) ** 2 * (COLD_WEIGHT if x < target else 1.0) for x in traj) / len(traj)
            costs[p] = round(err + POWER_COST * (p - pmin), 4)
            trajs[p] = traj
        best = min(costs, key=lambda p: (costs[p], p))
        return {"power": best, "costs": costs, "in1h": trajs[best][11], "bias": bias}

    def learn_probe(self, now, phase, probe, ext):
        """Écart sonde du poêle − thermomètre, poêle en chauffe et poêle éteint."""
        if probe is None or ext is None or abs(probe - ext) > 8:
            return
        if phase == "heating":
            self.offsets = [o for o in self.offsets if now - o[0] <= OFFSET_WINDOW] + [(now, probe - ext)]
        if phase == "heating" and now - (self.heating_since or now) >= 1800:
            key = "heating"
        elif phase == "off" and now - (self.off_since or now) >= 3600:
            key = "off"
        else:
            return
        e = self.learn.setdefault("probe", {}).setdefault(key, {"b": None, "n": 0})
        e["b"] = _r(_ema(e["b"], probe - ext, 0.05))
        e["n"] = min(e["n"] + 1, 100000)

    def heating_offset(self, now=None):
        """Écart sonde − thermomètre en chauffe, sans les à-coups de la sonde : moyenne de la dernière heure,
        sinon l'écart appris, sinon ce que l'on a."""
        now = time.time() if now is None else now
        pts = [o[1] for o in self.offsets if now - o[0] <= OFFSET_WINDOW]
        if len(pts) < OFFSET_MIN_N:
            learned = self.probe_bias("heating")
            if learned is not None:
                return learned
        return round(sum(pts) / len(pts), 2) if pts else None

    def probe_bias(self, phase):
        key = "heating" if phase == "heating" else "off" if phase == "off" else None
        e = (self.learn.get("probe") or {}).get(key or "-") or {}
        return e.get("b") if e.get("n", 0) >= PROBE_MIN_N else None

    def eta_minutes(self, target, room, level, now=None):
        """Dans combien de minutes la pièce atteindra `target` à cette puissance (None si jamais)."""
        if room is None or target is None or room >= target:
            return 0 if room is not None and target is not None else None
        net = self.gains().get(int(level or 0), 0) - self.loss_rate(room, now)
        return None if net <= 0.05 else (target - room) / net * 60

    def preheat_minutes(self, delta, stove_on, room=None, at=None) -> float:
        """Temps pour gagner `delta` °C à pleine puissance, avec la météo prévue à l'heure `at`
        (marge de 10 %, plus l'allumage si besoin)."""
        rate = self.heat_rate()
        if room is not None:
            pmax = self.limits[1]
            out = self.outdoor_at(at) if at else None
            net = self.gains()[pmax] - self.loss_rate(room + max(0.0, delta) / 2, out=out)
            rate = max(0.3, net)
        factor = float(self.learn.get("preheat_factor") or 1.0)
        return max(0.0, delta) / rate * 60 * 1.1 * factor + (0 if stove_on else IGNITION_MINUTES)

    def record_preheat(self, target, room, early_minutes, delta):
        """Bilan d'un préchauffage à l'heure du créneau : on corrige l'avance la prochaine fois.
        `early_minutes` : avance avec laquelle la température était atteinte (None si pas atteinte)."""
        f = float(self.learn.get("preheat_factor") or 1.0)
        if room is not None and room < target - 0.3:
            miss = target - room
            f = min(2.5, f * (1 + min(0.5, miss / max(1.0, delta))))
            text = f"Préchauffage : {_fr(room)} °C au lieu de {_fr(target)} °C, l'appli allumera plus tôt la prochaine fois"
        elif early_minutes is not None and early_minutes > 20:
            f = max(0.6, f * 0.92)
            text = f"Préchauffage : {_fr(target)} °C atteints {int(early_minutes)} min en avance, l'appli allumera un peu plus tard"
        else:
            text = f"Préchauffage réussi : {_fr(target)} °C à l'heure"
        self.learn["preheat_factor"] = round(f, 3)
        self.learn["preheat_n"] = int(self.learn.get("preheat_n") or 0) + 1
        self.save(force=True)
        return text

    def coast_minutes(self, room) -> float:
        """Combien de temps la pièce reste dans la tolérance une fois le poêle éteint."""
        return COAST_DROP / self.cool_rate(room) * 60 + SHUTDOWN_HEAT_MINUTES

    # ----------------------------------------------------------- extérieur
    def outdoor_temp(self, now=None):
        o = self.outdoor
        now = time.time() if now is None else now
        if not o or o.get("temp") is None or now - o.get("t", 0) > OUTDOOR_MAX_AGE:
            return None
        return o["temp"]

    def outdoor_at(self, ts):
        """Température extérieure prévue à l'instant `ts` (prévisions horaires, sinon la mesure actuelle)."""
        hourly = (self.outdoor or {}).get("hourly") or []
        if hourly and hourly[0][0] - 3600 <= ts <= hourly[-1][0] + 3600:
            for (t0, v0), (t1, v1) in zip(hourly, hourly[1:]):
                if t0 <= ts <= t1:
                    return v0 + (v1 - v0) * (ts - t0) / (t1 - t0) if t1 > t0 else v0
            return hourly[0][1] if ts < hourly[0][0] else hourly[-1][1]
        return self.outdoor_temp()

    async def update_outdoor(self, client, city: str):
        """Température extérieure via Open-Meteo (gratuit, sans compte)."""
        city = (city or "").strip()
        if not city:
            self.outdoor, self.outdoor_error = None, None
            return
        try:
            o = dict(self.outdoor or {})
            if o.get("city") != city or o.get("lat") is None:
                g = None
                for name in _city_variants(city):
                    r = await client.get(GEO_URL, params={"name": name, "count": 10, "language": "fr"})
                    r.raise_for_status()
                    found = r.json().get("results") or []
                    if found:  # de préférence en France
                        g = next((x for x in found if x.get("country_code") == "FR"), found[0])
                        break
                if g is None:
                    raise ValueError(f"Ville introuvable : « {city} »")
                label = g.get("name", city) + (f" ({g['admin1']})" if g.get("admin1") else "")
                o = {"city": city, "label": label, "lat": g["latitude"], "lon": g["longitude"]}
            r = await client.get(METEO_URL, params={"latitude": o["lat"], "longitude": o["lon"],
                                                    "current": "temperature_2m", "hourly": "temperature_2m",
                                                    "forecast_days": 2, "timeformat": "unixtime"})
            r.raise_for_status()
            data = r.json()
            hourly = data.get("hourly") or {}
            o.update(temp=float(data["current"]["temperature_2m"]), t=time.time(),
                     hourly=[[int(t), float(v)] for t, v in zip(hourly.get("time", []), hourly.get("temperature_2m", []))
                             if v is not None])
            self.outdoor, self.outdoor_error = o, None
            self.save(force=True)
        except Exception as err:  # noqa: BLE001
            self.outdoor_error = str(err) if isinstance(err, ValueError) else "Météo indisponible pour l'instant"
            _LOGGER.info("Température extérieure : %s", err)

    # -------------------------------------------------------------- bilan
    def totals(self, ndays, now=None, skip_today=False):
        today = dt.date.fromtimestamp(time.time() if now is None else now)
        out = {"kg": 0.0, "hours": 0.0, "ignitions": 0, "days": 0}
        for i in range(1 if skip_today else 0, ndays + (1 if skip_today else 0)):
            d = self.days.get((today - dt.timedelta(days=i)).isoformat())
            if d:
                out["kg"] += d["kg"]
                out["hours"] += d["on_s"] / 3600
                out["ignitions"] += d["ign"]
                out["days"] += 1
        return out

    def report(self, eco: dict, ctx: dict, now=None) -> dict:
        """Tout ce qu'affiche l'onglet Économies."""
        now = time.time() if now is None else now
        price_kg = float(eco.get("bag_price", 7)) / max(1.0, float(eco.get("bag_kg", 15)))

        def money(t):
            return {"kg": round(t["kg"], 2), "eur": round(t["kg"] * price_kg, 2),
                    "hours": round(t["hours"], 1), "ignitions": t["ignitions"]}

        today = money(self.totals(1, now))
        yesterday = money(self.totals(1, now, skip_today=True))
        week = money(self.totals(7, now))
        month = money(self.totals(30, now))
        past = self.totals(7, now, skip_today=True)
        avg_kg = past["kg"] / past["days"] if past["days"] else None
        bars = []
        base = dt.date.fromtimestamp(now)
        for i in range(6, -1, -1):
            d = base - dt.timedelta(days=i)
            v = self.days.get(d.isoformat())
            bars.append({"date": d.isoformat(), "kg": round(v["kg"], 2) if v else 0,
                         "ign": v["ign"] if v else 0})

        # Fumées / rendement
        level, pmin, pmax = ctx.get("level"), ctx.get("pmin", 1), ctx.get("pmax", 5)
        flue, room = ctx.get("flue"), ctx.get("room")
        heating = ctx.get("phase") == "heating"
        flue_info = None
        if flue is not None:
            ref = self.flue.get(str(int(level))) if level else None
            drift = round(ref["recent"] - ref["base"], 1) if ref and ref["n"] >= FLUE_ALERT_SAMPLES else None
            flue_info = {
                "temp": flue,
                "delta": round(flue - room, 1) if room is not None else None,
                "efficiency": efficiency_estimate(flue, room, level, pmin, pmax) if heating else None,
                "baseline": ref["base"] if ref and ref["n"] >= FLUE_BASE_SAMPLES else None,
                "drift": drift,
                "learning": not ref or ref["n"] < FLUE_BASE_SAMPLES,
            }
        alert = None
        limit = float(eco.get("flue_alert", 15))
        for lvl, ref in sorted(self.flue.items()):
            if ref["n"] >= FLUE_ALERT_SAMPLES and ref["recent"] - ref["base"] >= limit:
                alert = (f"Fumées {round(ref['recent'] - ref['base'])} °C plus chaudes qu'au début, à puissance {lvl} : "
                         "nettoyez le brasier, l'échangeur et le conduit, puis appuyez sur « J'ai nettoyé le poêle ».")
                break

        out_temp = self.outdoor_temp(now)
        learned = {
            "heat_rate": self.heat_rate(), "heat_known": self.learn["heat_n"] >= 2,
            "cool_rate": round(self.cool_rate(room, now), 2), "cool_known": self.learn["cool_n"] >= 2,
            "loss_known": self.learn["loss_n"] >= 2,
            "model": self.model_report(ctx, out_temp),
        }
        return {
            "today": today, "yesterday": yesterday, "week": week, "month": month,
            "avg_day_kg": _r(avg_kg), "bag_days": _r(float(eco.get("bag_kg", 15)) / avg_kg, 1) if avg_kg else None,
            "price_kg": round(price_kg, 3),
            "bars": bars,
            "flue": flue_info,
            "cleaning_alert": alert,
            "cleaned": self.cleaned,
            "learned": learned,
            "outdoor": {"temp": out_temp, "label": (self.outdoor or {}).get("label"),
                        "error": self.outdoor_error} if eco.get("city") else None,
            "tips": self.tips(eco, ctx, today, avg_kg, price_kg, alert, out_temp),
        }

    def model_report(self, ctx, out_temp):
        """Ce que le modèle sait de la maison, pour l'afficher."""
        gains = self.gains()
        learned = self.learn.get("gain") or {}
        k = self.learn.get("loss_k") if self.learn["loss_n"] >= 2 else None
        target = ctx.get("target")
        hold = None
        if target is not None:
            p, need = lowest_power(gains, self.loss_rate(target), *self.limits[:2]), self.loss_rate(target)
            hold = {"target": target, "power": p, "need": round(need, 2), "out": out_temp,
                    "too_strong": gains[p] > need + 0.7 and p == self.limits[0]}
        known = sum(1 for e in learned.values() if e.get("n", 0) >= 2)
        return {
            "loss_per_10": round(k * 10, 2) if k else None,
            "gains": [{"level": p, "g": g, "known": learned.get(str(p), {}).get("n", 0) >= 2} for p, g in gains.items()],
            "hold": hold,
            "confidence": min(100, 20 * known + 10 * min(self.learn["cool_n"], 3) + 10 * min(self.learn["loss_n"], 3)),
            "forecast": bool((self.outdoor or {}).get("hourly")),
            "probe": {key: e["b"] for key, e in (self.learn.get("probe") or {}).items() if e.get("n", 0) >= PROBE_MIN_N},
            "bias": self.short_bias(),
        }

    def tips(self, eco, ctx, today, avg_kg, price_kg, alert, out_temp):
        tips = []
        if alert:
            tips.append("🧹 " + alert)
        program = ctx.get("program") or {}
        if not program.get("enabled"):
            tips.append("📅 Activez la programmation : chauffer seulement quand vous êtes là est la plus grosse économie.")
        else:
            temps = [s["temp"] for s in program.get("slots", []) if s.get("enabled", True)]
            hottest = max(temps) if temps else None
            if hottest is not None and hottest > 21:
                gain = f" (≈ {_fr(avg_kg * 30 * 0.07 * price_kg, 0)} € par mois)" if avg_kg else ""
                tips.append(f"🌡️ Vos créneaux montent à {_fr(hottest)} °C. Chaque degré en moins économise "
                            f"environ 7 % de granulés{gain}.")
            outside = program.get("outside", {})
            if outside.get("mode") == "temp" and float(outside.get("temp", 0)) > 17:
                tips.append(f"🌙 Hors créneaux vous gardez {_fr(outside['temp'])} °C : 16 à 17 °C suffisent "
                            "la nuit ou en votre absence.")
        if today["ignitions"] >= 4:
            tips.append(f"🔥 {today['ignitions']} allumages aujourd'hui. Chaque allumage consomme (résistance "
                        "≈ 300 W pendant 5 à 10 min, granulés brûlés à faible rendement) et use la bougie : "
                        "regroupez les créneaux proches.")
        if not ctx.get("therm_used"):
            tips.append("📶 Un thermomètre dans la pièce de vie évite de chauffer pour rien : la sonde du poêle, "
                        "proche de la flamme, se trompe souvent de 1 à 3 °C.")
        elif ctx.get("probe") is not None and ctx.get("ext") is not None and abs(ctx["probe"] - ctx["ext"]) >= 2:
            sign = "plus" if ctx["probe"] > ctx["ext"] else "moins"
            tips.append(f"🔎 La sonde du poêle lit {_fr(abs(ctx['probe'] - ctx['ext']))} °C de {sign} que votre "
                        "thermomètre : l'appli corrige, mais vérifiez qu'elle n'est pas au soleil ou contre le poêle.")
        if not eco.get("auto_power"):
            tips.append("⚡ Activez la puissance automatique : à petite puissance les fumées sortent moins chaudes, "
                        "donc moins de chaleur part dans le conduit.")
        if out_temp is not None and out_temp >= 15:
            tips.append(f"☀️ Il fait {_fr(out_temp)} °C dehors : le poêle peut sans doute rester éteint.")
        return tips[:5]


def _city_variants(city: str) -> list:
    """« Saint-Jean-d'Angély » → essais : tel quel, sans tirets ni apostrophes, puis le premier mot."""
    import re
    plain = re.sub(r"[-'’]", " ", city)
    plain = re.sub(r"\s+", " ", plain).strip()
    out = [city, plain, plain.split(" ")[0] if plain else ""]
    return [c for i, c in enumerate(out) if c and c not in out[:i]]


def _fr(value, digits=1) -> str:
    if value is None:
        return "--"
    value = round(float(value), digits)
    if float(value).is_integer():
        return str(int(value))
    return f"{value:.{digits}f}".replace(".", ",")
