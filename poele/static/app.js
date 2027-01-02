"use strict";

const $ = (sel) => document.querySelector(sel);
const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
let state = null;
let settings = null;
let program = null;   // copie modifiable du programme
let thermo = null;    // copie modifiable des réglages thermomètre
let eco = null;       // copie modifiable des réglages d'économie
let pendingTarget = null;
let targetTimer = null;
let busy = false;
let session = {};
const isAndroid = () => session.platform === "android";
const isRemote = () => session.role === "remote";   // appli télécommande : ne parle qu'à « Poêle Maison »

// ------------------------------------------------------------------ outils
const fmt = (v, digits = 1) => {
  if (v === null || v === undefined || v === "") return "--";
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  return (Number.isInteger(n) ? String(n) : n.toFixed(digits)).replace(".", ",");
};

function toast(text, error = false) {
  const el = $("#toast");
  el.textContent = text;
  el.className = "toast" + (error ? " err" : "");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add("hidden"), error ? 6000 : 2500);
}

async function api(path, options = {}) {
  const opts = { headers: { "Content-Type": "application/json" }, ...options };
  if (opts.body && typeof opts.body !== "string") opts.body = JSON.stringify(opts.body);
  const res = await fetch(path, opts);
  if (res.status === 401 && path !== "/api/login") {
    showLogin();
    throw new Error("Mot de passe requis");
  }
  let data = null;
  try { data = await res.json(); } catch { /* vide */ }
  if (!res.ok) throw new Error((data && data.detail) || `Erreur ${res.status}`);
  return data;
}

async function action(promise, okText) {
  busy = true;
  try {
    const data = await promise;
    if (data && data.stove) state = data;
    if (okText) toast(okText);
    return data;
  } catch (err) {
    toast(err.message, true);
  } finally {
    busy = false;  // avant de redessiner, sinon les boutons restent grisés
    if (state && state.stove) render();
  }
}

// ----------------------------------------------------------------- onglets
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".page").forEach((p) => p.classList.toggle("active", p.id === "page-" + tab.dataset.page));
    window.scrollTo(0, 0);
    if (tab.dataset.page === "settings") loadDuo();
    if (tab.dataset.page === "settings" && !isRemote()) { loadThermometerInfo(); renderAlarmLog(); loadParameters(); }
  });
});

// ------------------------------------------------------------------ rendu
const PHASE_ICON = { off: "○", heating: "🔥", starting: "✨", idle: "💤", cleaning: "🧹", alarm: "⚠️", unknown: "…" };

function thermostatMode() {
  const t = state.automation.thermometer;
  return t.used && t.mode === "onoff";
}

function render() {
  if (!state) return;
  const s = state.stove;
  const a = state.automation;

  $("#device-name").textContent = s.device ? s.device.name : "Mon Poêle";
  renderLive();

  // bandeau
  const banner = $("#banner");
  const wifiDown = s.wifi && s.wifi.online === false;
  $("#wifi-alert").classList.toggle("hidden", !wifiDown);
  if (wifiDown) {
    $("#wifi-alert-sub").textContent = (s.wifi.last_ok ? `Dernier contact : ${lastContact(s.wifi.last_ok)}. ` : "")
      + "Le poêle fonctionne toujours avec ses boutons, mais ni cette appli ni Easy Connect Plus ne peuvent le piloter.";
  }
  renderWifiStatus(s);
  if (wifiDown) {
    banner.className = "banner hidden";
  } else if (s.error) {
    banner.className = "banner";
    banner.textContent = "⚠️ " + s.error;
  } else if (a.error) {
    banner.className = "banner";
    banner.textContent = "⚠️ Programme : " + a.error;
  } else if (state.demo) {
    banner.className = "banner info";
    banner.textContent = isRemote() ? "Mode démo : poêle simulé dans Poêle Maison." : isAndroid()
      ? "Mode démo : poêle simulé. Réglages → « Changer de compte » pour piloter votre vrai poêle."
      : "Mode démo : poêle simulé. Renseignez vos identifiants Easy Connect Plus pour piloter le vrai poêle.";
  } else {
    banner.className = "banner hidden";
  }

  // messages du poêle
  const alarmShown = !!(s.alarm && s.alarm.active);
  $("#notice").classList.toggle("hidden", !a.notice || (alarmShown && s.status.phase === "alarm"));
  $("#notice").textContent = a.notice ? "ℹ️ " + a.notice : "";
  renderAlarm(s, a, wifiDown);
  $("#burnout-card").classList.toggle("hidden", !a.burnout);
  if (a.burnout) $("#burnout-text").innerHTML = `Le poêle finit ses granulés à puissance mini et <b>s'éteint à ${a.burnout.until}</b>.`;
  const ash = a.ash;
  $("#ash-card").classList.toggle("hidden", !ash || !!a.burnout);
  if (ash) {
    $("#ash-text").textContent = ash.cleaning
      ? "🌬️ Nettoyage final en cours : le poêle souffle fort pour réduire les braises en cendres."
      : ash.cold
      ? `✅ Le poêle a refroidi${ash.flue != null ? ` (fumées ${fmt(ash.flue)} °C)` : ""} : vous pouvez vider le brasier.`
      : `🔥 Cendres encore chaudes${ash.flue != null ? ` (fumées ${fmt(ash.flue)} °C)` : ""} : attendez avant de vider (éteint depuis ${ash.minutes} min).`;
    if (ash.final && !ash.cleaning) $("#ash-text").textContent = "✅ Nettoyage final effectué. " + $("#ash-text").textContent;
  }
  const noCity = settings && settings.economy && !settings.economy.city;
  $("#city-card").classList.toggle("hidden", !noCity || localStorage.getItem("cityLater") === "1");
  const fastOff = settings && settings.economy && !settings.economy.fast_heat && a.thermometer.used;
  $("#fast-card").classList.toggle("hidden", !fastOff || Date.now() < Number(localStorage.getItem("fastLater") || 0));
  const seen = ((a.alarms && a.alarms.log) || []).find((x) => /tirage|composant|surchauffe/i.test(x.title));
  $("#fast-alarm").classList.toggle("hidden", !seen);
  $("#fast-alarm").textContent = seen ? `Votre poêle a signalé « ${seen.title} » le ${seen.at} : faites d'abord vérifier le conduit et l'extracteur.` : "";
  $("#preheat-plan").classList.toggle("hidden", !a.preheat_plan);
  $("#preheat-plan").textContent = a.preheat_plan ? "⏰ " + a.preheat_plan : "";

  renderScene(s, a);

  // état
  const st = statusInfo(s, a);
  $("#status").className = "status " + st.css;
  $("#status-icon").textContent = st.icon;
  $("#status-text").textContent = st.text;

  // température
  const th = a.thermometer;
  if (th.used) {
    $("#room-temp").textContent = fmt(th.temperature);
    $("#room-source").textContent = `${th.name || "Thermomètre"}${th.humidity != null ? " · " + fmt(th.humidity, 0) + "\u00a0%" : ""} (sonde\u00a0du\u00a0poêle : ${fmt(s.room_temp)}\u00a0°C)`;
  } else {
    $("#room-temp").textContent = fmt(s.room_temp);
    if (th.enabled && a.estimated != null) $("#room-temp").textContent = fmt(a.estimated);
    $("#room-source").textContent = th.enabled ? "⚠️ Thermomètre muet, " + (a.estimated != null ? "estimation d'après le poêle" : "sonde du poêle")
      + " · voir pourquoi ›" : "Sonde du poêle";
  }

  $("#prediction").classList.toggle("hidden", !a.prediction);
  $("#prediction").textContent = a.prediction ? "⏱️ " + a.prediction : "";

  // bouton marche
  const wantOn = wantsHeat();
  const btn = $("#btn-power");
  btn.disabled = !s.connected || busy || wifiDown;
  document.querySelectorAll("[data-target]").forEach((b) => { b.disabled = wifiDown; });
  $("#power-levels").querySelectorAll("button").forEach((b) => { b.disabled = wifiDown; });
  btn.className = "power-btn " + (wantOn ? "off" : "on");
  $("#power-label").textContent = a.burnout ? "CONTINUER À CHAUFFER"
    : wantOn ? (a.pending_on && !s.on ? "ANNULER L'ALLUMAGE" : "ÉTEINDRE") : "ALLUMER";

  const away = a.absence;
  const ab = $("#btn-absence");
  ab.classList.toggle("hidden", !away);
  if (away) {
    ab.disabled = btn.disabled;
    ab.classList.toggle("active", away.on);
    ab.setAttribute("aria-pressed", String(away.on));
    $("#absence-title").textContent = away.on ? "🚪 Absence en cours" : "🚪 Absence";
    $("#absence-text").textContent = away.on
      ? (away.usual != null ? `Appuyez pour revenir à ${fmt(away.usual)} °C` : "Appuyez pour l'arrêter")
      : "Baisse la température de 2 °C";
  }

  // consigne
  const target = pendingTarget ?? a.goal.temp ?? s.target_temp;
  $("#target-value").textContent = fmt(target);
  let hint = "";
  if (th.used && th.mode === "offset" && s.target_temp != null && a.goal.temp != null && s.target_temp !== a.goal.temp) {
    hint = `Consigne envoyée au poêle : ${fmt(s.target_temp)} °C (corrigée)`;
  } else if (thermostatMode()) {
    hint = "Le thermostat allume et éteint le poêle pour tenir cette température.";
  }
  if (a.program_enabled) hint = (hint ? hint + " · " : "") + "Modifier ici = jusqu'au prochain créneau";
  $("#target-hint").textContent = hint;

  // puissance
  const levels = $("#power-levels");
  if (s.power) {
    $("#power-card").classList.remove("hidden");
    if (levels.childElementCount !== s.power.max - s.power.min + 1) {
      levels.innerHTML = "";
      for (let i = s.power.min; i <= s.power.max; i++) {
        const b = document.createElement("button");
        b.textContent = i;
        b.dataset.level = i;
        b.addEventListener("click", () => action(api("/api/power-level", { method: "POST", body: { value: i } }), `Puissance ${i}`));
        levels.appendChild(b);
      }
    }
    levels.querySelectorAll("button").forEach((b) => b.classList.toggle("active", Number(b.dataset.level) === s.power.value));
    const auto = settings && settings.economy && settings.economy.auto_power;
    levels.classList.toggle("hidden", !!auto);
    $("#power-card .muted.small.center").classList.toggle("hidden", !!auto);
    $("#power-card .card-title").textContent = auto ? "⚡ Puissance : automatique" : "Puissance du poêle";
    $("#power-auto-hint").textContent = auto
      ? (a.power_note || `Actuellement ${fmt(s.power.value)} sur ${s.power.max}. L'appli choisit la plus basse qui suffit.`)
      : "";
  } else {
    $("#power-card").classList.add("hidden");
  }

  // programme
  if (a.program_enabled) {
    $("#program-now").textContent = `${a.goal.reason} → ${a.goal.text}`;
    $("#program-next").textContent = a.next ? "Ensuite : " + a.next.text : "";
  } else {
    $("#program-now").textContent = "Programmation désactivée";
    $("#program-next").textContent = isRemote() ? "Elle se règle dans l'appli Poêle Maison." : "Activez-la dans l'onglet Programme.";
  }
  $("#btn-resume").classList.toggle("hidden", !a.override);
  const ecoText = { preheat: "⏰ Préchauffage : allumé en avance pour être chaud au début du créneau",
    pause: "💤 Pause courte : le poêle reste au ralenti plutôt que de s'éteindre et se rallumer" }[a.eco_mode];
  $("#eco-note").classList.toggle("hidden", !ecoText);
  $("#eco-note").textContent = ecoText || "";
  if (a.mild_pause && !ecoText) {
    $("#eco-note").classList.remove("hidden");
    $("#eco-note").textContent = "⏸️ Pause : la pièce est assez chaude, le poêle se rallumera tout seul quand elle refroidira";
  }
  $("#regulation").classList.toggle("hidden", !a.regulation);
  $("#regulation").textContent = a.regulation ? "🌡️ " + a.regulation : "";
  $("#last-action").textContent = a.last_action ? "Dernière action : " + a.last_action : "";

  // capteurs
  const rows = s.sensors.map((x) => `<div>${x.label}</div><div>${fmt(x.value)} ${x.unit}</div>`);
  if (th.enabled && th.battery != null) rows.push(`<div>Pile thermomètre</div><div>${th.battery} %</div>`);
  $("#sensors").innerHTML = rows.join("") || '<div class="muted">Aucune</div><div></div>';
  $("#footer-info").textContent = `Modifications mémorisées aujourd'hui : ${s.writes.used} / ${s.writes.limit}`;

  if (state.efficiency) renderEco(state.efficiency);
  renderDosage(s.dosage || []);
  renderAir(s.air || []);
  if (a && a.combustion) renderCombustion(a.combustion);
  renderPrecision(a, state.efficiency);

  // infos poêle
  if (s.device) {
    $("#device-info").innerHTML = [
      ["Nom", s.device.name], ["Modèle", s.device.product || "—"], ["N° de série", s.device.serial],
      ["En ligne", s.device.online ? "Oui" : "Non"],
    ].map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join("");
  }
}

// ----------------------------------------------------------------- commandes
function wantsHeat() {
  const s = state.stove, a = state.automation;
  if (thermostatMode()) return a.goal.on === true;
  return (s.on && !a.burnout) || !!a.pending_on;
}

$("#btn-power").addEventListener("click", async () => {
  const wantOn = wantsHeat();
  if (wantOn) {
    const cancel = state.automation.pending_on && !state.stove.on;
    const ok = await ask(cancel ? "Annuler l'allumage prévu ?" : "Éteindre le poêle ?",
      cancel ? "Le poêle ne s'allumera pas." : "Il finit de brûler ses granulés, puis s'arrête. "
        + "Le programme reprendra la main au prochain créneau.",
      cancel ? "Oui, annuler" : "Oui, éteindre", "Non, laisser allumé");
    if (!ok) return;
  }
  await action(api("/api/power", { method: "POST", body: { on: !wantOn } }),
    wantOn ? "Extinction demandée" : "Allumage demandé");
  const a = state && state.automation;
  if (!wantOn && a && a.notice) toast(a.notice, true);
});

$("#btn-off-now").addEventListener("click", async () => {
  if (!await ask("Éteindre tout de suite ?", "Sans finir de brûler les granulés.", "Oui, éteindre", "Non")) return;
  action(api("/api/power", { method: "POST", body: { on: false, now: true } }), "Extinction demandée");
});

// ------------------------------------------------------------------ alarmes
function renderAlarm(s, a, wifiDown) {
  const info = s.alarm && s.alarm.active ? (s.alarm.info || { title: "Alarme du poêle", advice: "", resettable: false }) : null;
  $("#alarm-card").classList.toggle("hidden", !info);
  if (!info) return;
  $("#alarm-title").textContent = info.title;
  $("#alarm-label").textContent = info.label ? "Code affiché par le poêle : " + info.label : "";
  $("#alarm-advice").textContent = info.advice || "";
  const left = a.alarms ? a.alarms.resets_left : 2;
  const remote = info.resettable && left > 0 && !wifiDown;
  $("#alarm-actions").classList.toggle("hidden", !remote);
  $("#alarm-left").textContent = remote ? `Réarmements à distance encore possibles : ${left} (sur 12 h)` : "";
  let local = "";
  if (info.safety) local = "🔒 Alarme de sécurité : il faut aller voir le poêle. Réarmez-le sur place une fois la cause corrigée.";
  else if (!info.resettable) local = "Ce poêle ne se réarme pas à distance : en général, maintenez le bouton marche/arrêt du poêle appuyé quelques secondes.";
  else if (left <= 0) local = "Déjà deux réarmements à distance en 12 h : allez vérifier le poêle sur place avant de le rallumer.";
  $("#alarm-local").classList.toggle("hidden", !local);
  $("#alarm-local").textContent = local;
}

const RELIGHT_CHECK = "Faites-le seulement si vous êtes sûr que :\n"
  + "• le réservoir contient des granulés,\n• le brasier est vide (pas de granulés non brûlés),\n"
  + "• la porte et le cendrier sont fermés.\n\nSinon, allez d'abord vérifier sur place.";
$("#btn-alarm-relight").addEventListener("click", async () => {
  if (!await ask("Rallumer le poêle ?", RELIGHT_CHECK, "Oui, rallumer", "Non", false)) return;
  action(api("/api/alarm/reset", { method: "POST", body: { relight: true } }), "Alarme réarmée, rallumage en cours");
});
$("#btn-alarm-reset").addEventListener("click", async () => {
  if (!await ask("Réarmer l'alarme ?", "Le poêle ne sera pas rallumé.", "Oui, réarmer", "Non", false)) return;
  action(api("/api/alarm/reset", { method: "POST", body: { relight: false } }), "Alarme réarmée");
});

function renderAlarmLog() {
  const log = state && state.automation.alarms ? state.automation.alarms.log : [];
  $("#alarm-log").innerHTML = log.length
    ? log.map((e) => `<div>${e.at}</div><div>${e.title}${e.label ? " · " + e.label : ""}${e.reset ? " · réarmée à distance" : ""}</div>`).join("")
    : '<div class="muted">Aucune alarme</div><div></div>';
}

/** Un seul état, en clair, calculé par l'appli (et pas le libellé brut du poêle, parfois trompeur). */
/** Éteint par le programme : dire quand il reprend, sinon on croit à une panne. */
function offUntil(a) {
  if (!a.program_enabled || !a.goal || a.goal.on !== false || !a.next || !a.next.text || /éteint/i.test(a.next.text)) return "";
  return " par le programme · reprise " + a.next.text.split(" → ")[0];
}

function statusInfo(s, a) {
  const mode = stoveMode(s, a);
  const texts = {
    alarm: ["⚠️", "Alarme", "alarm"],
    burnout: ["🌬️", a.burnout ? `Extinction en cours · arrêt à ${a.burnout.until}` : "Extinction en cours", "cleaning"],
    cleaning: ["🌬️", "Extinction : le poêle souffle les braises", "cleaning"],
    off: a.mild_pause ? ["⏸️", "En pause : assez chaud", "off"]
      : ["○", a.pending_on ? "Éteint · allumage demandé" : "Éteint" + offUntil(a), "off"],
    starting: ["✨", "Allumage en cours", "starting"],
    heating: a.fast ? ["🚀", "Chauffe rapide", "heating"] : ["🔥", "En chauffe", "heating"],
    idle: ["💤", "En veille", "idle"],
  };
  const [icon, text, css] = texts[mode] || [PHASE_ICON[s.status.phase] || "●", s.status.label || "Inconnu", s.status.phase];
  return { icon, text, css };
}

$("#fast-yes").addEventListener("click", async () => {
  const res = await action(api("/api/settings", { method: "PUT", body: { economy: { ...settings.economy, fast_heat: true } } }), "Chauffe rapide activée");
  if (res) { applySettings(res); refreshState(); }
});
$("#fast-later").addEventListener("click", () => {
  localStorage.setItem("fastLater", String(Date.now() + 3 * 86400000));   // on repose la question dans 3 jours
  render();
});

// --------------------------------------------------------- poêle illustré
function stoveMode(s, a) {
  const phase = s.status.phase;
  const label = String(s.status.label || "").toLowerCase();
  if (s.alarm && s.alarm.active && phase === "alarm") return "alarm";
  if (a.burnout) return "burnout";
  if (phase === "off" && (s.status.code === 6 || /xtinct|ettoyage|clean|shut/.test(label))) return "cleaning";
  return phase;
}

function renderScene(s, a) {
  const mode = stoveMode(s, a);
  const scene = $("#scene");
  scene.dataset.mode = mode;
  $("#hero").dataset.mode = mode;
  const p = s.power ? s.power : null;
  const real = (s.sensors.find((x) => x.key === "real_power_get") || {}).value;
  const level = typeof real === "number" && real > 0 ? real : (p ? p.value : 3);
  const frac = p && p.max > p.min ? Math.min(1, Math.max(0, (level - p.min) / (p.max - p.min))) : 0.5;
  scene.style.setProperty("--p", mode === "heating" ? frac.toFixed(2) : "0");
  const display = { off: "OFF", alarm: "ALARME", cleaning: "NETTOY.", burnout: "ARRÊT", starting: "ALLUM.", idle: "ECO",
    unknown: "--" }[mode] || (level ? "P" + level : "ON");
  $("#svg-display").textContent = display;

  const target = pendingTarget ?? a.goal.temp ?? s.target_temp;
  $("#target-chip-value").textContent = fmt(target);
  const facts = [];
  const eff = state.efficiency;
  if (eff && eff.outdoor && eff.outdoor.temp != null) facts.push(["🌤️", "Dehors", `${fmt(eff.outdoor.temp)} °C`]);
  const flue = (s.sensors.find((x) => x.key === "temp_gas_flue_get") || {}).value;
  if (typeof flue === "number" && s.on) facts.push(["🔥", "Fumées", `${fmt(flue)} °C`]);
  if (p && s.on) {
    facts.push(["⚡", "Puissance", `${level} / ${p.max}`]);
  }
  if (eff && eff.today) facts.push(["🌾", "Aujourd'hui", `${fmt(eff.today.kg)} kg`]);
  $("#hero-facts").innerHTML = facts.map(([i, k, v]) => `<div><b>${v}</b><span>${i} ${k}</span></div>`).join("");
  $("#sheet-info").innerHTML = s.sensors.map((x) => `<div>${x.label}</div><div>${fmt(x.value)} ${x.unit}</div>`).join("");
}

// ---------------------------------------------------- réglages (feuille)
function openSheet() { $("#sheet").classList.remove("hidden"); document.body.classList.add("sheet-open"); }
function closeSheet() { $("#sheet").classList.add("hidden"); document.body.classList.remove("sheet-open"); }
$("#scene").addEventListener("click", openSheet);
$("#target-chip").addEventListener("click", openSheet);
$("#sheet-ok").addEventListener("click", closeSheet);
$("#sheet").addEventListener("click", (e) => { if (e.target === $("#sheet")) closeSheet(); });

// ------------------------------------------------- « mis à jour il y a… »
function renderLive() {
  if (!state) return;
  const s = state.stove;
  let text;
  if (s.updated_at) {
    const sec = Math.max(0, Math.round((Date.now() - new Date(s.updated_at).getTime()) / 1000));
    text = sec < 60 ? `il y a ${sec} s` : `il y a ${Math.round(sec / 60)} min`;
    text = "Mis à jour " + text;
  } else {
    text = s.error ? "Pas de connexion" : "Connexion au poêle…";
  }
  $("#device-sub").textContent = text + (state.demo ? " · mode démo" : "");
  const fresh = s.updated_at && Date.now() - new Date(s.updated_at).getTime() < 120000;
  document.querySelector(".live-dot").classList.toggle("ok", !!fresh);
}
setInterval(renderLive, 1000);

let dosageKey = "";
function renderDosage(list) {
  const key = JSON.stringify(list.map((d) => [d.key, d.value]));
  if (key === dosageKey) return;
  dosageKey = key;
  if (!list.length) {
    $("#dosage").innerHTML = `<p class="muted small">Votre poêle ne permet pas de régler le dosage à distance
      (c'est le cas de la plupart des poêles). Ce sont donc les automatismes ci-dessus qui évitent l'excès de
      granulés : puissance la plus basse qui suffit, et mode intersaison quand même la puissance mini chauffe trop.
      Si des granulés s'accumulent encore dans le brasier, réduisez le dosage (« recette » ou « correction
      granulés ») dans le menu du poêle, d'un seul cran à la fois, ou faites-le régler par votre installateur.</p>`;
    return;
  }
  $("#dosage").innerHTML = list.map((d) => `<div class="dosage-row"><span>${d.label}</span>
      <div class="stepper small-stepper">
        <button class="round-btn" data-dose="${d.key}" data-delta="-1">−</button>
        <div class="stepper-value"><span>${d.value == null ? "--" : fmt(d.value, 0)}</span></div>
        <button class="round-btn hot" data-dose="${d.key}" data-delta="1">+</button>
      </div><span class="muted small">Réglage du fabricant : de ${d.min ?? "?"} à ${d.max ?? "?"}</span></div>`).join("")
    + `<p class="muted small">Baissez d'un cran si des granulés s'accumulent, montez d'un cran si le feu s'éteint.
      Les limites du fabricant ne peuvent pas être dépassées (sécurité).</p>`;
}
let airKey = "";
function renderAir(list) {
  const key = JSON.stringify(list.map((d) => [d.key, d.value]));
  if (key === airKey) return;
  airKey = key;
  if (!list.length) {
    $("#air").innerHTML = `<p class="muted small">Votre poêle ne permet pas de régler l'air de combustion à distance.
      En fin de chauffe, c'est son propre nettoyage final qui souffle (extracteur à fond) : l'appli vérifie
      qu'il a bien eu lieu. Si le brasier garde des braises ou des imbrûlés, augmentez la « correction air »
      ou « extracteur » dans le menu du poêle, d'un cran à la fois, ou demandez à votre installateur.</p>`;
    return;
  }
  $("#air").innerHTML = list.map((d) => `<div class="dosage-row"><span>${d.label}</span>
      <div class="stepper small-stepper">
        <button class="round-btn" data-dose="${d.key}" data-delta="-1">−</button>
        <div class="stepper-value"><span>${d.value == null ? "--" : fmt(d.value, 0)}</span></div>
        <button class="round-btn hot" data-dose="${d.key}" data-delta="1">+</button>
      </div><span class="muted small">Réglage du fabricant : de ${d.min ?? "?"} à ${d.max ?? "?"}</span></div>`).join("")
    + `<p class="muted small">Plus d'air = flamme plus vive et brasier plus propre, mais un peu plus de chaleur
      perdue dans le conduit. Un cran à la fois.</p>`;
}
$("#air").addEventListener("click", (e) => {
  const b = e.target.closest("[data-dose]");
  if (!b) return;
  const d = (state.stove.air || []).find((x) => x.key === b.dataset.dose);
  if (!d || d.value == null) return;
  const value = d.value + Number(b.dataset.delta) * (d.step || 1);
  action(api("/api/dosage", { method: "POST", body: { key: d.key, value } }), `Air : ${fmt(value, 0)}`);
});

$("#city-save").addEventListener("click", async () => {
  const city = $("#city-input").value.trim();
  if (!city) { localStorage.setItem("cityLater", "1"); render(); return; }
  const economy = { ...(settings.economy || {}), city };
  const res = await action(api("/api/settings", { method: "PUT", body: { economy } }), "Ville enregistrée ✔");
  if (res) { applySettings(res); refreshState(); }
});

$("#dosage").addEventListener("click", (e) => {
  const b = e.target.closest("[data-dose]");
  if (!b) return;
  const d = (state.stove.dosage || []).find((x) => x.key === b.dataset.dose);
  if (!d || d.value == null) return;
  const value = d.value + Number(b.dataset.delta) * (d.step || 1);
  action(api("/api/dosage", { method: "POST", body: { key: d.key, value } }), `Dosage : ${fmt(value, 0)}`);
});

function changeTarget(delta) {
  const s = state.stove;
  const current = pendingTarget ?? state.automation.goal.temp ?? s.target_temp ?? 20;
  const step = s.target.step || 1;
  pendingTarget = Math.min(s.target.max, Math.max(s.target.min, Math.round((current + delta * step) / step) * step));
  render();
  clearTimeout(targetTimer);
  targetTimer = setTimeout(async () => {
    const value = pendingTarget;
    await action(api("/api/target", { method: "POST", body: { value } }), `Température voulue : ${fmt(value)} °C`);
    pendingTarget = null;
    render();
  }, 1300);
}
document.querySelectorAll("[data-target]").forEach((b) => b.addEventListener("click", () => {
  if (state) changeTarget(Number(b.dataset.target));
}));
$("#room-source").addEventListener("click", () => {
  const t = state && state.automation.thermometer;
  if (t && t.enabled) document.querySelector('.tab[data-page="settings"]').click();
});
$("#btn-absence").addEventListener("click", () => {
  const on = !state.automation.absence.on;
  action(api("/api/absence", { method: "POST", body: { on } }), on ? "Absence : 2 °C de moins" : "Retour : température habituelle");
});
$("#btn-resume").addEventListener("click", () => action(api("/api/override/cancel", { method: "POST" }), "Programme repris"));

$("#btn-refresh").addEventListener("click", async () => {
  const b = $("#btn-refresh");
  b.classList.add("spin");
  await action(api("/api/refresh", { method: "POST" }), "Données à jour");
  b.classList.remove("spin");
  loadHistory();
});

// ------------------------------------------------------------------ courbe
let chartPoints = [];
let chartRange = Number(localStorage.getItem("chartRange")) || 24;   // heures affichées
const CHART = { W: 340, H: 190, L: 24, R: 4, T: 8, TB: 140, PB: 150, PH: 22 };  // TB : bas des températures ; PB…PB+PH : puissance

async function loadHistory() {
  try { chartPoints = await api("/api/history"); } catch { return; }
  drawChart();
}

const pad2 = (n) => String(n).padStart(2, "0");
const JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];

/** Graduations de l'axe du temps selon la durée affichée. */
function timeTicks(t0, t1) {
  const span = t1 - t0;
  const ticks = [];
  if (span > 24 * 3600) {                                 // 7 jours : un trait par jour, à minuit
    const d = new Date(t0 * 1000);
    d.setHours(0, 0, 0, 0);
    for (d.setDate(d.getDate() + 1); d.getTime() / 1000 <= t1; d.setDate(d.getDate() + 1)) {
      ticks.push({ t: d.getTime() / 1000, label: `${JOURS[d.getDay()]} ${d.getDate()}`, day: true });
    }
    return ticks;
  }
  const step = span <= 3600 ? 600 : span <= 6 * 3600 ? 3600 : 3 * 3600;
  const d = new Date(t0 * 1000);
  d.setMinutes(0, 0, 0);
  for (let t = d.getTime() / 1000; t <= t1; t += Math.min(step, 3600)) {
    const x = new Date(t * 1000);
    if (t < t0 || (step === 3 * 3600 && x.getHours() % 3)) continue;
    ticks.push({ t, label: step >= 3600 ? `${pad2(x.getHours())}h` : `${pad2(x.getHours())}:${pad2(x.getMinutes())}`,
      day: x.getHours() === 0 && x.getMinutes() === 0 });
  }
  return ticks;
}

function drawChart() {
  const svg = $("#chart");
  const { W, H, L, R, T, TB, PB, PH } = CHART;
  document.querySelectorAll("#chart-range button").forEach((b) => b.classList.toggle("on", Number(b.dataset.range) === chartRange));
  const t1 = Date.now() / 1000, t0 = t1 - chartRange * 3600;
  const points = chartPoints.filter((p) => p.t >= t0 - 600);
  if (points.length < 2) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" fill="#888" font-size="12" text-anchor="middle">La courbe se remplit au fil du temps…</text>`;
    $("#chart-read").textContent = "";
    return;
  }
  const inView = points.filter((p) => p.t >= t0);
  const vals = (inView.length ? inView : points).flatMap((p) => [p.room, p.ext, p.goal, p.out]).filter((v) => v != null);
  $("#legend-out").classList.toggle("hidden", !points.some((p) => p.out != null));
  $("#legend-ext").classList.toggle("hidden", !points.some((p) => p.ext != null));
  const lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const y = (v) => TB - ((v - lo) / Math.max(1, hi - lo)) * (TB - T);
  const gapMax = chartRange <= 6 ? 5 * 60 : 16 * 60;          // trou dans les mesures : on coupe la ligne
  const line = (key, color, width = 2, dash = "") => {
    let d = "", prev = null;
    for (const p of points) {
      if (p[key] == null) { prev = null; continue; }
      const jump = !prev || p.t - prev.t > gapMax;
      d += `${jump ? "M" : "L"}${x(Math.max(p.t, t0)).toFixed(1)},${y(p[key]).toFixed(1)}`;
      prev = p;
    }
    return d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" ${dash}/>` : "";
  };
  // périodes de marche (une bande par période)
  let bands = "", start = null;
  points.forEach((p, i) => {
    const next = points[i + 1];
    if (p.on && start == null) start = p.t;
    if (start != null && (!next || !next.on || next.t - p.t > gapMax)) {
      const end = next && next.t - p.t <= gapMax ? next.t : p.t;
      bands += `<rect x="${x(Math.max(start, t0)).toFixed(1)}" y="${T}" width="${Math.max(0.5, x(end) - x(Math.max(start, t0))).toFixed(1)}" height="${TB - T}" fill="#f07c1e" opacity=".08"/>`;
      start = null;
    }
  });
  // puissance réelle, en bas (marches 0 à 5)
  let pw = "";
  points.forEach((p, i) => {
    const next = points[i + 1];
    if (!p.power || !next || next.t - p.t > gapMax) return;
    const h = (Math.min(5, p.power) / 5) * PH;
    pw += `<rect x="${x(Math.max(p.t, t0)).toFixed(1)}" y="${(PB + PH - h).toFixed(1)}" width="${Math.max(0.3, x(next.t) - x(Math.max(p.t, t0))).toFixed(1)}" height="${h.toFixed(1)}" fill="#c0392b" opacity=".75"/>`;
  });
  // grilles
  let grid = "";
  const vstep = hi - lo > 8 ? 2 : 1;
  for (let v = lo; v <= hi; v += vstep) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#2c2c33"/>`
      + `<text x="2" y="${(y(v) + 3.5).toFixed(1)}" fill="#888" font-size="9.5">${v}°</text>`;
  }
  for (const k of timeTicks(t0, t1)) {
    const xx = x(k.t).toFixed(1);
    grid += `<line x1="${xx}" x2="${xx}" y1="${T}" y2="${PB + PH}" stroke="${k.day ? "#4a4a55" : "#2c2c33"}"/>`
      + `<text x="${xx}" y="${TB + 8.5}" fill="#888" font-size="9" text-anchor="middle">${k.label}</text>`;
  }
  grid += `<line x1="${L}" x2="${W - R}" y1="${PB + PH}" y2="${PB + PH}" stroke="#2c2c33"/>`;
  svg.innerHTML = bands + grid + pw
    + line("goal", "#8bc34a", 1.8, 'stroke-dasharray="5 4"') + line("out", "#b0b0bb", 1.5, 'stroke-dasharray="2 3"')
    + line("room", "#f07c1e", chartRange <= 6 ? 2 : 1.6) + line("ext", "#4fc3f7", 2.2)
    + `<line id="chart-cursor" y1="${T}" y2="${PB + PH}" stroke="#fff" stroke-width="1" opacity="0" />`;
  showReading(inView[inView.length - 1] || points[points.length - 1], false);
}

/** Valeurs à l'heure touchée. */
function showReading(p, cursor = true) {
  if (!p) return;
  const d = new Date(p.t * 1000);
  const when = chartRange > 24 ? `${JOURS[d.getDay()]} ${d.getDate()} · ` : "";
  const parts = [`<b>${when}${pad2(d.getHours())}:${pad2(d.getMinutes())}</b>`];
  if (p.room != null) parts.push(`sonde ${fmt(p.room)}°`);
  if (p.ext != null) parts.push(`thermo ${fmt(p.ext)}°`);
  parts.push(p.goal != null ? `objectif ${fmt(p.goal)}°` : "arrêt prévu");
  parts.push(p.on ? `puissance ${p.power || 0}` : "éteint");
  if (p.flue != null) parts.push(`fumées ${Math.round(p.flue)}°`);
  if (p.out != null) parts.push(`dehors ${fmt(p.out)}°`);
  $("#chart-read").innerHTML = parts.join(" · ");
  const c = $("#chart-cursor");
  if (c && cursor) {
    const t1 = Date.now() / 1000, t0 = t1 - chartRange * 3600;
    const xx = CHART.L + ((Math.max(p.t, t0) - t0) / (t1 - t0)) * (CHART.W - CHART.L - CHART.R);
    c.setAttribute("x1", xx); c.setAttribute("x2", xx); c.setAttribute("opacity", ".6");
  }
}

function chartTouch(ev) {
  const box = $("#chart").getBoundingClientRect();
  const fx = ((ev.clientX - box.left) / box.width) * CHART.W;
  const t1 = Date.now() / 1000, t0 = t1 - chartRange * 3600;
  const t = t0 + ((fx - CHART.L) / (CHART.W - CHART.L - CHART.R)) * (t1 - t0);
  let best = null;
  for (const p of chartPoints) if (p.t >= t0 && (!best || Math.abs(p.t - t) < Math.abs(best.t - t))) best = p;
  showReading(best);
}
$("#chart").addEventListener("pointerdown", chartTouch);
$("#chart").addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "touch") chartTouch(e); });
document.querySelectorAll("#chart-range button").forEach((b) => b.addEventListener("click", () => {
  chartRange = Number(b.dataset.range);
  localStorage.setItem("chartRange", chartRange);
  drawChart();
}));

// --------------------------------------------------------------- programme
function minutes(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }

function renderWeek() {
  const week = $("#week");
  const offMode = program.outside.mode === "off";
  let html = "";
  for (let d = 0; d < 7; d++) {
    let spans = "";
    for (const s of program.slots) {
      if (!s.enabled) continue;
      const a = minutes(s.start), b = minutes(s.end);
      const pieces = [];
      if (a < b) { if (s.days.includes(d)) pieces.push([a, b]); }
      else if (a > b) {
        if (s.days.includes(d)) pieces.push([a, 1440]);
        if (s.days.includes((d + 6) % 7)) pieces.push([0, b]);
      } else if (s.days.includes(d)) pieces.push([0, 1440]);
      for (const [p, q] of pieces) {
        spans += `<span style="left:${(p / 1440) * 100}%;width:${((q - p) / 1440) * 100}%">${q - p > 150 ? fmt(s.temp) + "°" : ""}</span>`;
      }
    }
    html += `<div class="week-row"><b>${DAYS[d]}</b><div class="week-bar ${offMode ? "off" : ""}">${spans}</div></div>`;
  }
  html += `<div class="week-scale"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></div>`;
  week.innerHTML = html;
}

function renderProgram() {
  $("#prog-enabled").checked = program.enabled;
  const box = $("#slots");
  box.innerHTML = "";
  program.slots.forEach((slot, idx) => {
    const el = document.createElement("div");
    el.className = "slot" + (slot.enabled ? "" : " disabled");
    el.innerHTML = `
      <div class="slot-head">
        <b>Créneau ${idx + 1}</b>
        <input type="checkbox" class="switch" ${slot.enabled ? "checked" : ""} aria-label="Activer">
      </div>
      <div class="days">${DAYS.map((d, i) => `<button data-day="${i}" class="${slot.days.includes(i) ? "active" : ""}">${d}</button>`).join("")}</div>
      <div class="times">
        <label>De<input type="time" class="t-start" value="${slot.start}"></label>
        <label>À<input type="time" class="t-end" value="${slot.end}"></label>
      </div>
      <div class="stepper">
        <button class="round-btn t-minus">−</button>
        <div class="stepper-value"><span>${fmt(slot.temp)}</span><span class="deg">°C</span></div>
        <button class="round-btn hot t-plus">+</button>
      </div>
      <button class="delete-btn wide-btn">🗑 Supprimer ce créneau</button>`;
    el.querySelector(".switch").addEventListener("change", (e) => { slot.enabled = e.target.checked; renderProgram(); });
    el.querySelectorAll(".days button").forEach((b) => b.addEventListener("click", () => {
      const d = Number(b.dataset.day);
      slot.days = slot.days.includes(d) ? slot.days.filter((x) => x !== d) : [...slot.days, d].sort();
      renderProgram();
    }));
    el.querySelector(".t-start").addEventListener("change", (e) => { if (e.target.value) { slot.start = e.target.value; renderWeek(); } });
    el.querySelector(".t-end").addEventListener("change", (e) => { if (e.target.value) { slot.end = e.target.value; renderWeek(); } });
    el.querySelector(".t-minus").addEventListener("click", () => { slot.temp = Math.max(5, slot.temp - 0.5); renderProgram(); });
    el.querySelector(".t-plus").addEventListener("click", () => { slot.temp = Math.min(35, slot.temp + 0.5); renderProgram(); });
    el.querySelector(".delete-btn").addEventListener("click", async () => {
      if (await ask("Supprimer ce créneau ?", `${slot.start} – ${slot.end} · ${fmt(slot.temp)} °C`, "Oui, supprimer", "Non")) {
        program.slots.splice(idx, 1); renderProgram();
      }
    });
    box.appendChild(el);
  });
  document.querySelectorAll("[data-outside]").forEach((b) => b.classList.toggle("active", b.dataset.outside === program.outside.mode));
  $("#outside-temp-row").classList.toggle("hidden", program.outside.mode !== "temp");
  $("#outside-temp").textContent = fmt(program.outside.temp);
  renderWeek();
}

$("#prog-enabled").addEventListener("change", (e) => { program.enabled = e.target.checked; });
$("#btn-add-slot").addEventListener("click", () => {
  program.slots.push({ id: "c" + Date.now(), enabled: true, days: [0, 1, 2, 3, 4, 5, 6], start: "18:00", end: "22:00", temp: 20 });
  renderProgram();
  window.scrollTo(0, document.body.scrollHeight);
});
document.querySelectorAll("[data-outside]").forEach((b) => b.addEventListener("click", () => {
  program.outside.mode = b.dataset.outside; renderProgram();
}));
$("#outside-minus").addEventListener("click", () => { program.outside.temp = Math.max(5, program.outside.temp - 0.5); renderProgram(); });
$("#outside-plus").addEventListener("click", () => { program.outside.temp = Math.min(35, program.outside.temp + 0.5); renderProgram(); });
$("#btn-save-program").addEventListener("click", async () => {
  const bad = program.slots.find((s) => s.enabled && s.days.length === 0);
  if (bad) return toast("Choisissez au moins un jour pour chaque créneau", true);
  if (!program.enabled && await ask("Activer la programmation ?", "Le poêle suivra ces horaires automatiquement.", "Oui, activer", "Plus tard", false)) program.enabled = true;
  const res = await action(api("/api/settings", { method: "PUT", body: { program } }), "Programme enregistré ✔");
  if (res) { applySettings(res); refreshState(); }
});

// -------------------------------------------------------------- thermomètre
let thermoLink = null;   // façon de le relier affichée : "shelly" ou "ble"

function renderThermo() {
  const cloud = (state && state.shelly) || {};
  $("#th-enabled").checked = thermo.enabled;
  $("#th-options").classList.toggle("hidden", !thermo.enabled);
  document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === thermo.mode));
  $("#onoff-options").classList.toggle("hidden", thermo.mode !== "onoff");
  $("#th-hyst").value = thermo.hysteresis;
  $("#th-minon").value = thermo.min_on_minutes;
  $("#th-minoff").value = thermo.min_off_minutes;
  $("#th-name").value = thermo.name;
  $("#th-mac").value = thermo.ble_mac;
  const link = thermoLink || (cloud.configured ? "shelly" : thermo.ble_mac ? "ble" : null);
  document.querySelectorAll("[data-link]").forEach((b) => b.classList.toggle("active", b.dataset.link === link));
  $("#link-shelly").classList.toggle("hidden", link !== "shelly");
  $("#link-ble").classList.toggle("hidden", link !== "ble");
  $("#shelly-ok").classList.toggle("hidden", !cloud.configured);
  $("#shelly-setup").classList.toggle("hidden", !!cloud.configured);
}

const SOURCES = { shelly: "par la passerelle Shelly", bluetooth: "en Bluetooth", http: "par Internet" };

/** Pourquoi le thermomètre ne donne rien, en clair. */
function thermoProblem() {
  const cloud = state.shelly || {};
  if (cloud.device) return cloud.error || "En attente d'une nouvelle mesure de la passerelle (quelques minutes).";
  if (cloud.configured) return cloud.error || "Choisissez votre thermomètre ci-dessous.";
  if (settings && settings.thermometer.ble_mac) return (state.bluetooth || "Écoute en cours : il parle une fois par minute") + ".";
  return "Pas encore relié : choisissez comment ci-dessous.";
}

let readingKey = "";
function renderReading() {
  if (!state || !thermo) return;
  const t = state.automation.thermometer;
  let html = "";
  if (t.enabled && t.used) {
    const more = [t.humidity != null ? `${fmt(t.humidity, 0)} % d'humidité` : "", t.battery != null ? `pile ${t.battery} %` : ""].filter(Boolean).join(" · ");
    const age = Math.round(t.age_minutes);
    html = `<div class="th-live ok"><b>${fmt(t.temperature)} °C</b><div>✅ Reçu ${esc(SOURCES[t.source] || t.source)}, ${age < 1 ? "à l'instant" : `il y a ${age} min`}
      <div class="muted small">${more}</div></div></div>`;
  } else if (t.enabled) {
    html = `<div class="th-live"><b>-- °C</b><div>⏳ ${esc(thermoProblem())}</div></div>`;
  }
  $("#th-reading").innerHTML = html;
  const cloud = state.shelly || {};
  const key = `${cloud.configured}|${cloud.device}`;
  if (key !== readingKey) { readingKey = key; renderThermo(); }
}

/** Enregistre tout de suite les réglages du thermomètre (sans bouton à chercher). */
async function saveThermo(okText) {
  const res = await action(api("/api/settings", { method: "PUT", body: { thermometer: thermo } }), okText);
  applySettings(res || settings);
  await refreshState();
}

$("#th-enabled").addEventListener("change", (e) => {
  thermo.enabled = e.target.checked;
  saveThermo(thermo.enabled ? "Thermomètre activé" : "Thermomètre désactivé : sonde du poêle utilisée");
});
document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { thermo.mode = b.dataset.mode; saveThermo("Enregistré ✔"); }));
document.querySelectorAll("[data-link]").forEach((b) => b.addEventListener("click", () => { thermoLink = b.dataset.link; renderThermo(); }));
$("#btn-save-th").addEventListener("click", () => {
  thermo.hysteresis = Number($("#th-hyst").value) || 0.5;
  thermo.min_on_minutes = Number($("#th-minon").value) || 0;
  thermo.min_off_minutes = Number($("#th-minoff").value) || 0;
  thermo.name = $("#th-name").value.trim() || "Thermomètre";
  thermo.ble_mac = $("#th-mac").value.trim().toUpperCase();
  saveThermo("Réglages enregistrés ✔");
});

/** Liste de thermomètres trouvés, avec un bouton « Choisir ». */
function showFound(box, list, empty, choose) {
  box.innerHTML = list.length ? "" : `<div class="note warn">${empty}</div>`;
  for (const d of list) {
    const row = document.createElement("div");
    row.className = "scan-item";
    const info = d.encrypted ? "protégé par un code : passez par la passerelle Shelly, ou réinitialisez-le"
      : d.temperature == null ? "trouvé, température à venir" : `${fmt(d.temperature)} °C`;
    row.innerHTML = `<div><b>${esc(d.name || d.code || "Thermomètre")}</b><br><span class="small muted">${info}</span></div>`;
    if (!d.encrypted) {
      const b = document.createElement("button");
      b.className = "small-btn";
      b.textContent = "Choisir";
      b.addEventListener("click", () => choose(d));
      row.appendChild(b);
    }
    box.appendChild(row);
  }
}

// ---- par la passerelle Shelly (Internet)
async function shellyCall(body, button) {
  const box = $("#shelly-results");
  if (button) button.disabled = true;
  box.innerHTML = body.forget ? "" : '<p class="muted">Connexion à Shelly…</p>';
  try {
    const res = await api("/api/shelly", { method: "PUT", body });
    box.innerHTML = "";
    $("#shelly-key").value = "";
    applySettings(res.settings);
    await refreshState();
    renderThermo();
    if (body.forget) return;
    if (res.device) toast("Thermomètre relié ✔");
    if (!body.device && (!res.device || res.sensors.length > 1)) {
      showFound(box, res.sensors, "Compte connecté, mais aucun thermomètre n'y apparaît. Ajoutez-le dans l'appli Shelly "
        + "(étape 2), attendez qu'elle affiche sa température, puis relancez la recherche.", (d) => shellyCall({ device: d.id }));
    }
  } catch (err) {
    box.innerHTML = `<p class="error">${esc(err.message)}</p>`;
  } finally {
    if (button) button.disabled = false;
  }
}
$("#btn-shelly").addEventListener("click", (e) =>
  shellyCall({ server: $("#shelly-server").value.trim(), key: $("#shelly-key").value.trim() }, e.currentTarget));
$("#btn-shelly-again").addEventListener("click", (e) => shellyCall({ server: state.shelly.server }, e.currentTarget));
$("#btn-shelly-forget").addEventListener("click", async () => {
  if (await ask("Déconnecter le compte Shelly ?", "La clé est effacée de l'appli.", "Oui, déconnecter", "Non")) shellyCall({ forget: true });
});

// ---- directement en Bluetooth
$("#btn-scan").addEventListener("click", async () => {
  const box = $("#scan-results"), button = $("#btn-scan");
  if (window.AndroidApp && AndroidApp.requestBluetooth() !== "ok") {
    box.innerHTML = '<div class="note">Autorisez « Appareils à proximité », puis appuyez à nouveau sur Rechercher.</div>';
    return;
  }
  button.disabled = true;
  box.innerHTML = `<div class="note">🔎 Recherche… <b id="scan-left">70</b> s au plus.<br>Votre thermomètre ne parle qu'une fois
    par minute : laissez l'appli ouverte.</div>`;
  let left = 70;
  const timer = setInterval(() => { const el = $("#scan-left"); if (el && left > 0) el.textContent = --left; }, 1000);
  try {
    showFound(box, await api("/api/thermometre/scan"), "Rien trouvé. Vérifiez que l'écran du thermomètre est allumé, "
      + "rapprochez le téléphone à moins de 3 mètres et recommencez. Si cela ne donne toujours rien, son Bluetooth est peut-être coupé : "
      + "appuyez 1 fois sur son bouton (« SEt »), puis maintenez-le 5 secondes.", (d) => {
      thermo.ble_mac = d.mac;
      if (d.name) thermo.name = d.name.slice(0, 40);
      box.innerHTML = "";
      saveThermo("Thermomètre relié ✔");
    });
  } catch (err) {
    box.innerHTML = `<p class="error">${esc(err.message)}</p>`;
  } finally {
    clearInterval(timer);
    button.disabled = false;
  }
});

async function loadThermometerInfo() {
  try {
    const info = await api("/api/thermometre");
    $("#push-url").textContent = info.push_url;
    $("#push-example").textContent = info.push_url + "20.5";
  } catch { /* ignore */ }
  loadRegisters();
}
$("#btn-copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("#push-url").textContent); toast("Adresse copiée"); }
  catch { toast("Copie impossible : sélectionnez le texte", true); }
});

// -------------------------------------------------------- Wi-Fi du poêle
function lastContact(iso) {
  const d = new Date(iso);
  const today = new Date();
  const hm = `${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === today.toDateString() ? `aujourd'hui à ${hm}` : `le ${d.toLocaleDateString("fr-FR")} à ${hm}`;
}

function renderWifiStatus(s) {
  const w = s.wifi || {};
  const el = $("#wifi-status");
  if (state && state.demo) { el.innerHTML = '<span class="muted">Mode démo</span>'; $("#wifi-last").textContent = ""; return; }
  if (w.online === true) el.innerHTML = '<span class="ok-text">✅ Connecté</span>';
  else if (w.online === false) el.innerHTML = '<span class="bad-text">❌ Déconnecté</span>';
  else el.innerHTML = '<span class="muted">Vérification…</span>';
  $("#wifi-last").textContent = w.last_ok ? "Dernier contact : " + lastContact(w.last_ok) : "";
}

const hasAndroid = () => !!window.AndroidApp && typeof AndroidApp.openWifiSettings === "function";
const btnStoveApp = () => hasAndroid() ? '<button class="wide-btn secondary" data-act="app">📲 Ouvrir Easy Connect Plus</button>' : "";
const btnWifi = () => hasAndroid() ? '<button class="wide-btn secondary" data-act="wifi">⚙️ Ouvrir les réglages Wi-Fi du téléphone</button>' : "";
const k = (t) => `<span class="key">${t}</span>`;

const WIFI_STEPS = [
  () => `<h3>Avant de commencer</h3>
    <ul>
      <li>Le poêle est <b>sous tension</b> (interrupteur à l'arrière). Pas besoin de l'allumer.</li>
      <li>Sur le module Wi-Fi à l'arrière du poêle, le sélecteur <b>WIFI / BLUETOOTH</b> est sur <b>WIFI</b>.</li>
      <li>Votre box Internet fonctionne et émet en <b>2,4 GHz</b> : le module ne voit pas le 5 GHz.</li>
      <li>Vous avez le <b>mot de passe de votre Wi-Fi</b> (souvent sur l'étiquette de la box).</li>
      <li>Vous êtes <b>près du poêle</b> avec ce téléphone.</li>
    </ul>
    <div class="tip">ℹ️ Seule l'appli officielle <b>Easy Connect Plus</b> sait parler au module Wi-Fi pendant son
      installation. Ça prend 5 minutes, une seule fois. Ensuite, Mon Poêle reprend la main.</div>`,
  () => `<span class="step-num">Étape 1</span><h3>Ouvrez Easy Connect Plus</h3>
    <p>Dans « Mes poêles », appuyez sur les <b>3 points ⋮</b> à côté de votre poêle, puis sur ${k("Configurer le Wi-Fi")}.</p>
    ${btnStoveApp()}
    <div class="tip">Le poêle n'est pas dans la liste ? Appuyez sur ${k("+")} en bas à droite pour l'ajouter.
      Le n° de série est sur la carte de garantie ou dans le réservoir à granulés ; l'adresse MAC et le code
      d'enregistrement sont sur l'étiquette « ET » de la notice du kit Wi-Fi. Puis ${k("ENREGISTRER LE POÊLE")}.</div>`,
  () => `<span class="step-num">Étape 2</span><h3>Choisissez la configuration par Wi-Fi</h3>
    <p>Appuyez sur ${k("CONFIGURER VIA WI-FI")} <span class="muted small">(ou « CONFIGURA VIA WI-FI »)</span>.</p>
    <p>L'écran « Connexion Navel » s'affiche.</p>`,
  () => `<span class="step-num">Étape 3</span><h3>Connectez le téléphone au poêle</h3>
    <p>Quittez Easy Connect Plus, ouvrez les <b>réglages Wi-Fi</b> du téléphone et choisissez le réseau
      <b>NAVEL_xxxxxx</b> : c'est le module de votre poêle.</p>
    ${btnWifi()}
    <div class="tip">Le téléphone dit « Pas d'accès à Internet » ? C'est normal : choisissez de <b>rester connecté</b>.</div>
    <div class="tip">Aucun réseau NAVEL_ ? Coupez le poêle à l'interrupteur 1 minute puis remettez-le. Si votre module
      a un petit bouton <b>RESET</b>, un appui de 5 secondes le remet en mode installation (selon le modèle).</div>`,
  () => `<span class="step-num">Étape 4</span><h3>Revenez dans Easy Connect Plus</h3>
    <p>Appuyez sur ${k("SE CONNECTER ET CONTINUER")}, puis sur ${k("CONTINUER SANS INTERNET")} et confirmez avec ${k("OK")}.</p>
    ${btnStoveApp()}`,
  () => `<span class="step-num">Étape 5</span><h3>Choisissez votre box</h3>
    <p>La liste des réseaux Wi-Fi s'affiche. Choisissez <b>votre box</b>, tapez son <b>mot de passe</b>,
      puis appuyez sur ${k("CONNECTER")}.</p>
    <div class="tip">Votre box n'est pas dans la liste ? Elle émet sans doute seulement en 5 GHz, ou elle est trop
      loin du poêle (un répéteur Wi-Fi près du poêle règle ce problème).</div>`,
  () => `<span class="step-num">Étape 6</span><h3>Remettez le téléphone sur votre box</h3>
    <p>Retournez dans les réglages Wi-Fi du téléphone et quittez le réseau <b>NAVEL_xxxxxx</b>.
      Le téléphone revient tout seul sur votre box.</p>
    ${btnWifi()}`,
  () => `<span class="step-num">Étape 7</span><h3>Terminez dans Easy Connect Plus</h3>
    <p>Rouvrez Easy Connect Plus et appuyez sur ${k("X")} en haut à droite. Attendez le message
      « Configuration terminée », puis appuyez sur ${k("ALLER À LA LISTE")}.</p>
    <p>Une petite <b>prise 🔌</b> à côté du poêle : il est connecté !</p>
    ${btnStoveApp()}`,
  () => `<span class="step-num">Dernière étape</span><h3>On vérifie</h3>
    <p>Appuyez sur le bouton : Mon Poêle demande au serveur du poêle s'il le voit.</p>
    <button class="wide-btn primary" data-act="check">🔄 Vérifier la connexion</button>
    <div id="wifi-check" class="tip hidden"></div>`,
];
let wifiStep = 0;

function showWifiStep() {
  $("#wifi-step").innerHTML = WIFI_STEPS[wifiStep]();
  $("#wifi-bar").style.width = `${((wifiStep + 1) / WIFI_STEPS.length) * 100}%`;
  $("#wifi-prev").style.visibility = wifiStep === 0 ? "hidden" : "visible";
  $("#wifi-next").textContent = wifiStep === WIFI_STEPS.length - 1 ? "Terminer" : (wifiStep === 0 ? "C'est bon, on y va →" : "Fait, suivant →");
  $("#wifi-help .wizard").scrollTop = 0;
}

function openWifiHelp() {
  wifiStep = 0;
  showWifiStep();
  $("#wifi-help").classList.remove("hidden");
}

document.querySelectorAll("[data-wifi-help]").forEach((b) => b.addEventListener("click", openWifiHelp));
$("#wifi-close").addEventListener("click", () => $("#wifi-help").classList.add("hidden"));
$("#wifi-prev").addEventListener("click", () => { if (wifiStep > 0) { wifiStep--; showWifiStep(); } });
$("#wifi-next").addEventListener("click", () => {
  if (wifiStep < WIFI_STEPS.length - 1) { wifiStep++; showWifiStep(); } else { $("#wifi-help").classList.add("hidden"); }
});
$("#wifi-step").addEventListener("click", async (e) => {
  const act = e.target.closest("[data-act]");
  if (!act) return;
  if (act.dataset.act === "app") {
    if (AndroidApp.openStoveApp() === "store") toast("Easy Connect Plus n'est pas installée : installez-la depuis le Play Store");
  } else if (act.dataset.act === "wifi") {
    AndroidApp.openWifiSettings();
  } else if (act.dataset.act === "check") {
    const box = $("#wifi-check");
    box.classList.remove("hidden");
    box.textContent = "Vérification… (jusqu'à une minute)";
    act.disabled = true;
    try {
      const data = await api("/api/wifi/check", { method: "POST" });
      state = data; render();
      if (data.stove.wifi && data.stove.wifi.online) {
        box.innerHTML = '<b class="ok-text">✅ Le poêle est connecté !</b> Vous pouvez fermer cet assistant.';
      } else {
        box.innerHTML = '<b class="bad-text">❌ Le poêle n\'est pas encore visible.</b> Attendez 2 minutes et réessayez. '
          + "Sinon : redémarrez la box, vérifiez qu'elle émet en 2,4 GHz, rapprochez-la du poêle (ou ajoutez un "
          + "répéteur), puis recommencez depuis l'étape 1.";
      }
    } catch (err) {
      box.innerHTML = `<b class="bad-text">❌ ${err.message}</b>`;
    } finally {
      act.disabled = false;
    }
  }
});

// ---------------------------------------------------------------- économies
const eur = (v) => (v == null ? "--" : Number(v).toFixed(2).replace(".", ","));
const ECO_FIELDS = [
  ["#eco-pause", "min_pause_minutes"], ["#eco-preheat", "preheat_minutes"],
  ["#eco-burnout", "burnout_minutes"], ["#eco-mild-over", "mild_overshoot"], ["#eco-mild-min", "mild_minutes"],
  ["#eco-purge-hours", "purge_hours"], ["#eco-purge-min", "purge_minutes"],
  ["#eco-price", "bag_price"], ["#eco-bag", "bag_kg"], ["#eco-kgmin", "kg_per_hour_min"], ["#eco-kgmax", "kg_per_hour_max"],
];

function renderEco(e) {
  $("#eco-today-kg").textContent = fmt(e.today.kg);
  $("#eco-today-eur").textContent = eur(e.today.eur);
  $("#eco-today-h").textContent = fmt(e.today.hours);
  $("#eco-today-ign").textContent = e.today.ignitions;
  $("#eco-compare").textContent = e.yesterday.kg > 0
    ? `Hier : ${fmt(e.yesterday.kg)} kg · ${eur(e.yesterday.eur)} €`
    : "Les chiffres se remplissent au fil de la journée.";

  const max = Math.max(0.5, ...e.bars.map((b) => b.kg));
  $("#eco-bars").innerHTML = e.bars.map((b, i) => {
    const d = new Date(b.date + "T12:00:00");
    const label = i === e.bars.length - 1 ? "Auj." : DAYS[(d.getDay() + 6) % 7];
    return `<div class="bar${i === e.bars.length - 1 ? " today" : ""}"><em>${b.kg ? fmt(b.kg) : ""}</em>`
      + `<i style="height:${(b.kg / max) * 80}%"></i>${label}</div>`;
  }).join("");
  const rows = [
    ["Sur 7 jours", `${fmt(e.week.kg)} kg · ${eur(e.week.eur)} €`],
    ["Sur 30 jours", `${fmt(e.month.kg)} kg · ${eur(e.month.eur)} €`],
  ];
  if (e.avg_day_kg) rows.push(["Moyenne par jour", `${fmt(e.avg_day_kg)} kg`]);
  if (e.bag_days) rows.push(["Un sac dure", `≈ ${fmt(e.bag_days)} jours`]);
  rows.push(["Allumages (7 j)", String(e.week.ignitions)]);
  $("#eco-week").innerHTML = rows.map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join("");

  $("#eco-tips").innerHTML = e.tips.map((t) => `<li>${t}</li>`).join("");
  $("#eco-tips-card").classList.toggle("hidden", !e.tips.length);

  const f = e.flue;
  const flueRows = [];
  if (f) {
    flueRows.push(["Fumées", `${fmt(f.temp)} °C`]);
    if (f.delta != null) flueRows.push(["Écart fumées – pièce", `${fmt(f.delta)} °C`]);
    if (f.efficiency != null) flueRows.push(["Rendement estimé", `≈ ${fmt(f.efficiency, 0)} %`]);
    if (f.baseline != null) flueRows.push(["Référence à cette puissance", `${fmt(f.baseline)} °C`]);
    if (f.drift != null) flueRows.push(["Dérive depuis le nettoyage", `${f.drift > 0 ? "+" : ""}${fmt(f.drift)} °C`]);
    else if (f.learning) flueRows.push(["Référence", "en cours d'apprentissage…"]);
  } else {
    flueRows.push(["Fumées", "non publiées par ce poêle"]);
  }
  if (e.cleaned) flueRows.push(["Dernier nettoyage noté", e.cleaned.split("-").reverse().join("/")]);
  $("#eco-flue").innerHTML = flueRows.map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join("");
  $("#eco-clean-alert").classList.toggle("hidden", !e.cleaning_alert);
  $("#eco-clean-alert").textContent = e.cleaning_alert ? "🧹 " + e.cleaning_alert : "";

  $("#eco-temps").innerHTML = e.temperatures
    .map((t) => `<div>${t.label}</div><div>${t.value == null ? "—" : fmt(t.value) + " °C"}</div>`).join("");
  const l = e.learned;
  const learned = [
    ["Montée en température", `${fmt(l.heat_rate)} °C/h${l.heat_known ? "" : " (valeur de départ)"}`],
    ["Refroidissement poêle éteint", `${fmt(l.cool_rate)} °C/h${l.cool_known ? "" : " (valeur de départ)"}`],
  ];
  const m = l.model;
  if (m) {
    learned.push(["Précision du modèle", `${m.confidence} %${m.confidence < 50 ? " (en apprentissage)" : ""}`]);
    if (m.loss_per_10 != null) learned.push(["Pertes de la maison", `${fmt(m.loss_per_10)} °C/h par 10 °C d'écart avec dehors`]);
    for (const g of m.gains) {
      learned.push([`Puissance ${g.level}`, `+${fmt(g.g)} °C/h${g.known ? " (mesuré)" : " (estimé)"}`]);
    }
    if (m.hold) {
      learned.push([`Pour tenir ${fmt(m.hold.target)} °C`, `puissance ${m.hold.power} (besoin ${fmt(m.hold.need)} °C/h`
        + `${m.hold.out != null ? `, ${fmt(m.hold.out)} °C dehors` : ""})`]);
      if (m.hold.too_strong) learned.push(["Intersaison", "même la puissance mini chauffe trop : cycles marche/arrêt"]);
    }
    learned.push(["Météo prévue", m.forecast ? "utilisée pour le préchauffage" : "indiquez votre ville ci-dessous"]);
  }
  if (e.outdoor) {
    learned.push(["Extérieur", e.outdoor.temp != null ? `${fmt(e.outdoor.temp)} °C${e.outdoor.label ? " · " + e.outdoor.label : ""}`
      : (e.outdoor.error || "en attente de la météo…")]);
  }
  $("#eco-learned").innerHTML = learned.map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join("");
}

function renderEcoSettings() {
  $("#eco-auto-power").checked = !!eco.auto_power;
  $("#eco-anticipate").checked = !!eco.anticipate;
  $("#eco-clean-shutdown").checked = !!eco.clean_shutdown;
  $("#eco-mild").checked = !!eco.mild_cycle;
  $("#eco-boost-air").checked = eco.boost_air !== false;
  $("#eco-purge").checked = eco.purge !== false;
  $("#eco-comb-auto").checked = eco.combustion_auto !== false;
  $("#eco-fast").checked = !!eco.fast_heat;
  for (const [sel, key] of ECO_FIELDS) $(sel).value = eco[key];
  $("#eco-city").value = eco.city || "";
}

$("#btn-save-eco").addEventListener("click", async () => {
  eco.auto_power = $("#eco-auto-power").checked;
  eco.anticipate = $("#eco-anticipate").checked;
  eco.clean_shutdown = $("#eco-clean-shutdown").checked;
  eco.mild_cycle = $("#eco-mild").checked;
  eco.boost_air = $("#eco-boost-air").checked;
  eco.purge = $("#eco-purge").checked;
  eco.combustion_auto = $("#eco-comb-auto").checked;
  eco.fast_heat = $("#eco-fast").checked;
  if (!eco.fast_heat) localStorage.setItem("fastLater", String(Date.now() + 30 * 86400000));
  for (const [sel, key] of ECO_FIELDS) {
    const v = Number(String($(sel).value).replace(",", "."));
    if (!Number.isNaN(v)) eco[key] = v;
  }
  eco.city = $("#eco-city").value.trim();
  const res = await action(api("/api/settings", { method: "PUT", body: { economy: eco } }), "Réglages enregistrés ✔");
  if (res) { applySettings(res); refreshState(); }
});

// ------------------------------------------------------------ au degré près
function renderPrecision(a, e) {
  if (!a) return;
  const rows = [];
  const p = a.precision;
  if (p) {
    rows.push(["Écart moyen à l'objectif", `${fmt(p.mae)} °C <span class="muted small">(sur ${fmt(p.hours)} h)</span>`]);
    rows.push(["Temps à ± 0,5 °C", `${p.within} %`]);
    if (Math.abs(p.bias) >= 0.15) rows.push(["Tendance", `${p.bias > 0 ? "+" : ""}${fmt(p.bias)} °C ${p.bias > 0 ? "(un peu au-dessus)" : "(un peu en dessous)"}`]);
  } else {
    rows.push(["Précision mesurée", "après quelques heures de chauffe à objectif fixe"]);
  }
  if (a.power_note) rows.push(["Puissance", a.power_note.replace("Puissance auto : ", "")]);
  const m = e && e.learned && e.learned.model;
  if (m && m.probe && m.probe.heating != null) {
    const b = m.probe.heating;
    rows.push(["Sonde du poêle en chauffe", `${b > 0 ? "+" : ""}${fmt(b)} °C par rapport au thermomètre (corrigé)`]);
  }
  if (m && m.bias) rows.push(["Correction du moment", `${m.bias > 0 ? "+" : ""}${fmt(m.bias)} °C/h`]);
  if (a.estimated != null) rows.push(["Thermomètre muet", `pièce estimée à ${fmt(a.estimated)} °C (sonde corrigée)`]);
  $("#prec-status").innerHTML = rows.map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join("");
}

// ------------------------------------------------- réglages du poêle (liste)
const PARAM_GROUPS = { base: "Pilotage", combustion: "Combustion", fan: "Ventilation", chrono: "Programmateur du poêle", other: "Autres" };
/** Texte venu du poêle : jamais interprété comme du HTML. */
function esc(v) {
  return String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function loadParameters() {
  try {
    const list = await api("/api/parameters");
    if (!list.length) { $("#params").innerHTML = '<p class="muted small">Connectez le poêle pour voir ses réglages.</p>'; return; }
    let html = "", group = "";
    for (const p of list) {
      if (p.group !== group) { group = p.group; html += `<div class="sub-title">${PARAM_GROUPS[group] || group}</div>`; }
      // plage affichée seulement pour une valeur chiffrée (pas pour « ON », « OFF »…)
      const numeric = typeof p.value === "number" || /^-?\d+([.,]\d+)?$/.test(String(p.value ?? ""));
      const range = numeric && p.min != null && p.max != null ? ` <span class="muted small">(${fmt(p.min, 1)} à ${fmt(p.max, 1)})</span>` : "";
      html += `<div class="param-row${p.managed ? " managed" : ""}"><div><b>${esc(p.label)}</b> · ${esc(p.value ?? "—")}${range}
        <div class="muted small">${esc(p.note)}</div></div><span class="param-badge">${p.managed ? "Auto" : "—"}</span></div>`;
    }
    $("#params").innerHTML = html;
  } catch { /* ignore */ }
}

$("#btn-copy-diag").addEventListener("click", async () => {
  if (!registers.length) await loadRegisters();
  const text = registers.map((r) => [r.key, r.name, r.label ?? "", `${r.min ?? ""}..${r.max ?? ""}`, r.eeprom ? "eeprom" : ""].join("\t")).join("\n");
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement("textarea");
    t.value = text; document.body.appendChild(t); t.select();
    document.execCommand("copy"); t.remove();
  }
  toast("Liste copiée : collez-la dans votre message");
});

// -------------------------------------------------------------- combustion
const COMB_CTX = { low: "puissance mini", mild: "intersaison", purge: "décrassage", normal: "" };
function combRow(r, kind) {
  if (!r) return [kind === "air" ? "Air / extracteur" : "Granulés",
    "à régler sur le poêle"];
  const now = fmt(r.value, 1);
  const extra = r.extra ? ` (référence ${fmt(r.base, 1)}, ${r.extra} cran)` : "";
  return [r.label, now + extra];
}
function renderCombustion(c) {
  const p = c.purge;
  const rows = [];
  if (!p.possible) rows.push(["Décrassage", "impossible : puissance non réglable à distance"]);
  else if (p.running) rows.push(["Décrassage", `<b>en cours</b> jusqu'à ${p.running} (puissance ${p.power})`]);
  else if (!p.enabled) rows.push(["Décrassage", "désactivé"]);
  else if (p.low_minutes > 0) rows.push(["Décrassage", `dans ${Math.floor(p.in_minutes / 60)} h ${String(p.in_minutes % 60).padStart(2, "0")} si le poêle reste au minimum`]);
  else rows.push(["Décrassage", "automatique après des heures au minimum"]);
  if (p.last) rows.push(["Dernier décrassage", p.last]);
  rows.push(combRow(c.air, "air"));
  rows.push(combRow(c.pellet, "pellet"));
  if (c.extractor) rows.push([c.extractor.label, `${fmt(c.extractor.value, 0)} tr/min`]);
  if (COMB_CTX[c.context]) rows.push(["En ce moment", COMB_CTX[c.context]]);
  if (c.pellet_locked) rows.push(["Granulés", "baisse bloquée 7 jours (le feu s'était éteint)"]);
  $("#comb-status").innerHTML = rows.map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join("");
  $("#comb-note").textContent = c.note || "";
  $("#comb-note").classList.toggle("hidden", !c.note);
  const f = c.feedback;
  const recent = f && Date.now() / 1000 - f.t < 2 * 86400;
  $("#comb-feedback").textContent = recent ? f.text : "";
  $("#comb-feedback").classList.toggle("hidden", !recent);
  document.querySelectorAll("[data-flame]").forEach((b) => b.classList.toggle("active", !!recent && b.dataset.flame === f.kind));
  $("#btn-purge").disabled = !p.possible || !!p.running || !(state && state.stove && state.stove.status.phase === "heating");
}
document.querySelectorAll("[data-flame]").forEach((b) => b.addEventListener("click", async () => {
  const res = await action(api("/api/combustion/feedback", { method: "POST", body: { kind: b.dataset.flame } }));
  if (res && res.message) toast("Noté ✔");
}));
$("#btn-purge").addEventListener("click", () =>
  action(api("/api/purge", { method: "POST" }), "Décrassage lancé"));

$("#btn-cleaned").addEventListener("click", async () => {
  if (await ask("Le poêle vient d'être nettoyé ?", "L'appli repart d'une nouvelle référence pour les fumées.", "Oui", "Non", false)) {
    action(api("/api/efficiency/cleaned", { method: "POST" }), "Noté : nouvelle référence");
  }
});

// --------------------------------------------------------------- registres
let registers = [];
async function loadRegisters() {
  try { registers = await api("/api/registers"); renderRegisters(); } catch { /* ignore */ }
}
function renderRegisters() {
  const q = $("#reg-filter").value.toLowerCase();
  $("#registers").innerHTML = registers
    .filter((r) => !q || r.key.includes(q) || String(r.name).toLowerCase().includes(q))
    .map((r) => `<div><span>${r.name}<b>${r.key}</b></span><span>${r.label ?? "—"}</span></div>`).join("");
}
$("#reg-filter").addEventListener("input", renderRegisters);

// ------------------------------------------------------------- démarrage
function applySettings(s) {
  settings = s;
  program = JSON.parse(JSON.stringify(s.program));
  thermo = JSON.parse(JSON.stringify(s.thermometer));
  eco = JSON.parse(JSON.stringify(s.economy || {}));
  renderProgram();
  renderThermo();
  renderEcoSettings();
}

async function refreshState() {
  if (busy) return;
  try {
    state = await api("/api/state");
    document.body.classList.remove("offline");
    render();
    renderReading();
  } catch (err) {
    $("#device-sub").textContent = isRemote() ? "Maison injoignable" : "Serveur injoignable";
    document.querySelector(".live-dot").classList.remove("ok");
    if (isRemote()) {
      state = null;                                       // rien de périmé à l'écran sans le dire
      document.body.classList.add("offline");
      $("#banner").className = "banner";
      $("#banner").textContent = "📡 " + err.message;
    }
  }
}

// ------------------------------------------------------ compte (Android)
async function loadAccount() {
  if (!isAndroid() || isRemote()) return;
  $("#android-card").classList.remove("hidden");
  try {
    const acc = await api("/api/account");
    $("#acc-current").textContent = acc.demo ? "Démo" : acc.email;
    $("#acc-email").value = acc.email || "";
    $("#acc-brand").value = acc.brand || "easyconnectplus";
  } catch { /* ignore */ }
  updateBatteryHint();
}

function updateBatteryHint() {
  if (!window.AndroidApp) return;
  const ok = AndroidApp.batteryExempt();
  $("#battery-hint").textContent = ok
    ? "✅ L'appli peut rester active : le programme fonctionne même téléphone en veille."
    : "⚠️ Conseillé : autorisez l'appli à rester active, sinon le téléphone peut la mettre en pause.";
  $("#btn-battery").classList.toggle("hidden", ok);
}

function showSetup(cancelable) {
  $("#setup-error").textContent = "";
  $("#btn-setup-cancel").classList.toggle("hidden", !cancelable);
  $("#setup").classList.remove("hidden");
}

async function saveAccount(body) {
  $("#setup-error").textContent = "";
  $("#btn-setup-ok").disabled = true;
  $("#btn-setup-ok").textContent = "Connexion au poêle…";
  try {
    await api("/api/account", { method: "PUT", body });
    $("#setup").classList.add("hidden");
    session = await api("/api/session");
    applySettings(await api("/api/settings"));
    await loadAccount();
    await refreshState();
    toast(body.demo ? "Mode démo" : "Compte connecté ✔");
  } catch (err) {
    $("#setup-error").textContent = err.message;
  } finally {
    $("#btn-setup-ok").disabled = false;
    $("#btn-setup-ok").textContent = "Se connecter";
  }
}

$("#setup-form").addEventListener("submit", (e) => {
  e.preventDefault();
  saveAccount({ email: $("#acc-email").value.trim(), password: $("#acc-password").value, brand: $("#acc-brand").value, demo: false });
});
$("#btn-demo").addEventListener("click", () => saveAccount({ demo: true }));
$("#btn-setup-cancel").addEventListener("click", () => $("#setup").classList.add("hidden"));
$("#btn-account").addEventListener("click", () => showSetup(true));
$("#btn-battery").addEventListener("click", () => {
  AndroidApp.requestBattery();
  setTimeout(updateBatteryHint, 4000);
});

function showLogin() { $("#login").classList.remove("hidden"); $("#login-password").focus(); }

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/api/login", { method: "POST", body: { password: $("#login-password").value } });
    $("#login").classList.add("hidden");
    start();
  } catch (err) {
    $("#login-error").textContent = err.message;
  }
});

async function start() {
  session = await api("/api/session");
  if (session.auth_required && !session.authenticated) return showLogin();
  document.body.classList.toggle("remote-app", isRemote());
  if (isRemote()) return startRemote();
  if (isAndroid()) {
    $("#duo-group").classList.remove("hidden");
    $("#btn-setup-move").classList.remove("hidden");
    if (session.role === "standby") return showStandby();
  }
  if (session.needs_setup) showSetup(false);
  loadAccount();
  applySettings(await api("/api/settings"));
  await refreshState();
  loadHistory();
  setInterval(refreshState, 10000);
  setInterval(loadHistory, 5 * 60000);
}

// ------------------------- « Poêle Maison » et la télécommande « Mon Poêle »
let duo = null;
let duoTimer = null;

async function loadDuo() {
  if (!isAndroid()) return;
  try { duo = await api("/api/duo"); } catch { return; }
  const n = duo.peers;
  $("#duo-title").textContent = isRemote() ? "Liaison" : "Téléphones";
  $("#duo-status").innerHTML = isRemote()
    ? (duo.reachable ? '<div class="note eco">✅ Relié au téléphone de la maison</div>' : `<div class="note warn">📡 ${esc(duo.error || "Connexion à la maison…")}</div>`)
    : `<b>🏠 Ce téléphone pilote le poêle</b><p class="muted small">${n
      ? `${n} télécommande${n > 1 ? "s" : ""} reliée${n > 1 ? "s" : ""}.`
      : "Laissez-le branché à la maison, à moins de 10 m du thermomètre. Sur vos autres téléphones, installez l'appli « Mon Poêle »."}</p>`;
  const box = $("#duo-actions");
  box.innerHTML = "";
  const add = (text, css, fn) => {
    const b = document.createElement("button");
    b.className = "wide-btn " + css;
    b.textContent = text;
    b.addEventListener("click", fn);
    box.appendChild(b);
  };
  if (isRemote()) {
    add("🔗 Relier à nouveau", "secondary", async () => {
      if (await ask("Oublier la liaison actuelle ?", "Il faudra taper un nouveau code, affiché dans Poêle Maison.", "Oui", "Non")) {
        await api("/api/duo/unlink", { method: "POST", body: {} });
        showLink();
      }
    });
  } else {
    add("➕ Relier un téléphone", "primary", () => showCode(false));
    add("📦 Déménager sur un autre téléphone", "secondary", showMove);
    if (n) add("Déconnecter toutes les télécommandes", "secondary", async () => {
      if (!await ask("Déconnecter toutes les télécommandes ?", "Il faudra les relier à nouveau avec un code.", "Oui, déconnecter", "Non")) return;
      await api("/api/duo/forget", { method: "POST", body: {} });
      loadDuo();
    });
  }
  $("#duo-away-status").innerHTML = duo.away ? '<div class="note eco">✅ Tailscale est prêt sur le téléphone de la maison</div>' : "";
}

function openDuo(html) {
  clearInterval(duoTimer);
  $("#duo-box").innerHTML = html;
  $("#duo").classList.remove("hidden");
}
function closeDuo() {
  clearInterval(duoTimer);
  $("#duo").classList.add("hidden");
}

/** Affiche le code à taper sur l'autre téléphone, et attend qu'il arrive. moving : ce téléphone va tout recevoir. */
async function showCode(moving) {
  const first = await action(api("/api/duo/code", { method: "POST", body: {} }));
  if (!first) return;
  const c = first.code;
  openDuo(`<div class="logo big">${moving ? "📦" : "🔗"}</div>
    <h2>Le code</h2>
    <div class="duo-code">${c.slice(0, 3)} ${c.slice(3)}</div>
    <p class="muted">${moving
      ? "Sur l'ancien téléphone : <b>Poêle Maison → Réglages → Déménager sur un autre téléphone</b>, puis tapez ce code."
      : "Sur l'autre téléphone, ouvrez <b>Mon Poêle</b> et tapez ce code."}</p>
    <p class="muted small">Les deux téléphones sur le même Wi-Fi. Valable 10 minutes.${first.addresses[0] ? `<br>Adresse, si on vous la demande : <b>${esc(first.addresses[0])}</b>` : ""}</p>
    <button class="wide-btn secondary" id="duo-cancel">Fermer</button>`);
  $("#duo-cancel").addEventListener("click", () => {
    closeDuo();
    api("/api/duo/code", { method: "POST", body: { cancel: true } }).catch(() => {});
  });
  duoTimer = setInterval(async () => {
    let now, ses;
    try { now = await api("/api/duo"); ses = await api("/api/session"); } catch { return; }
    if (moving && !ses.needs_setup) return moved();
    if (now.peers > first.peers) { closeDuo(); toast("Téléphone relié ✔"); return loadDuo(); }
    if (!now.code) {
      closeDuo();
      toast("Code expiré ou annulé : affichez-en un nouveau", true);
    }
  }, 2000);
}

/** Ce téléphone vient de tout recevoir : c'est lui qui reste à la maison. */
function moved() {
  openDuo(`<div class="logo big">🏠</div><h2>C'est fait !</h2>
    <p class="muted">Ce téléphone pilote maintenant votre poêle.</p>
    <ol class="steps left"><li>Laissez-le <b>branché</b> et en Wi-Fi, à moins de 10 m du thermomètre, loin de la chaleur du poêle.</li>
      <li>Répondez <b>Autoriser</b> aux deux questions qui suivent (Bluetooth et batterie).</li></ol>
    <button class="wide-btn primary" id="duo-perm">Continuer</button>`);
  $("#duo-perm").addEventListener("click", () => {
    if (window.AndroidApp) {
      if (AndroidApp.requestBluetooth() === "ok" && !AndroidApp.batteryExempt()) AndroidApp.requestBattery();
      else if (!AndroidApp.batteryExempt()) {
        $("#duo-perm").textContent = "🔋 Autoriser à rester actif";
        $("#duo-perm").onclick = () => { AndroidApp.requestBattery(); setTimeout(() => location.reload(), 3000); };
        return;
      }
    }
    location.reload();
  }, { once: true });
}

/** Champ de code commun à la télécommande et au déménagement. */
function codeForm(html, button, send) {
  openDuo(`${html}
    <input id="duo-input" class="duo-input" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="000 000" aria-label="Code à 6 chiffres">
    <button class="wide-btn primary" id="duo-ok">${button}</button>
    <div id="duo-error" class="error"></div>
    <details class="more"><summary>Il ne le trouve pas ?</summary>
      <input id="duo-address" placeholder="Adresse, ex. 192.168.1.20" autocapitalize="off" autocomplete="off" aria-label="Adresse du téléphone"></details>`);
  $("#duo-ok").addEventListener("click", async () => {
    const ok = $("#duo-ok");
    ok.disabled = true;
    ok.textContent = "Recherche du téléphone…";
    $("#duo-error").textContent = "";
    try {
      await send({ code: $("#duo-input").value, address: $("#duo-address").value });
    } catch (err) {
      $("#duo-error").textContent = err.message;
      ok.disabled = false;
      ok.textContent = button;
    }
  });
}

function showLink() {
  codeForm(`<div class="logo big">🔥</div><h2>Mon Poêle</h2>
    <p class="muted">Sur le téléphone de la maison, ouvrez <b>Poêle Maison → Réglages → Relier un téléphone</b>, puis tapez ici le code affiché.</p>`,
  "Relier", async (body) => {
    await api("/api/duo/link", { method: "POST", body });
    closeDuo();
    toast("Relié ✔");
    loadRemote();
  });
}

function showMove() {
  const send = async (body) => {
    const res = await api("/api/duo/move", { method: "POST", body });
    if (res.question) {
      if (await ask("L'autre téléphone a déjà ses réglages", "Les remplacer par ceux de ce téléphone ?", "Oui, remplacer", "Non")) {
        return send({ ...body, replace: true });
      }
      throw new Error("Rien n'a été changé.");
    }
    showStandby();
  };
  codeForm(`<div class="logo big">📦</div><h2>Déménager</h2>
    <p class="muted">Installez <b>Poêle Maison</b> sur l'autre téléphone, touchez <b>« Tout reprendre d'un autre téléphone »</b>, puis tapez ici le code affiché.</p>
    <p class="muted small">Compte, programme et tout ce que l'appli a appris sont copiés, chiffrés.</p>`, "Tout transférer", send);
  $("#duo-box").insertAdjacentHTML("beforeend", '<button class="wide-btn secondary" id="duo-cancel">Annuler</button>');
  $("#duo-cancel").addEventListener("click", closeDuo);
}

function showStandby() {
  openDuo(`<div class="logo big">✅</div><h2>Poêle Maison a déménagé</h2>
    <p class="muted">L'autre téléphone pilote le poêle. Ici, installez l'appli <b>« Mon Poêle »</b> (la télécommande), puis désinstallez celle-ci.</p>
    <button class="wide-btn secondary" id="duo-resume">Piloter avec ce téléphone</button>`);
  $("#duo-resume").addEventListener("click", async () => {
    if (!await ask("Reprendre le poêle ici ?", "Seulement si l'autre téléphone ne sert plus : fermez-y Poêle Maison, sinon les deux donneront des ordres différents.", "Oui, reprendre", "Non")) return;
    await api("/api/duo/resume", { method: "POST", body: {} });
    location.reload();
  });
}

let remoteLoaded = false;
async function loadRemote() {
  await refreshState();
  if (state && !remoteLoaded) {
    try { applySettings(await api("/api/settings")); remoteLoaded = true; render(); loadHistory(); } catch { /* prochain essai */ }
  }
}

async function startRemote() {
  $("#duo-group").classList.remove("hidden");
  $("#tab-eco").textContent = "Infos";
  $("#tab-settings").textContent = "Liaison";
  setInterval(() => { if (duo && !$("#duo").classList.contains("hidden")) return; loadRemote(); loadDuo(); }, 10000);
  setInterval(loadHistory, 5 * 60000);
  await loadDuo();
  if (!duo.linked) return showLink();
  await loadRemote();
  loadDuo();
}

$("#btn-setup-move").addEventListener("click", () => showCode(true));

document.addEventListener("visibilitychange", () => { if (!document.hidden) { refreshState(); updateBatteryHint(); } });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
start().catch((err) => toast(err.message, true));


// ------------------------------------------------------- données pour analyse
function hm(t) {
  const d = new Date(t * 1000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

async function buildReport() {
  const [hist, regs, cfg, journal] = await Promise.all([
    api("/api/history"), api("/api/registers"), api("/api/settings"), api("/api/journal").catch(() => []),
  ]);
  const s = state.stove, a = state.automation, e = state.efficiency || {};
  const eco = { ...(cfg.economy || {}) };
  delete eco.city;                                       // rien de personnel
  const th = { ...(cfg.thermometer || {}) };
  delete th.ble_mac;
  const out = [];
  out.push("=== Mon Poêle : données pour analyse ===");
  out.push(`Date : ${new Date().toLocaleString("fr-FR")}`);
  out.push(`État : ${statusInfo(s, a).text} · pièce ${fmt(s.room_temp)} °C (sonde) · objectif ${fmt(a.goal.temp)} °C`
    + ` · consigne poêle ${fmt(s.target_temp)} °C · puissance ${s.power ? s.power.value : "?"}`);
  const t = a.thermometer || {};
  if (t.used) out.push(`Thermomètre : ${fmt(t.temperature)} °C (${t.source}, il y a ${fmt(t.age_minutes, 0)} min)`);
  else if (t.enabled) out.push(`Thermomètre muet : ${thermoProblem()}`);
  out.push(`Puissance : ${a.power_note || "-"}`);
  if (a.regulation) out.push(`Régulation : ${a.regulation}`);
  if (a.notice) out.push(`Message : ${a.notice}`);
  out.push("", "--- Programme ---");
  const days = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  for (const sl of (cfg.program && cfg.program.slots) || []) {
    out.push(`${sl.enabled ? "" : "(désactivé) "}${(sl.days || []).map((d) => days[d]).join(",")} ${sl.start}-${sl.end} ${sl.temp} °C`);
  }
  out.push(`Programme ${cfg.program && cfg.program.enabled ? "activé" : "désactivé"}`);
  out.push("", "--- Réglages ---", "économies : " + JSON.stringify(eco), "thermomètre : " + JSON.stringify(th));
  const kg = (x) => (x && x.kg != null ? `${x.kg} kg` : "?");
  out.push("", `Granulés : aujourd'hui ${kg(e.today)} · hier ${kg(e.yesterday)} · 7 jours ${kg(e.week)}`
    + ` · dehors ${e.outdoor ? fmt(e.outdoor.temp) : "?"} °C`);
  if (e.flue) out.push("fumées : " + JSON.stringify(e.flue));
  out.push("", "--- Ce que l'appli a appris ---", JSON.stringify(e.learned || {}));
  if (a.combustion) out.push("combustion : " + JSON.stringify(a.combustion));
  if (a.precision) out.push("précision : " + JSON.stringify(a.precision));
  out.push("", "--- Journal des actions ---");
  let day = "";
  for (const j of journal.slice(-60)) {
    const d = new Date(j.t * 1000).toLocaleDateString("fr-FR");
    if (d !== day) { day = d; out.push(`[${d}]`); }
    out.push(`${hm(j.t)} ${j.text}`);
  }
  out.push("", "--- 24 h (toutes les 5 min) : heure sonde thermo objectif puissance fumées dehors marche ---");
  const since = Date.now() / 1000 - 24 * 3600;
  let lastT = 0;
  for (const h of hist.filter((x) => x.t >= since)) {
    if (h.t - lastT < 290) continue;                      // un point toutes les 5 min suffit
    lastT = h.t;
    const v = (x) => (x == null ? "-" : Math.round(x * 10) / 10);
    out.push([hm(h.t), v(h.room), v(h.ext), v(h.goal), h.power ?? "-", v(h.flue), v(h.out), h.on ? 1 : 0].join(" "));
  }
  out.push("", "--- Registres du poêle ---");
  for (const r of regs) out.push(`${r.key} = ${r.label ?? r.value ?? ""}${r.min != null && /_set$/.test(r.key) ? ` (${r.min}..${r.max})` : ""}`);
  return out.join("\n");
}

$("#btn-export").addEventListener("click", async () => {
  try {
    const text = await buildReport();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement("textarea");
      t.value = text; document.body.appendChild(t); t.select();
      document.execCommand("copy"); t.remove();
    }
    toast("Données copiées : collez-les dans la conversation avec Claude");
  } catch (err) {
    toast("Copie impossible : " + err.message, true);
  }
});

// ------------------------------------------------- confirmation (fenêtre de l'appli)
/** Fenêtre de confirmation de l'appli (celle du navigateur ne s'affiche pas toujours dans l'appli Android). */
function ask(title, text, yes = "Oui", no = "Non", danger = true) {
  return new Promise((resolve) => {
    const box = $("#ask");
    $("#ask-title").textContent = title;
    $("#ask-text").textContent = text || "";
    const ok = $("#ask-yes"), ko = $("#ask-no");
    ok.textContent = yes;
    ko.textContent = no;
    ok.className = "wide-btn " + (danger ? "danger" : "primary");
    const done = (v) => {
      box.classList.add("hidden");
      document.body.classList.remove("sheet-open");
      ok.onclick = ko.onclick = box.onclick = null;
      resolve(v);
    };
    ok.onclick = () => done(true);
    ko.onclick = () => done(false);
    box.onclick = (e) => { if (e.target === box) done(false); };
    box.classList.remove("hidden");
    document.body.classList.add("sheet-open");
    ko.focus();
  });
}
