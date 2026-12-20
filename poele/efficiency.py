"""Économies : consommation de granulés, apprentissage de la maison, rendement et conseils.

Tout est calculé à partir de ce que le poêle et les thermomètres donnent :
- la phase du poêle et sa puissance réelle → granulés brûlés (kg, €), allumages ;
- la température de la pièce → vitesse de chauffe et de refroidissement de la maison ;
- la température des fumées → rendement estimé et encrassement ;
- la température extérieure (météo, facultatif) → pertes de la maison.
"""

from __future__ import annotations

import datetime as dt
import logging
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
        self.learn = {"heat_rate": None, "heat_n": 0, "cool_rate": None, "cool_n": 0, "loss_k": None, "loss_n": 0}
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
        prev = self.prev
        if phase == "heating":
            self.heating_since = self.heating_since or now
        else:
            self.heating_since = None
        self.off_since = (self.off_since or now) if phase == "off" else None
        if prev is None or level != prev["level"]:
            self.level_since = now
        self.prev = {"t": now, "phase": phase, "level": level}
        if prev is None:
            return
        elapsed = now - prev["t"]
        if elapsed <= 0 or elapsed > 900:  # trou dans les mesures : on n'invente rien
            self.heat_win = self.cool_win = None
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

    def cool_rate(self, room=None, now=None) -> float:
        out = self.outdoor_temp(now)
        k = self.learn.get("loss_k")
        if k and room is not None and out is not None and room > out:
            return max(0.1, k * (room - out))
        return max(0.1, self.learn.get("cool_rate") or DEFAULT_COOL_RATE)

    def preheat_minutes(self, delta, stove_on) -> float:
        """Temps pour gagner `delta` °C (marge de 10 %, plus l'allumage si besoin)."""
        return max(0.0, delta) / self.heat_rate() * 60 * 1.1 + (0 if stove_on else IGNITION_MINUTES)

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

    async def update_outdoor(self, client, city: str):
        """Température extérieure via Open-Meteo (gratuit, sans compte)."""
        city = (city or "").strip()
        if not city:
            self.outdoor, self.outdoor_error = None, None
            return
        try:
            o = dict(self.outdoor or {})
            if o.get("city") != city or o.get("lat") is None:
                r = await client.get(GEO_URL, params={"name": city, "count": 1, "language": "fr"})
                r.raise_for_status()
                found = (r.json().get("results") or [])
                if not found:
                    raise ValueError(f"Ville introuvable : « {city} »")
                g = found[0]
                label = g.get("name", city) + (f" ({g['admin1']})" if g.get("admin1") else "")
                o = {"city": city, "label": label, "lat": g["latitude"], "lon": g["longitude"]}
            r = await client.get(METEO_URL, params={"latitude": o["lat"], "longitude": o["lon"],
                                                    "current": "temperature_2m"})
            r.raise_for_status()
            o.update(temp=float(r.json()["current"]["temperature_2m"]), t=time.time())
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


def _fr(value, digits=1) -> str:
    if value is None:
        return "--"
    value = round(float(value), digits)
    if float(value).is_integer():
        return str(int(value))
    return f"{value:.{digits}f}".replace(".", ",")
