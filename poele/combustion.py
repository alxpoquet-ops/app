"""Combustion : décrassage périodique, air (extracteur) et granulés réglés selon la situation.

- Décrassage : après quelques heures à puissance mini (flamme faible → dépôts sur la vitre et dans le
  brasier), le poêle passe un moment à forte puissance avec plus d'air pour tout brûler, puis revient
  au réglage économique.
- Air / granulés : seulement si le poêle rend ces réglages accessibles à distance, et toujours dans les
  limites du fabricant. À puissance mini : un cran d'air en plus ; en intersaison : un cran de granulés
  en moins. Le réglage fait sur le poêle sert de référence.
- Retour de l'utilisateur (vitre noire, belle flamme, flamme faible) : la référence se corrige d'un cran,
  ou l'appli dit quoi régler sur le poêle quand ce n'est pas possible à distance.
- Sécurité : si le feu s'éteint après une baisse des granulés, l'appli remet les granulés et n'y
  touche plus pendant 7 jours.
"""

from __future__ import annotations

import datetime as dt
import logging
import time

from . import registers as R

_LOGGER = logging.getLogger(__name__)

TICK_GAP = 10 * 60                # au plus 10 min comptées entre deux lectures
COMBUSTION_INTERVAL = 20 * 60     # au moins 20 min entre deux changements automatiques d'air / granulés
COMBUSTION_RESERVE = 10           # modifications du jour gardées pour vous, le programme et la puissance
CONTEXT_STABLE = 30 * 60          # la situation (puissance mini ou non) doit durer 30 min avant de changer l'air
AUTO_WRITES_PER_DAY = 8           # changements automatiques d'air / granulés au plus par jour
LOW_KEEP = 20 * 60                # compteur gardé après un redémarrage de l'appli de moins de 20 min
PURGES_PER_DAY = 2                # décrassages automatiques au plus par jour
PURGE_RESERVE = 12                # modifications du jour qu'il doit rester pour lancer un décrassage
PELLET_LOCK = 7 * 86400           # pas de baisse des granulés pendant 7 jours après une extinction du feu
PELLET_WATCH = 3 * 3600           # une extinction dans les 3 h qui suivent une baisse lui est attribuée
FLAME_ALARMS = ("flame", "ignition")
FEEDBACK = ("dirty", "good", "weak")


def _fmt(value) -> str:
    if value is None:
        return "?"
    value = round(float(value), 1)
    return str(int(value)) if value == int(value) else str(value).replace(".", ",")


def _signed(n: int) -> str:
    return f"+{n}" if n > 0 else str(n)


class Combustion:
    def __init__(self, auto):
        self.auto = auto
        saved = auto.store.load("combustion", {}) or {}
        self.base = saved.get("base", {})              # {clé: réglage de référence}
        self.written = saved.get("written", {})        # {clé: dernière valeur écrite par l'appli}
        self.pellet_lock_until = saved.get("pellet_lock_until")
        self.pellet_cut_at = saved.get("pellet_cut_at")
        self.last_purge = saved.get("last_purge")
        self.feedback_info = saved.get("feedback")     # {"t", "kind", "text"}
        # secondes à puissance mini depuis le dernier décrassage ; gardées si l'appli redémarre
        # (mise à jour, téléphone) pendant que le poêle chauffe
        low = saved.get("low") or {}
        self.low_time = float(low.get("time", 0)) if time.time() - low.get("t", 0) < LOW_KEEP else 0.0
        self.low_saved = time.time()
        self.high_time = 0.0
        self.last_tick = None
        self.purge = None                              # {"until", "power", "prev"}
        self.last_write = 0.0
        self.context = "normal"
        self.pending_ctx = None                        # (situation, depuis) en attente de stabilité
        self.day = saved.get("day", {})                # {"date", "writes", "purges"}
        self.note: str | None = None
        self.alarm_handled = False

    # ------------------------------------------------------------ outils
    @property
    def stove(self):
        return self.auto.stove

    @property
    def eco(self):
        return self.auto.eco

    def _save(self):
        self.auto.store.save("combustion", {
            "base": self.base, "written": self.written, "pellet_lock_until": self.pellet_lock_until,
            "pellet_cut_at": self.pellet_cut_at, "last_purge": self.last_purge, "feedback": self.feedback_info,
            "day": self.day, "low": {"time": self.low_time, "t": time.time()},
        })
        self.low_saved = time.time()

    def _today(self) -> dict:
        today = dt.date.today().isoformat()
        if self.day.get("date") != today:
            self.day = {"date": today, "writes": 0, "purges": 0}
        return self.day

    def _regs(self):
        air = self.stove.air_registers()
        pellet = self.stove.dosage_registers()
        return (air[0] if air else None), (pellet[0] if pellet else None)

    def purge_power(self) -> int:
        pmin, pmax = self.stove.power_limits()
        return max(pmin + 1, pmax - 1) if pmax > pmin else pmax

    def _stopped(self) -> bool:
        return self.stove.phase() == "off" or self.stove.values.get("status_get") == 6

    def _budget_ok(self, key, reserve) -> bool:
        if not R.is_eeprom(self.stove.register(key) or {}):
            return True
        budget = self.stove.write_budget()
        return budget["used"] < budget["limit"] - reserve

    # ------------------------------------------------------------ boucle
    async def run(self, goal, now=None):
        now = now or time.time()
        self.note = None
        self._track(now)
        await self._purge_step(goal, now)
        await self._regulate(goal, now)

    def _track(self, now):
        """Compte le temps passé à puissance mini (la flamme faible encrasse)."""
        gap = 0.0 if self.last_tick is None else max(0.0, min(now - self.last_tick, TICK_GAP))
        self.last_tick = now
        if self._stopped():
            # Arrêt complet : le nettoyage final du poêle a vidé le brasier.
            self.low_time = self.high_time = 0.0
            self.alarm_handled = False
            return
        if self.stove.phase() != "heating":
            return
        self.alarm_handled = False
        level = self.stove.power_level()
        pmin, _ = self.stove.power_limits()
        if level is None:
            return
        if level <= pmin:
            self.low_time += gap
            self.high_time = 0.0
            if now - self.low_saved >= 300:
                self._save()
        elif level >= self.purge_power() and not self.purge:
            self.high_time += gap
            if self.high_time >= float(self.eco.get("purge_minutes", 15)) * 60:
                self.low_time = 0.0  # le poêle a déjà chauffé fort assez longtemps : c'est propre

    def minutes_to_purge(self):
        if not self.eco.get("purge", True) or self.purge:
            return None
        left = float(self.eco.get("purge_hours", 3)) * 3600 - self.low_time
        return max(0, int(left / 60))

    async def start_purge(self, goal=None, now=None, manual=False):
        stove, auto = self.stove, self.auto
        now = now or time.time()
        if stove.register("power_set") is None:
            raise ValueError("Ce poêle ne permet pas de changer la puissance à distance")
        if stove.phase() != "heating":
            raise ValueError("Le décrassage se fait pendant que le poêle chauffe")
        if self.purge:
            raise ValueError("Décrassage déjà en cours")
        if not self._budget_ok("power_set", PURGE_RESERVE):
            raise ValueError("Limite de modifications du jour atteinte")
        minutes = int(float(self.eco.get("purge_minutes", 15)))
        power = self.purge_power()
        prev = stove.values.get("power_set")
        # Un poêle qui a atteint sa consigne redescend tout seul au minimum : on la monte le temps du décrassage.
        prev_target = stove.target_temp()
        room = stove.room_temp()
        raised = None
        if prev_target is not None and room is not None and room + 1 >= prev_target:
            raised = stove.round_target(max(prev_target, room + 2))
            if raised != prev_target:
                await stove.set_target(raised)
            else:
                raised = None
        await stove.set_power(power)
        self.purge = {"until": now + minutes * 60, "power": power, "prev": prev,
                      "prev_target": prev_target if raised is not None else None,
                      "ctx": self.context if self.context != "purge" else "normal"}
        self._today()["purges"] += 1
        self._save()
        self.last_write = 0.0  # l'air suit tout de suite
        who = "demandé" if manual else f"après {int(self.low_time // 3600)} h à puissance mini"
        auto._action(f"Décrassage ({who}) : {minutes} min à puissance {power} avec plus d'air")

    async def _purge_step(self, goal, now):
        stove, auto = self.stove, self.auto
        if self.purge:
            if stove.phase() != "heating" or goal.get("on") is False or auto.burnout:
                self.purge = None  # le poêle s'arrête : son nettoyage final prend le relais
                return
            if auto.power_hold_until and now < auto.power_hold_until:
                self.purge = None  # vous avez choisi une puissance : elle passe avant
                return
            if now >= self.purge["until"]:
                prev, prev_target = self.purge["prev"], self.purge.get("prev_target")
                self.context = self.purge.get("ctx", "normal")  # on reprend la situation d'avant
                self.purge = None
                if prev_target is not None:
                    await stove.set_target(prev_target)
                    auto.last_correction = 0.0  # la correction par thermomètre se refait tout de suite
                self.low_time = self.high_time = 0.0
                self.last_purge = now
                self._save()
                auto.last_power_change = 0.0  # la puissance automatique reprend la main tout de suite
                if not self.eco.get("auto_power") and isinstance(prev, (int, float)):
                    await stove.set_power(int(prev))
                self.last_write = 0.0
                auto._action("Décrassage terminé : retour au réglage économique")
            return
        if not self.eco.get("purge", True) or stove.register("power_set") is None:
            return
        if self._today()["purges"] >= PURGES_PER_DAY:
            return
        if self.low_time < float(self.eco.get("purge_hours", 3)) * 3600:
            return
        if stove.phase() != "heating" or goal.get("on") is False or goal.get("temp") is None \
                or auto.burnout or auto.mild_pause is not None:
            return
        if auto.power_hold_until and now < auto.power_hold_until:
            return  # puissance choisie à la main : on la respecte
        room = auto.control_temp()
        if room is not None and room >= float(goal["temp"]) + 1.5:
            self.note = "Décrassage reporté : la pièce est déjà bien chaude"
            return
        if not self._budget_ok("power_set", PURGE_RESERVE):
            self.note = "Décrassage reporté : limite de modifications du jour"
            return
        await self.start_purge(goal, now)

    # ------------------------------------------------------- air / granulés
    def _stable_context(self, goal, now):
        """La situation ne change qu'après 30 min stables (le poêle module souvent tout seul)."""
        raw = self._context(goal)
        if raw in ("purge", self.context) or self.context == "purge":
            self.pending_ctx = None
            return raw
        if not self.pending_ctx or self.pending_ctx[0] != raw:
            self.pending_ctx = (raw, now)
        if now - self.pending_ctx[1] >= CONTEXT_STABLE:
            self.pending_ctx = None
            return raw
        return self.context

    def _context(self, goal):
        stove, auto = self.stove, self.auto
        if self.purge:
            return "purge"
        if stove.phase() != "heating":
            return "normal"
        pmin, _ = stove.power_limits()
        level = stove.power_level()
        if level is None or level > pmin:
            return "normal"
        target, room = goal.get("temp"), auto.control_temp()
        if target is not None and room is not None and room >= float(target) + 0.3:
            return "mild"  # même au minimum il fait trop chaud : moins de granulés
        return "low"

    def _extra(self, kind, ctx, now) -> int:
        if not self.eco.get("combustion_auto", True):
            return 0
        if kind == "air":
            return {"purge": 2, "low": 1, "mild": 1}.get(ctx, 0)
        if ctx == "mild" and not (self.pellet_lock_until and now < self.pellet_lock_until):
            return -1
        return 0

    def _want(self, reg, extra):
        step = reg["step"] or 1
        want = float(self.base[reg["key"]]) + extra * step
        if reg["min"] is not None:
            want = max(float(reg["min"]), want)
        if reg["max"] is not None:
            want = min(float(reg["max"]), want)
        return int(want) if want == int(want) else round(want, 2)

    def _adopt(self, reg, now):
        """Première lecture, ou réglage changé à la main sur le poêle : il devient la référence."""
        key, value = reg["key"], reg["value"]
        if key not in self.base:
            self.base[key] = value
            self.written[key] = value
            self._save()
            return
        last = self.written.get(key)
        if last is not None and value != last and now - self.last_write > 600:
            self.base[key] = value
            self.written[key] = value
            self._save()
            self.auto._action(f"{reg['label']} réglé sur le poêle ({_fmt(value)}) : nouvelle référence")

    async def _regulate(self, goal, now):
        auto = self.auto
        self.context = self._stable_context(goal, now)
        if auto.burnout or auto.air_restore or self.stove.phase() not in ("heating", "starting"):
            return  # fin de chauffe : c'est elle qui gère l'air
        air, pellet = self._regs()
        due = self.context == "purge" or self.last_write == 0.0 or now - self.last_write >= COMBUSTION_INTERVAL
        for kind, reg in (("air", air), ("pellet", pellet)):
            if reg is None or reg["value"] is None:
                continue
            self._adopt(reg, now)
            want = self._want(reg, self._extra(kind, self.context, now))
            if want == reg["value"]:
                continue
            if not due:
                continue
            if self._today()["writes"] >= AUTO_WRITES_PER_DAY and want != self.base[reg["key"]]:
                self.note = "Réglage air / granulés : assez de changements pour aujourd'hui"
                continue
            if not self._budget_ok(reg["key"], COMBUSTION_RESERVE):
                self.note = "Réglage air / granulés en pause (limite de modifications du jour)"
                continue
            await self.stove.write({reg["key"]: want})
            self.written[reg["key"]] = want
            self.last_write = now
            self._today()["writes"] += 1
            if kind == "pellet" and want < float(self.base[reg["key"]]):
                self.pellet_cut_at = now
            self._save()
            why = {"purge": "décrassage", "low": "puissance mini", "mild": "intersaison"}.get(self.context, "retour à la référence")
            auto._action(f"{reg['label']} {_fmt(reg['value'])} → {_fmt(want)} ({why})")

    def user_set(self, key, value):
        """Réglage choisi dans l'appli : il devient la référence."""
        self.base[key] = value
        self.written[key] = value
        self.last_write = time.time()
        self._save()

    # --------------------------------------------------------- sécurité
    def on_alarm(self, now=None):
        """Le feu s'est éteint peu après une baisse des granulés : on remonte et on n'y touche plus 7 jours."""
        now = now or time.time()
        if self.alarm_handled:
            return
        info = self.stove.alarm_info() or {}
        if info.get("kind") not in FLAME_ALARMS:
            return
        self.alarm_handled = True
        self.purge = None
        _, pellet = self._regs()
        if not pellet or not self.pellet_cut_at or now - self.pellet_cut_at > PELLET_WATCH:
            return
        self.pellet_lock_until = now + PELLET_LOCK
        key = pellet["key"]
        if key in self.base and self.feedback_info and self.feedback_info.get("kind") == "dirty" \
                and now - self.feedback_info.get("t", 0) < 2 * 86400:
            # la baisse venait de votre retour « vitre noire » : on la reprend
            self.base[key] = self._want({**pellet, "key": key}, 1)
        self.pellet_cut_at = None
        self._save()
        self.auto._action("Feu éteint après une baisse des granulés : granulés remis, plus de baisse pendant 7 jours")

    # ------------------------------------------------------- votre avis
    def feedback(self, kind: str, now=None) -> str:
        if kind not in FEEDBACK:
            raise ValueError("Avis inconnu")
        now = now or time.time()
        air, pellet = self._regs()
        for reg in (air, pellet):
            if reg and reg["value"] is not None and reg["key"] not in self.base:
                self.base[reg["key"]] = reg["value"]
                self.written[reg["key"]] = reg["value"]
        done, todo = [], []

        def move(reg, steps, name, panel):
            if reg and reg["key"] in self.base:
                before = self.base[reg["key"]]
                after = self._want(reg, steps)
                if after != before:
                    self.base[reg["key"]] = after
                    done.append(f"{name} {_fmt(before)} → {_fmt(after)}")
                    return
                todo.append(f"{name} : déjà à la limite du fabricant")
                return
            todo.append(panel)

        if kind == "dirty":
            move(air, 1, "air", "sur l'écran du poêle, montez l'air / l'extracteur d'un cran (environ +10 %)")
            if pellet and pellet["key"] in self.base:
                move(pellet, -1, "granulés", "")
            elif not air:
                todo.append("si la vitre noircit encore demain, baissez aussi les granulés d'un cran")
            tail = "Nettoyez aussi le brasier (petits trous bien débouchés) et la vitre, poêle froid."
        elif kind == "weak":
            move(pellet, 1, "granulés", "sur l'écran du poêle, montez les granulés d'un cran")
            if air and air["key"] in self.base:
                move(air, -1, "air", "")
            tail = "Vérifiez aussi que les granulés sont bien secs."
        else:
            tail = ""
        todo = [t for t in todo if t]
        if kind == "good":
            text = "Parfait : l'appli garde ces réglages."
        else:
            parts = []
            if done:
                parts.append("L'appli a réglé : " + ", ".join(done) + ".")
            if todo:
                parts.append("À faire : " + " ; ".join(todo) + ".")
            parts.append(tail)
            text = " ".join(p for p in parts if p)
        self.feedback_info = {"t": now, "kind": kind, "text": text}
        self.last_write = 0.0  # appliquer au prochain passage
        self._save()
        self.auto._action({"dirty": "Avis : vitre noire / imbrûlés", "good": "Avis : belle flamme",
                           "weak": "Avis : flamme faible"}[kind])
        return text

    # ------------------------------------------------------------- état
    def state(self) -> dict:
        now = time.time()
        air, pellet = self._regs()

        def reg_state(reg, kind):
            if not reg:
                return None
            base = self.base.get(reg["key"], reg["value"])
            return {"key": reg["key"], "label": reg["label"], "value": reg["value"], "base": base,
                    "min": reg["min"], "max": reg["max"],
                    "extra": _signed(self._extra(kind, self.context, now)) if self._extra(kind, self.context, now) else None}

        last = None
        if self.last_purge:
            at = dt.datetime.fromtimestamp(self.last_purge)
            last = at.strftime("%H:%M") if at.date() == dt.date.today() else at.strftime("%d/%m %H:%M")
        return {
            "purge": {
                "enabled": bool(self.eco.get("purge", True)),
                "possible": self.stove.register("power_set") is not None,
                "running": dt.datetime.fromtimestamp(self.purge["until"]).strftime("%H:%M") if self.purge else None,
                "power": self.purge_power(),
                "last": last,
                "low_minutes": int(self.low_time // 60),
                "in_minutes": self.minutes_to_purge(),
            },
            "context": self.context,
            "air": reg_state(air, "air"),
            "pellet": reg_state(pellet, "pellet"),
            "extractor": self.stove.extractor_speed(),
            "pellet_locked": bool(self.pellet_lock_until and now < self.pellet_lock_until),
            "auto": bool(self.eco.get("combustion_auto", True)),
            "note": self.note,
            "feedback": self.feedback_info,
        }
