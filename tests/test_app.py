import copy
import asyncio
import base64
import datetime as dt
import json
import struct
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from poele import registers as R
from poele.agua import AguaAuthError, AguaCloud
from poele.automation import Automation, desired, next_change, slot_active
from poele.demo import REGISTERS, DemoStove
from poele.main import Config, create_app
from poele.stove import StoveService, WriteLimitError
from poele.store import Store
from poele.thermometer import Thermometer, parse_bthome, parse_env_service, parse_govee


# ------------------------------------------------------------- registres
def test_decode_encode():
    reg = REGISTERS["temp_air_get"]
    assert R.decode(reg, 43) == 21.5
    assert R.decode(reg, 0x8000) is None
    assert R.encode(reg, 21.5) == 43
    assert R.step(reg) == 0.5
    status = REGISTERS["status_get"]
    assert R.describe(status, 4, "FRE") == "Allumé"
    assert R.describe(status, 4, "XXX") == "On"
    assert R.is_eeprom(REGISTERS["temp_air_set"])
    assert not R.is_eeprom(REGISTERS["status_managed_get"])


# --------------------------------------------------------------- planning
MONDAY = dt.datetime(2026, 12, 14)
PROGRAM = {
    "slots": [
        {"enabled": True, "days": [0], "start": "06:30", "end": "08:30", "temp": 20},
        {"enabled": True, "days": [0], "start": "22:00", "end": "02:00", "temp": 19},
    ],
    "outside": {"mode": "off", "temp": 17},
}


def test_slots():
    assert slot_active(PROGRAM["slots"][0], MONDAY.replace(hour=7))
    assert not slot_active(PROGRAM["slots"][0], MONDAY.replace(hour=8, minute=30))
    # créneau qui passe minuit : actif mardi 1 h car commencé lundi
    assert slot_active(PROGRAM["slots"][1], MONDAY.replace(hour=1) + dt.timedelta(days=1))
    assert not slot_active(PROGRAM["slots"][1], MONDAY.replace(hour=1))
    assert desired(PROGRAM, MONDAY.replace(hour=7)) ["temp"] == 20
    assert desired(PROGRAM, MONDAY.replace(hour=12))["on"] is False
    reduced = {**PROGRAM, "outside": {"mode": "temp", "temp": 16}}
    assert desired(reduced, MONDAY.replace(hour=12)) == {"on": True, "temp": 16, "slot": None}
    at, nxt = next_change(PROGRAM, MONDAY.replace(hour=7))
    assert at == MONDAY.replace(hour=8, minute=30) and nxt["on"] is False


# ------------------------------------------------------------ thermomètre
def test_ble_parsers():
    # BTHome v2 : batterie 97 %, température 21,45 °C, humidité 48,30 %
    data = bytes([0x40, 0x01, 97, 0x02]) + struct.pack("<h", 2145) + bytes([0x03]) + struct.pack("<H", 4830)
    assert parse_bthome(data) == {"battery": 97, "temperature": 21.45, "humidity": 48.3}
    # Shelly BLU H&T Display : 0x45 (0,1 °C), lumière 0x1E et 0x64 avant la température
    shelly = bytes([0x44, 0x00, 0x12, 0x01, 100, 0x1E, 0, 0x2E, 48, 0x64, 3, 0x45]) + struct.pack("<h", 215)
    assert parse_bthome(shelly) == {"battery": 100, "humidity": 48, "temperature": 21.5}
    # pvvx
    pvvx = bytes(6) + struct.pack("<hHHBBB", 1987, 5012, 2950, 80, 1, 0)
    assert parse_env_service(pvvx) == {"temperature": 19.87, "humidity": 50.12, "battery": 80}
    # ATC1441
    atc = bytes(6) + struct.pack(">hBBHB", 215, 45, 90, 3000, 1)
    assert parse_env_service(atc) == {"temperature": 21.5, "humidity": 45, "battery": 90}
    # Govee : 21,5 °C / 45,6 %
    raw = 215 * 1000 + 456
    assert parse_govee(bytes([0]) + raw.to_bytes(3, "big") + bytes([88, 0])) == {
        "temperature": 21.5, "humidity": 45.6, "battery": 88}


# ------------------------------------------------------------ automatisme
@pytest.fixture
def service(tmp_path):
    store = Store(str(tmp_path))
    stove = StoveService(DemoStove(), store, eeprom_daily_limit=50)
    thermometer = Thermometer()
    auto = Automation(stove, thermometer, store)
    return stove, thermometer, auto, store


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


@pytest.mark.parametrize("auto_power, expected", [(False, 22), (True, 24)])
def test_offset_regulation(service, auto_power, expected):
    stove, thermometer, auto, store = service

    async def scenario():
        await stove.refresh()  # sonde poêle 17,5 °C
        settings = store.settings()
        settings["thermometer"].update(enabled=True, mode="offset")
        settings["economy"]["auto_power"] = auto_power
        auto.update_settings(settings)
        thermometer.update(16.0)
        await auto.user_set_target(20)
        await stove.refresh()
        return stove.target_temp()

    # objectif 20 °C, la sonde du poêle lit 1,5 °C de plus que la pièce -> 21,5 arrondi à 22
    # (et 3 °C de réserve quand c'est l'appli qui dose la puissance)
    assert run(scenario()) == expected


def _thermo_on(auto, store, **extra):
    settings = store.settings()
    settings["thermometer"].update(enabled=True, mode="offset", **extra)
    auto.update_settings(settings)


def test_offset_ignores_probe_noise(service):
    """La sonde du poêle fait ±3 °C à chaque cycle : la consigne ne doit pas la suivre."""
    stove, thermometer, auto, store = service
    sent = []

    async def scenario():
        await stove.refresh()
        _thermo_on(auto, store)
        stove.values.update(status_get=4)
        eff, now = auto.efficiency, time.time()
        for i in range(60):
            eff.learn_probe(now - (60 - i) * 60, "heating", 20 + (3 if i % 2 else -1), 19.0)   # écart moyen 2 °C
        thermometer.update(19.0)
        original = stove.set_target

        async def spy(value):
            sent.append(value)
            await original(value)
        stove.set_target = spy
        await auto._apply_setpoint(20, 19.0, "offset", True)
        for probe in (18.0, 24.0, 18.0, 24.0):
            stove.values["temp_air_get"] = probe
            await auto._apply_setpoint(20, 19.0, "offset", False)

    run(scenario())
    assert sent == [25]                                  # 20 + 2 d'écart moyen + 3 de réserve


def test_silent_thermometer_restores_exact_setpoint(service):
    """Mode thermostat : la consigne du poêle est montée exprès ; sans nouvelles, elle doit redescendre."""
    stove, thermometer, auto, store = service

    async def scenario():
        await stove.refresh()
        settings = store.settings()
        settings["thermometer"].update(enabled=True, mode="onoff")
        auto.update_settings(settings)
        thermometer.update(19.0)
        await auto._apply_setpoint(20, 19.0, "onoff", True)
        high = stove.target_temp()
        await auto._apply_setpoint(20, None, "onoff", False)
        return high, stove.target_temp()

    assert run(scenario()) == (22, 20)


def test_settings_change_keeps_manual_off(service):
    """Éteint à la main : changer la ville ne doit pas rallumer le poêle ; changer le programme, si."""
    stove, thermometer, auto, store = service

    async def scenario():
        await stove.refresh()
        settings = store.settings()
        settings["program"] = {"enabled": True, "outside": {"mode": "off", "temp": 17}, "slots": [
            {"id": "a", "enabled": True, "days": list(range(7)), "start": "00:00", "end": "00:00", "temp": 20},
            {"id": "b", "enabled": True, "days": [0], "start": "03:00", "end": "03:10", "temp": 25}]}
        auto.update_settings(settings)
        await auto.user_power(False)
        settings = store.settings()
        settings["economy"]["city"] = "Lyon"
        auto.update_settings(settings)
        kept = auto.goal()["on"]
        settings = store.settings()
        settings["program"]["slots"][0]["temp"] = 21
        auto.update_settings(settings)
        return kept, auto.goal()["on"]

    assert run(scenario()) == (False, True)


def test_hold_power_anticipates_weather(service):
    _, _, auto, _ = service
    eff, now = auto.efficiency, time.time()
    eff.learn.update(loss_k=0.1, loss_n=5, gain={"1": {"g": 1.0, "n": 5}, "5": {"g": 4.0, "n": 5}})
    eff.outdoor = {"temp": 5.0, "t": now, "hourly": [[now, 5.0], [now + 3600, 5.0]]}
    steady = eff.hold_level(20, now)
    eff.outdoor["hourly"] = [[now, 5.0], [now + 3600, -5.0]]   # il va geler dans une heure
    assert eff.hold_level(20, now) > steady


# ------------------------------------------------------------ thermomètre Shelly (Internet)
def _shelly_body(temp=20.5, updated="2026-01-10 10:00:00", online=True, rssi=-60):
    return {"isok": True, "data": {"devices_status": {
        "XB1": {"temperature:0": {"id": 0, "tC": temp}, "humidity:0": {"id": 0, "rh": 48.0},
                "devicepower:0": {"id": 0, "battery": {"percent": 95, "V": None}}, "_updated": updated,
                "reporter": {"id": "1", "rssi": rssi}, "_dev_info": {"id": "XB1", "gen": "GBLE", "code": "SBHT-103C", "online": online}},
        "prise": {"switch:0": {"temperature": {"tC": 47.4}}, "_dev_info": {"id": "prise", "gen": "G3", "online": True}}}}}


def test_shelly_parse_and_freshness():
    from poele.shelly import measured_at, normalize_server, parse_sensors, parse_updated

    sensors = parse_sensors(_shelly_body())
    assert [(s["id"], s["temperature"], s["humidity"], s["battery"]) for s in sensors] == [("XB1", 20.5, 48.0, 95.0)]
    at = parse_updated("2026-01-10 10:00:00")
    assert at == 1768039200
    first = sensors[0]
    assert measured_at(first, None, at + 30) == at                       # datée : on prend sa date
    assert measured_at(first, first["mark"], at + 7200) is None          # inchangée : pas une nouvelle mesure
    again = parse_sensors(_shelly_body(rssi=-61))[0]
    assert measured_at(again, first["mark"], at + 7200) == at + 7200     # la passerelle a de nouveau entendu le capteur
    undated = parse_sensors(_shelly_body(updated=None))[0]
    assert measured_at(undated, None, at) is None                        # rien ne prouve qu'elle est récente
    assert normalize_server("https://Shelly-12-eu.shelly.cloud/") == "shelly-12-eu.shelly.cloud"
    for bad in ("", "exemple.com", "https://shelly.cloud.exemple.com", "http://a@b.com/x.shelly.cloud"):
        with pytest.raises(ValueError):
            normalize_server(bad)


def test_shelly_cloud(tmp_path):
    from poele.shelly import ShellyCloud, ShellyError

    seen, reply = [], {"code": 200, "body": _shelly_body(updated=time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()))}

    def handler(request):
        seen.append((str(request.url), request.content.decode()))
        return httpx.Response(reply["code"], json=reply["body"])

    store, thermometer = Store(str(tmp_path)), Thermometer()
    shelly = ShellyCloud(store, thermometer, lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    sensors = run(shelly.connect("shelly-12-eu.shelly.cloud", "CLE-SECRETE"))
    assert len(sensors) == 1 and shelly.conf["device"] == "XB1"          # un seul thermomètre : choisi d'office
    assert seen[0] == ("https://shelly-12-eu.shelly.cloud/device/all_status", "auth_key=CLE-SECRETE")
    assert thermometer.source == "shelly" and thermometer.fresh_temperature(30) == 20.5
    assert "CLE-SECRETE" not in json.dumps(shelly.state())               # la clé ne ressort jamais
    reply["code"] = 401
    run(shelly.poll())
    assert "Clé Shelly refusée" in shelly.error and "CLE" not in shelly.error
    with pytest.raises(ShellyError):
        run(shelly.connect("shelly-12-eu.shelly.cloud", "fausse"))
    assert shelly.conf["key"] == "CLE-SECRETE"                           # une mauvaise clé n'écrase pas la bonne


def test_encrypted_sensor_is_explained():
    from poele.thermometer import UUID_BTHOME, describe_advertisement

    assert describe_advertisement({UUID_BTHOME: bytes([0x41, 1, 2, 3, 4])}, {}) == {"temperature": None, "encrypted": True}
    button = bytes([0x44, 0x00, 1, 0x01, 100, 0x3A, 1])                   # appui sur le bouton : pas de température
    assert describe_advertisement({UUID_BTHOME: button}, {}) == {"temperature": None, "encrypted": False}
    assert describe_advertisement({}, {}) is None


def test_thermostat_onoff(service):
    stove, thermometer, auto, store = service

    async def scenario():
        await stove.refresh()
        settings = store.settings()
        settings["thermometer"].update(enabled=True, mode="onoff", min_on_minutes=0, min_off_minutes=0)
        auto.update_settings(settings)
        thermometer.update(18.0)
        await auto.user_power(True)          # chauffage demandé, pièce froide
        await stove.refresh()                # relecture -> l'automatisme allume
        on_when_cold = stove.backend.status
        thermometer.update(21.0)
        auto.manual_target = 20
        await stove.refresh()
        stove._on_since = time.time() - 3600
        await stove.refresh()                # 21 >= 20 + 0,5 -> extinction
        return on_when_cold, stove.backend.status

    started, after = run(scenario())
    assert started == 1     # allumage
    assert after == 6       # extinction


def test_program_turns_off_and_on(service):
    stove, thermometer, auto, store = service

    async def scenario():
        await stove.refresh()
        settings = store.settings()
        now = dt.datetime.now()
        settings["program"] = {"enabled": True, "outside": {"mode": "off", "temp": 17}, "slots": [
            {"id": "x", "enabled": True, "days": list(range(7)), "start": "00:00", "end": "00:00", "temp": 23}]}
        auto.update_settings(settings)
        await auto.tick()
        return stove.backend.status, stove.target_temp(), now

    status, target, _ = run(scenario())
    assert status == 1 and target == 23


def test_eeprom_limit(tmp_path):
    stove = StoveService(DemoStove(), Store(str(tmp_path)), eeprom_daily_limit=2)

    async def scenario():
        await stove.refresh()
        await stove.set_target(19)
        await stove.set_target(20)
        await stove.set_target(21)

    with pytest.raises(WriteLimitError):
        run(scenario())


# --------------------------------------------------------- cloud simulé
def _jwt(exp):
    body = base64.urlsafe_b64encode(json.dumps({"exp": exp}).encode()).decode().rstrip("=")
    return f"x.{body}.y"


class FakeCloud:
    def __init__(self):
        self.calls = []
        self.written = None

    def __call__(self, request: httpx.Request):
        path = request.url.path
        self.calls.append(path)
        assert request.headers["customer_code"] == "746318"
        body = json.loads(request.content or b"{}") if request.method == "POST" else {}
        if path == "/appSignup":
            return httpx.Response(201, json={})
        if path == "/userLogin":
            if body.get("password") != "secret":
                return httpx.Response(403, json={"Success": False, "Error": "1104", "Text": "LOGIN_INVALID_PASSWORD"})
            return httpx.Response(200, json={"token": _jwt(time.time() + 3600), "refresh_token": "r"})
        assert request.headers["authorization"].startswith("x.")
        if path == "/deviceList":
            return httpx.Response(200, json={"device": [{
                "id": 1, "id_device": "D1", "id_product": "P1", "product_serial": "0000DEMO0001",
                "name": "Maison", "is_online": True, "name_product": "Free Point"}]})
        if path == "/deviceGetInfo":
            return httpx.Response(200, json={"device_info": [{"id_registers_map": "M1"}]})
        if path == "/deviceGetRegistersMap":
            return httpx.Response(200, json={"device_registers_map": {"registers_map": [
                {"id": "M1", "registers": list(REGISTERS.values())}]}})
        if path == "/deviceGetBufferReading":
            return httpx.Response(200, json={"idRequest": "R1"})
        if path == "/deviceRequestWriting":
            self.written = body
            return httpx.Response(200, json={"idRequest": "W1"})
        if path == "/deviceJobStatus/R1":
            return httpx.Response(200, json={"jobAnswerStatus": "completed", "jobAnswerData": {
                "Items": [33, 1, 32893, 32894, 232, 51], "Values": [4, 43, 21, 3, 85, 0]}})
        if path == "/deviceJobStatus/W1":
            return httpx.Response(200, json={"jobAnswerStatus": "completed", "jobAnswerData": {"Cmd": 1}})
        return httpx.Response(404)


def test_login_error_message(tmp_path):
    cloud = AguaCloud("me@example.com", "faux", "app-id", transport=httpx.MockTransport(FakeCloud()))
    with pytest.raises(AguaAuthError, match="Mot de passe incorrect"):
        asyncio.new_event_loop().run_until_complete(cloud.login())


def test_cloud_protocol(tmp_path, monkeypatch):
    async def no_sleep(_):
        return None
    monkeypatch.setattr("poele.agua.asyncio.sleep", no_sleep)
    fake = FakeCloud()
    cloud = AguaCloud("me@example.com", "secret", "app-id", transport=httpx.MockTransport(fake))
    stove = StoveService(cloud, Store(str(tmp_path)))

    async def scenario():
        await stove.refresh()
        state = stove.state()
        await stove.turn_off()
        return state

    state = run(scenario())
    assert state["device"]["name"] == "Maison"
    assert state["room_temp"] == 21.5
    assert state["status"]["label"] == "Allumé" and state["on"]
    assert fake.written["Items"] == [232] and fake.written["Values"] == [170]
    assert fake.written["Protocol"] == "RWMSmaster"


# ------------------------------------------------------------------- API
def test_api(tmp_path):
    config = Config()
    config.demo, config.data_dir, config.bluetooth, config.app_password = True, str(tmp_path), False, "1234"
    with TestClient(create_app(config)) as client:
        assert client.get("/api/state").status_code == 401
        assert client.post("/api/login", json={"password": "faux"}).status_code == 401
        assert client.post("/api/login", json={"password": "1234"}).status_code == 200
        client.post("/api/refresh")
        assert client.get("/api/state").json()["stove"]["connected"]
        assert client.get("/").status_code == 200
        token = client.get("/api/thermometre").json()["token"]
        anonymous = TestClient(client.app)
        assert anonymous.get("/api/thermometre/push?temp=20&token=bad").status_code == 403
        assert anonymous.get(f"/api/thermometre/push?temp=20.5&hum=40&token={token}").json()["temperature"] == 20.5
        bad = client.put("/api/settings", json={"program": {"slots": [{"start": "25:99", "end": "x", "temp": 20}]}})
        assert bad.status_code == 400
        r = client.post("/api/target", json={"value": 23})
        assert r.status_code == 200 and r.json()["stove"]["target_temp"] == 23
        journal = client.get("/api/journal").json()
        assert journal and "23" in journal[-1]["text"] and journal[-1]["t"] > 0


# -------------------------------------------------------------- économies
from poele.efficiency import Efficiency, efficiency_estimate, kg_per_hour, power_for_gap  # noqa: E402

from poele.store import DEFAULT_SETTINGS  # noqa: E402

ECO = DEFAULT_SETTINGS["economy"]


def test_efficiency_formulas():
    assert [power_for_gap(g, 1, 5) for g in (-1, 0.2, 0.8, 1.5, 2.5, 4)] == [1, 1, 2, 3, 4, 5]
    assert power_for_gap(4, 1, 3) == 3 and power_for_gap(0.5, 1, 3) == 2
    assert kg_per_hour(1, 1, 5, 0.6, 2.0) == 0.6 and kg_per_hour(5, 1, 5, 0.6, 2.0) == 2.0
    assert kg_per_hour(3, 1, 5, 0.6, 2.0) == pytest.approx(1.3) and kg_per_hour(0, 1, 5, 0.6, 2.0) == 0
    # fumées 170 °C, pièce 20 °C, pleine puissance : ≈ 89 % ; plus les fumées sont chaudes, plus on perd
    assert 87 < efficiency_estimate(170, 20, 5, 1, 5) < 91
    assert efficiency_estimate(220, 20, 5, 1, 5) < efficiency_estimate(150, 20, 5, 1, 5)
    assert efficiency_estimate(None, 20, 3, 1, 5) is None


def test_consumption_and_learning(tmp_path):
    eff = Efficiency(Store(str(tmp_path)))
    t = dt.datetime(2026, 12, 14, 6, 0).timestamp()
    room = 17.0
    eff.sample(t, "off", 0, room, 20, 21, ECO, 1, 5)
    for i in range(15):                      # 15 min d'allumage
        t += 60
        eff.sample(t, "starting", 0, room, 40, 21, ECO, 1, 5)
    for i in range(120):                     # 2 h à puissance 3, la pièce gagne 2 °C/h
        t += 60
        room += 2 / 60
        eff.sample(t, "heating", 3, round(room * 2) / 2, 150, 21, ECO, 1, 5)
    day = eff.days["2026-12-14"]
    assert day["ign"] == 1
    # 2 h × 1,3 kg/h + allumage (0,25 h × 0,3 kg/h)
    assert day["kg"] == pytest.approx(2 * 1.3 + 0.25 * 0.3, rel=0.02)
    assert eff.learn["heat_n"] >= 2 and 1.5 < eff.heat_rate() < 2.5
    assert eff.flue["3"]["n"] > 0 and eff.flue["3"]["base"] == 150
    # préchauffage : 3 °C à 2 °C/h ≈ 99 min + allumage
    assert 100 < eff.preheat_minutes(3, False) < 125


def _eco_service(service, slots, now_status=0, room=None):
    stove, thermometer, auto, store = service
    stove.backend.status = now_status
    if room is not None:
        stove.backend.room = room
    settings = store.settings()
    settings["program"] = {"enabled": True, "outside": {"mode": "off", "temp": 17}, "slots": slots}
    auto.update_settings(settings)
    run(stove.refresh())
    return stove, auto


def test_preheat(service):
    slots = [{"id": "m", "enabled": True, "days": list(range(7)), "start": "07:00", "end": "09:00", "temp": 21}]
    stove, auto = _eco_service(service, slots, room=17.5)
    # 3,5 °C à gagner à 2,5 °C/h ≈ 92 min + 15 min d'allumage : on démarre vers 5 h 13
    assert auto.goal(MONDAY.replace(hour=4, minute=30))["on"] is False
    goal = auto.goal(MONDAY.replace(hour=6, minute=0), commit=True)
    assert goal["on"] is True and goal["temp"] == 21 and goal["eco"] == "preheat"
    assert auto.preheat_for == MONDAY.replace(hour=7).timestamp()
    # Le préchauffage reste acquis même si la pièce se réchauffe.
    stove.values["temp_air_get"] = 20.9
    assert auto.goal(MONDAY.replace(hour=6, minute=50))["on"] is True


def test_no_early_stop_and_short_pause(service):
    slots = [
        {"id": "a", "enabled": True, "days": list(range(7)), "start": "18:00", "end": "22:00", "temp": 20},
        {"id": "b", "enabled": True, "days": list(range(7)), "start": "06:00", "end": "08:30", "temp": 20},
        {"id": "c", "enabled": True, "days": list(range(7)), "start": "09:00", "end": "12:00", "temp": 21},
    ]
    stove, auto = _eco_service(service, slots, now_status=4, room=20.5)
    # jamais d'arrêt avant l'heure de fin : la pièce doit être à température jusqu'au bout
    late = auto.goal(MONDAY.replace(hour=21, minute=55), commit=True)
    assert late["on"] is True and late["temp"] == 20
    assert auto.goal(MONDAY.replace(hour=22, minute=1))["on"] is False
    # 8 h 30 → 9 h : 30 min de pause, poêle allumé → on le garde au ralenti
    assert auto.goal(MONDAY.replace(hour=8, minute=20))["on"] is True     # pas d'arrêt anticipé avant une pause
    pause = auto.goal(MONDAY.replace(hour=8, minute=35))
    assert pause["on"] is True and pause["eco"] == "preheat" and pause["temp"] == 21   # créneau suivant plus chaud
    stove.values["temp_air_get"] = 21                                                   # déjà chaud : simple pause
    pause = auto.goal(MONDAY.replace(hour=8, minute=35))
    assert pause["on"] is True and pause["eco"] == "pause" and pause["temp"] == 19


def test_auto_power(service):
    stove, thermometer, auto, store = service
    stove.backend.status, stove.backend.room = 4, 17.5
    run(stove.refresh())
    auto.manual_target = 21
    run(auto.tick())
    assert stove.backend.power == 5                                     # 3,5 °C d'écart
    stove.backend.room = 21
    run(stove.refresh())
    assert stove.backend.power == 5                                     # pas plus d'un changement / 20 min
    auto.last_power_change -= 3600
    auto.efficiency.recent = []                                         # (moyenne 10 min : mesures du test)
    run(stove.refresh())
    hold = auto.efficiency.hold_level(21)
    assert stove.backend.power == max(1, round(hold)) and "Puissance auto" in auto.power_note
    assert stove.backend.power < 5                                      # objectif atteint : on redescend
    # puissance choisie à la main : respectée
    run(auto.user_power_level(4))
    auto.last_power_change -= 3600
    run(stove.refresh())
    assert stove.backend.power == 4


def test_efficiency_api(tmp_path):
    config = Config()
    config.demo, config.data_dir, config.bluetooth = True, str(tmp_path), False
    with TestClient(create_app(config)) as client:
        state = client.post("/api/refresh").json()
        eff = state["efficiency"]
        assert eff["today"]["kg"] == 0 and eff["tips"] and eff["temperatures"]
        r = client.put("/api/settings", json={"economy": {"bag_price": 8, "kg_per_hour_min": 9, "auto_power": False}})
        assert r.status_code == 200
        assert r.json()["economy"]["bag_price"] == 8 and r.json()["economy"]["kg_per_hour_min"] == 3
        assert r.json()["economy"]["auto_power"] is False
        assert client.post("/api/efficiency/cleaned").json()["efficiency"]["cleaned"]


def test_wifi_offline(tmp_path):
    config = Config()
    config.demo, config.data_dir, config.bluetooth = True, str(tmp_path), False
    with TestClient(create_app(config)) as client:
        assert client.post("/api/refresh").json()["stove"]["wifi"]["online"] is True
        stove = client.app.state.stove
        stove.backend.device.online = False                 # le module Wi-Fi décroche
        stove._online_checked = 0
        r = client.post("/api/refresh")
        assert r.status_code == 502 and "déconnecté du Wi-Fi" in r.json()["detail"]
        assert client.get("/api/state").json()["stove"]["wifi"]["online"] is False
        stove.backend.device.online = True                  # reconnecté avec Easy Connect Plus
        assert client.post("/api/wifi/check").json()["stove"]["wifi"]["online"] is True


# ------------------------------------------------- allumage, fin de chauffe
def _state(stove, status, room=None, power=None):
    stove.backend.status = status
    if room is not None:
        stove.backend.room = room
    if power is not None:
        stove.backend.power = power
    run(stove.refresh())


def test_turn_on_waits_for_shutdown(service):
    stove, thermometer, auto, store = service
    _state(stove, 6)                                   # extinction (nettoyage final) en cours
    assert not stove.can_turn_on()
    run(auto.user_power(True))
    assert stove.backend.status == 6 and auto.pending_on and "extinction" in auto.notice
    _state(stove, 0)                                   # le poêle a fini : l'appli l'allume
    assert stove.backend.status == 1 and auto.pending_on is None


def test_alarm_blocks_turn_on(service):
    stove, thermometer, auto, store = service
    _state(stove, 8)
    run(auto.user_power(True))
    assert stove.backend.status == 8 and not auto.pending_on and "alarme" in auto.notice


def test_clean_shutdown_and_ash(service):
    stove, thermometer, auto, store = service
    _state(stove, 4, room=20, power=4)
    run(auto.user_power(False))
    assert stove.backend.status == 4 and stove.backend.power == 1     # fin de chauffe : puissance mini
    assert auto.state()["burnout"]
    auto.burnout["until"] = 0
    run(stove.refresh())
    assert stove.backend.status == 6 and auto.state()["ash"]["cold"] is False
    stove.backend.status, stove.backend.flue = 0, 40
    run(stove.refresh())
    assert auto.state()["ash"]["cold"] is False                     # trop tôt, par prudence
    auto.ash_watch -= 50 * 60
    assert auto.state()["ash"]["cold"] is True
    # « Éteindre tout de suite »
    _state(stove, 4)
    run(auto.user_power(False, now=True))
    assert stove.backend.status == 6


def test_mild_weather_cycle(service):
    stove, thermometer, auto, store = service
    auto.manual_target = 21
    _state(stove, 4, room=22.5)                        # puissance réelle 1 (mini) et déjà 1,5 °C de trop
    assert stove.power_level() == 1 and auto.mild_since
    auto.mild_since -= 3600
    stove._on_since = time.time() - 3 * 3600
    run(stove.refresh())
    assert auto.burnout and auto.mild_pause == 21     # arrêt propre lancé
    auto.burnout["until"] = 0
    run(stove.refresh())
    assert stove.backend.status == 6
    stove.backend.status, stove.backend.room = 0, 20.4
    run(stove.refresh())
    stove._off_since = time.time() - 3600
    run(stove.refresh())
    assert stove.backend.status == 1 and auto.mild_pause is None   # relancé quand la pièce refroidit


def test_dosage_registers(service):
    stove, thermometer, auto, store = service
    run(stove.refresh())
    assert stove.dosage_registers() == []              # la plupart des poêles ne l'exposent pas
    stove.device.registers = dict(stove.device.registers)
    stove.device.registers["ricetta_pellet_set"] = {
        "reg_key": "ricetta_pellet_set", "reg_type": "SET", "reg_name_app": "Ricetta pellet", "offset": 32900,
        "mask": 255, "formula": "#", "formula_inverse": "#", "set_min": 0, "set_max": 6}
    assert stove.dosage_registers()[0]["max"] == 6


def test_power_alarm_dosage_api(tmp_path):
    config = Config()
    config.demo, config.data_dir, config.bluetooth = True, str(tmp_path), False
    with TestClient(create_app(config)) as client:
        state = client.post("/api/refresh").json()
        assert state["stove"]["dosage"] == [] and state["automation"]["notice"] is None
        assert client.post("/api/dosage", json={"key": "x", "value": 1}).status_code == 400
        r = client.post("/api/alarm/reset")
        assert r.status_code == 400 and "Aucune alarme" in r.json()["detail"]
        r = client.put("/api/settings", json={"economy": {"burnout_minutes": 500, "clean_shutdown": False,
                                                          "mild_overshoot": 0}})
        eco = r.json()["economy"]
        assert eco["burnout_minutes"] == 45 and eco["clean_shutdown"] is False and eco["mild_overshoot"] == 0.3
        stove = client.app.state.stove
        stove.backend.status = 4
        client.post("/api/refresh")
        client.post("/api/power", json={"on": False, "now": True})
        assert stove.backend.status == 6


# ------------------------------------------------- modèle thermique appris
def test_thermal_model(tmp_path):
    eff = Efficiency(Store(str(tmp_path)))
    t = dt.datetime(2026, 12, 14, 6, 0).timestamp()
    eff.sample(t, "off", 0, 18.0, 20, 21, ECO, 1, 5)
    g0 = eff.gains()
    assert g0[1] < g0[3] < g0[5]                           # avant apprentissage : d'après les granulés
    # 3 h stables à puissance 2 : la pièce monte de 0,5 °C/h, pertes par défaut 1 °C/h → gain ≈ 1,5 °C/h
    room = 18.0
    for _ in range(180):
        t += 60
        room += 0.5 / 60
        eff.sample(t, "heating", 2, room, 120, 22, ECO, 1, 5)
    g = eff.gains()
    assert eff.learn["gain"]["2"]["n"] >= 2 and abs(g[2] - 1.5) < 0.15
    assert g[1] < g[2] <= g[3] <= g[5]
    # maintenir 21 °C (pertes 1 °C/h) : la plus petite puissance qui couvre 1 °C/h
    p, need = eff.power_needed(21, 21)
    assert need == 1.0 and g[p] >= 1.0 and (p == 1 or g[p - 1] < 1.0)
    assert eff.power_needed(21, 17)[0] == 5               # gros écart : pleine puissance
    assert eff.eta_minutes(21, 20, 2) == pytest.approx(60 / 0.5, rel=0.1)
    # météo prévue : plus froid dehors → préchauffage plus long
    eff.learn.update(loss_k=0.08, loss_n=3)
    now = int(time.time())
    eff.outdoor = {"temp": 5.0, "t": now, "hourly": [[int(now), 5.0], [int(now) + 3600, 10.0], [int(now) + 7200, -5.0]]}
    assert eff.outdoor_at(now + 1800) == pytest.approx(7.5)
    assert eff.preheat_minutes(3, False, room=17, at=now + 7200) > eff.preheat_minutes(3, False, room=17, at=now + 3600)
    report = eff.report(ECO, {"room": 20, "target": 21, "pmin": 1, "pmax": 5, "level": 2, "phase": "heating"})
    assert report["learned"]["model"]["hold"]["power"] >= 1 and report["learned"]["model"]["forecast"]


def test_outdoor_forecast_parsing(tmp_path):
    eff = Efficiency(Store(str(tmp_path)))

    class Resp:
        def __init__(self, data):
            self.data = data

        def raise_for_status(self):
            pass

        def json(self):
            return self.data

    class Client:
        async def get(self, url, params=None):
            if "geocoding" in url:
                return Resp({"results": [{"name": "Lyon", "latitude": 45.7, "longitude": 4.8}]})
            assert params["timeformat"] == "unixtime" and params["hourly"] == "temperature_2m"
            return Resp({"current": {"temperature_2m": 3.5},
                         "hourly": {"time": [1000, 4600, 8200], "temperature_2m": [3.0, None, 1.0]}})

    run(eff.update_outdoor(Client(), "Lyon"))
    assert eff.outdoor["temp"] == 3.5 and eff.outdoor["hourly"] == [[1000, 3.0], [8200, 1.0]]


# ------------------------------------------------- alarmes à distance
def test_remote_alarm_reset_and_relight(service):
    stove, thermometer, auto, store = service
    _state(stove, 8)
    info = stove.alarm_info()
    assert info["kind"] == "ignition" and info["resettable"] and info["method"] == "register"
    assert auto.alarms_state()["log"][0]["title"] == "Allumage raté" and auto.alarm_episode == 1
    run(auto.user_reset_alarm(relight=True))
    assert stove.backend.status == 0 and auto.pending_on
    run(stove.refresh())                                   # plus d'alarme : l'appli rallume
    assert stove.backend.status == 1 and auto.pending_on is None
    # 2e alarme, 2e réarmement, puis refus : il faut aller voir sur place
    _state(stove, 8)
    run(auto.user_reset_alarm())
    _state(stove, 8)
    assert auto.alarm_episode == 3 and auto.alarms_state()["resets_left"] == 0
    with pytest.raises(ValueError, match="sur place"):
        run(auto.user_reset_alarm())
    assert stove.backend.status == 8


def test_safety_alarm_not_reset_remotely(service):
    stove, thermometer, auto, store = service
    stove.backend.alarm = 2
    _state(stove, 8)
    info = stove.alarm_info()
    assert info["kind"] == "overheat" and info["safety"] and not info["resettable"]
    with pytest.raises(ValueError, match="sécurité"):
        run(auto.user_reset_alarm(relight=True))
    assert stove.backend.status == 8


def test_alarm_kinds():
    from poele.stove import alarm_kind
    cases = {"a01 no ignition": "ignition", "fumes probe failure": "device", "black out": "power",
             "pressure switch": "draught", "fumes overtemperature": "overheat", "pellet finished": "flame",
             "door open": "door", "e??": "other"}
    for text, kind in cases.items():
        assert alarm_kind(text)[0] == kind


def test_live_polling(service):
    stove, thermometer, auto, store = service
    run(stove.refresh())
    stove.updated_at = time.time() - 40
    stove._wake.clear()
    stove.mark_live()
    assert stove._wake.is_set() and stove.live_until > time.time()


# ------------------------------------------------- ordres vérifiés, préchauffage qui se corrige
def test_write_retries(service, monkeypatch):
    from poele import stove as stove_module
    stove, thermometer, auto, store = service
    monkeypatch.setattr(stove_module, "WRITE_RETRY_DELAY", 0)
    run(stove.refresh())
    stove.backend.fail_writes = 2                         # deux échecs réseau, le 3e essai passe
    run(stove.set_target(19))
    assert stove.backend.target == 19
    stove.backend.fail_writes = 3
    with pytest.raises(Exception, match="3 essais"):
        run(stove.set_target(20))


def test_lost_ignition_command_is_resent(service):
    stove, thermometer, auto, store = service
    run(stove.refresh())
    stove.backend.ignore_writes = 1                       # l'ordre se perd en route
    run(auto.user_power(True))
    assert stove.backend.status == 0
    auto.ignition_check -= 300
    run(stove.refresh())
    assert stove.backend.status == 1 and auto.ign_attempts == 2


def test_failed_ignition_not_retried(service):
    stove, thermometer, auto, store = service
    run(stove.refresh())
    run(auto.user_power(True))
    _state(stove, 2)                                      # le poêle a commencé son allumage…
    _state(stove, 0)                                      # …puis s'est arrêté : le feu n'a pas pris
    auto.ignition_check -= 300
    run(stove.refresh())
    assert stove.backend.status == 0 and "feu n'a pas pris" in auto.notice   # pas de 2e essai sur un brasier chargé


def test_lost_off_command_is_resent(service):
    stove, thermometer, auto, store = service
    _state(stove, 4)
    stove.backend.ignore_writes = 1
    run(auto.user_power(False, now=True))
    assert stove.backend.status == 4
    auto.off_check["t"] -= 300
    run(stove.refresh())
    assert stove.backend.status == 6 and auto.off_check["n"] == 2
    run(stove.refresh())
    assert auto.state()["ash"]["cleaning"] is True
    stove.backend.status = 0
    run(stove.refresh())
    assert auto.state()["ash"]["final"] is True           # nettoyage final vu, poêle arrêté


def test_air_boost_during_burnout(service):
    stove, thermometer, auto, store = service
    run(stove.refresh())
    stove.device.registers = dict(stove.device.registers)
    stove.device.registers["aria_combustione_set"] = {
        "reg_key": "aria_combustione_set", "reg_type": "SET", "reg_name_app": "Correction air", "offset": 32950,
        "mask": 255, "formula": "#", "formula_inverse": "#", "set_min": 0, "set_max": 5}
    stove.backend.extra[32950] = 2
    _state(stove, 4, room=20, power=3)
    assert [r["key"] for r in stove.air_registers()] == ["aria_combustione_set"] and stove.dosage_registers() == []
    run(auto.user_power(False))
    assert stove.backend.extra[32950] == 3 and auto.air_restore == {"aria_combustione_set": 2}
    auto.burnout["until"] = 0
    run(stove.refresh())
    assert stove.backend.status == 6
    run(stove.refresh())
    assert stove.backend.extra[32950] == 2 and auto.air_restore is None


def test_preheat_corrects_itself(tmp_path):
    eff = Efficiency(Store(str(tmp_path)))
    base = eff.preheat_minutes(3, True)
    assert "plus tôt" in eff.record_preheat(20, 19, None, 3)          # arrivé trop froid
    assert eff.preheat_minutes(3, True) > base * 1.2
    f = eff.learn["preheat_factor"]
    assert "en avance" in eff.record_preheat(20, 20.1, 45, 3)        # arrivé très en avance
    assert eff.learn["preheat_factor"] < f
    assert "à l'heure" in eff.record_preheat(20, 20, 10, 3)


def test_city_variants():
    from poele.efficiency import _city_variants
    assert _city_variants("Saint-Jean-d'Angély") == ["Saint-Jean-d'Angély", "Saint Jean d Angély", "Saint"]
    assert _city_variants("Lyon") == ["Lyon"]


def test_preheat_plan(service):
    stove, thermometer, auto, store = service
    settings = store.settings()
    now = dt.datetime.now()
    start = (now + dt.timedelta(hours=2)).strftime("%H:%M")
    end = (now + dt.timedelta(hours=3)).strftime("%H:%M")
    if start > end:
        pytest.skip("créneau à cheval sur minuit")
    settings["program"] = {"enabled": True, "slots": [{"id": "a", "enabled": True, "days": list(range(7)),
                                                       "start": start, "end": end, "temp": 20}],
                           "outside": {"mode": "off", "temp": 17}}
    auto.update_settings(settings)
    run(stove.refresh())
    plan = auto.preheat_plan()
    assert plan.startswith("Allumage prévu vers") and f"à {start}" in plan


# ------------------------------------------------------------------ combustion
def _combustion_regs(stove, pellet=True):
    run(stove.refresh())
    stove.device.registers = dict(stove.device.registers)
    stove.device.registers["aria_combustione_set"] = {
        "reg_key": "aria_combustione_set", "reg_type": "SET", "reg_name_app": "Correction air", "offset": 32950,
        "mask": 255, "formula": "#", "formula_inverse": "#", "set_min": 0, "set_max": 5}
    stove.backend.extra[32950] = 2
    if pellet:
        stove.device.registers["ricetta_pellet_set"] = {
            "reg_key": "ricetta_pellet_set", "reg_type": "SET", "reg_name_app": "Recette pellet", "offset": 32900,
            "mask": 255, "formula": "#", "formula_inverse": "#", "set_min": 1, "set_max": 6}
        stove.backend.extra[32900] = 3


def test_purge_after_hours_at_min_power(service):
    stove, thermometer, auto, store = service
    _combustion_regs(stove, pellet=False)
    auto.manual_target = 21
    _state(stove, 4, room=21.2, power=1)
    comb = auto.combustion
    assert stove.power_level() == 1 and stove.backend.target == 21
    # à puissance mini depuis 30 min : un cran d'air en plus
    comb.pending_ctx = ("low", time.time() - 3600)
    run(stove.refresh())
    assert comb.context == "low" and stove.backend.extra[32950] == 3
    # 3 h à puissance mini : décrassage (puissance 4, consigne montée pour qu'il ne module pas, air +2)
    comb.low_time = 3 * 3600 + 60
    run(stove.refresh())
    assert comb.purge and stove.backend.power == 4 and stove.backend.target >= 23
    assert stove.backend.extra[32950] == 4 and "Décrassage" in auto.power_note
    run(stove.refresh())
    assert stove.power_level() == 4 and comb.state()["purge"]["running"] and comb.purge
    # fin : consigne et puissance économiques reviennent, air à +1 (toujours au minimum)
    comb.purge["until"] = 0
    auto.efficiency.recent = []                                    # (moyenne 10 min : mesures du test)
    run(stove.refresh())
    run(stove.refresh())
    assert comb.purge is None and comb.last_purge and stove.backend.target == 21
    assert stove.backend.power == max(1, round(auto.efficiency.hold_level(21))) and stove.backend.extra[32950] == 3
    # au plus deux décrassages automatiques par jour
    comb.day["purges"] = 2
    comb.low_time = 10 * 3600
    run(stove.refresh())
    assert comb.purge is None


def test_purge_now_and_feedback_api(tmp_path):
    config = Config()
    config.demo, config.data_dir, config.bluetooth = True, str(tmp_path), False
    with TestClient(create_app(config)) as client:
        client.post("/api/refresh")
        r = client.post("/api/purge")
        assert r.status_code == 400 and "chauffe" in r.json()["detail"]   # poêle éteint
        r = client.post("/api/combustion/feedback", json={"kind": "dirty"})
        assert r.status_code == 200 and "montez l'air" in r.json()["message"]   # pas réglable à distance
        assert r.json()["automation"]["combustion"]["feedback"]["kind"] == "dirty"
        assert client.post("/api/combustion/feedback", json={"kind": "???"}).status_code == 400
        assert "garde" in client.post("/api/combustion/feedback", json={"kind": "good"}).json()["message"]


def test_feedback_moves_air_and_pellet(service):
    stove, thermometer, auto, store = service
    _combustion_regs(stove)
    auto.manual_target = 21
    _state(stove, 4, room=18, power=3)                 # chauffe normale (pas au minimum)
    assert stove.backend.extra[32950] == 2 and stove.backend.extra[32900] == 3
    text = auto.combustion.feedback("dirty")
    assert "air 2 → 3" in text and "granulés 3 → 2" in text and "brasier" in text
    run(stove.refresh())
    assert stove.backend.extra[32950] == 3 and stove.backend.extra[32900] == 2
    # réglage changé à la main sur le poêle : il devient la référence
    stove.backend.extra[32950] = 5
    auto.combustion.last_write -= 3600
    run(stove.refresh())
    assert auto.combustion.base["aria_combustione_set"] == 5 and stove.backend.extra[32950] == 5
    text = auto.combustion.feedback("weak")
    assert "granulés 2 → 3" in text and "air 5 → 4" in text


def test_pellet_cut_reverted_after_flame_out(service):
    stove, thermometer, auto, store = service
    _combustion_regs(stove)
    auto.manual_target = 21
    _state(stove, 4, room=21.6, power=1)               # intersaison : trop chaud même au minimum
    auto.combustion.pending_ctx = ("mild", time.time() - 3600)
    run(stove.refresh())
    assert auto.combustion.context == "mild"
    assert stove.backend.extra[32900] == 2 and stove.backend.extra[32950] == 3   # moins de granulés, plus d'air
    stove.backend.alarm = 1                            # A01 : le feu ne prend plus
    _state(stove, 8)
    assert auto.combustion.pellet_lock_until and auto.combustion.state()["pellet_locked"]
    assert auto.combustion._extra("pellet", "mild", time.time()) == 0


# ------------------------------------------------------------ au degré près
def test_plan_power(tmp_path):
    eff = Efficiency(Store(str(tmp_path)))
    eff.limits = (1, 5, 0.6, 2.0)
    assert eff.plan_power(21, 17, heating=False)["power"] == 5          # pièce froide : à fond
    assert eff.plan_power(21, 21, current=1)["power"] == 1              # objectif tenu : au minimum
    plan = eff.plan_power(21, 20.5, current=1)
    assert plan["power"] >= 2 and abs(plan["in1h"] - 21) < 0.4          # remonte sans trop dépasser
    # le poêle redescend seul à l'objectif : la simulation le reproduit
    traj = eff.simulate(20.8, 21, 5, start_gain=eff.gains()[1])
    assert max(traj) < 21.6 and traj[-1] < 21.6


def test_short_bias_and_probe(tmp_path):
    eff = Efficiency(Store(str(tmp_path)))
    eff.limits = (1, 5, 0.6, 2.0)
    t0 = time.time() - 2400
    eff.recent = [(t0 + 60 * i, 20 + 0.05 * i, 1, "heating") for i in range(36)]   # monte de 3 °C/h
    assert eff.short_bias() == 1.0                                         # le modèle sous-estime : corrigé
    eff.heating_since = time.time() - 3600
    for _ in range(40):
        eff.learn_probe(time.time(), "heating", 22.0, 20.0)
    assert eff.probe_bias("heating") == 2.0 and eff.probe_bias("off") is None


def test_estimated_temp_and_precision(service):
    stove, thermometer, auto, store = service
    auto.settings["thermometer"]["enabled"] = True
    auto.efficiency.learn["probe"] = {"heating": {"b": 2.0, "n": 50}}
    _state(stove, 4, room=22)
    assert auto.external_temp() is None and auto.estimated_temp() == 20.0 and auto.control_temp() == 20.0
    now = time.time()
    auto.history = [{"t": now - (40 - i) * 300, "room": 21.4, "ext": None, "goal": 21, "on": True} for i in range(40)]
    p = auto.precision()
    assert p["mae"] == 0.4 and p["within"] == 100 and p["bias"] == 0.4
    assert auto.state()["precision"]["mae"] == 0.4


def test_parameters_inventory(service):
    stove, thermometer, auto, store = service
    _combustion_regs(stove)
    params = {p["key"]: p for p in stove.parameters()}
    assert params["power_set"]["managed"] and params["temp_air_set"]["managed"]
    assert params["aria_combustione_set"]["group"] == "combustion" and params["ricetta_pellet_set"]["managed"]
    assert "temp_air_get" not in params                                   # lecture seule
    off = {p["key"]: p for p in stove.parameters(combustion_auto=False)}
    assert not off["aria_combustione_set"]["managed"] and off["power_set"]["managed"]


def test_slot_end_stops_on_time(service):
    """À l'heure de fin, le poêle s'éteint tout de suite (pas de fin de chauffe avant ni après)."""
    stove, thermometer, auto, store = service
    other_day = (dt.datetime.now().weekday() + 3) % 7
    slots = [{"id": "x", "enabled": True, "days": [other_day], "start": "07:00", "end": "09:00", "temp": 20}]
    _eco_service(service, slots, now_status=4, room=20)
    assert auto.eco["clean_shutdown"] and stove.backend.status == 6 and auto.burnout is None
    # le bouton « Éteindre », lui, garde la fin de chauffe en douceur
    auto.update_settings({**store.settings(), "program": {"enabled": False, "slots": []}})
    _state(stove, 4, room=20)
    run(auto.user_power(False))
    assert auto.burnout and stove.backend.status == 4


def test_no_ignition_just_before_slot_end(service):
    """Pas d'allumage si le créneau finit dans moins de 30 min (l'allumage seul prend 15-20 min)."""
    stove, thermometer, auto, store = service
    now = dt.datetime.now()
    hm = lambda m: (now + dt.timedelta(minutes=m)).strftime("%H:%M")  # noqa: E731
    _eco_service(service, [{"id": "x", "enabled": True, "days": list(range(7)), "start": hm(-60), "end": hm(20), "temp": 20}],
                 now_status=0, room=17)
    assert not stove.is_on() and auto.journal[-1]["text"].startswith("Allumage annulé")
    _eco_service(service, [{"id": "x", "enabled": True, "days": list(range(7)), "start": hm(-60), "end": hm(90), "temp": 21}],
                 now_status=0, room=17)
    assert stove.backend.status != 0


def test_pi_power_is_smooth(tmp_path):
    """Régulation PI : puissance qui compense les pertes, corrigée selon l'écart, sans tout-ou-rien."""
    eff = Efficiency(Store(str(tmp_path)))
    eff.limits = (1, 5, 0.6, 2.0)
    hold = eff.hold_level(21)
    assert 1 <= hold <= 5
    t = time.time()
    near = eff.pi_power(21, 20.5, now=t)
    assert near["power"] <= round(hold + 1.2 * 0.5) and near["power"] < 5      # 0,5 °C d'écart : pas à fond
    assert eff.pi_power(21, 17, now=t + 60)["power"] == 5                     # pièce froide : à fond
    eff.pi_reset()
    # un écart qui dure fait monter la correction (intégrale), bornée
    for k in range(40):
        p = eff.pi_power(21, 20.7, now=t + 600 * k)
    assert eff.pi["i"] > 0.5 and eff.pi["i"] <= 1.5
    # trop chaud : on redescend sous la puissance de maintien
    eff.pi_reset()
    assert eff.pi_power(21, 22.5, now=t)["power"] <= max(1, round(hold))


def test_history_fine_and_obsolete_settings(service):
    """Courbe : 5 min sur 7 jours, 1 min sur les 6 dernières heures ; anciens réglages effacés."""
    stove, thermometer, auto, store = service
    now = int(time.time())
    auto.history = [{"t": now - 3600 * k} for k in range(30, 0, -1)]
    auto.fine = [{"t": now - 60 * k} for k in range(120, 0, -1)]
    view = auto.history_view()
    assert [p["t"] for p in view] == sorted(p["t"] for p in view)
    assert len([p for p in view if p["t"] >= now - 7200]) == 120 and view[0]["t"] == now - 30 * 3600
    raw = store.settings()
    raw["economy"]["early_stop"] = True
    store.save("settings", raw)
    assert "early_stop" not in store.settings()["economy"]


def test_purge_counter_survives_app_restart(service):
    """Le temps passé à puissance mini n'est pas perdu quand l'appli redémarre (sinon pas de décrassage)."""
    from poele.combustion import Combustion
    stove, thermometer, auto, store = service
    auto.combustion.low_time = 7200
    auto.combustion._save()
    assert Combustion(auto).low_time == 7200
    data = store.load("combustion")
    data["low"]["t"] -= 3600                      # appli arrêtée depuis 1 h : le poêle a eu le temps de s'éteindre
    store.save("combustion", data)
    assert Combustion(auto).low_time == 0


def test_purge_every_2h_migration(tmp_path):
    """Ancien réglage 3 h (défaut d'avant) : passé une fois à 2 h ; un choix fait ensuite est respecté."""
    store = Store(str(tmp_path))
    s = copy.deepcopy(DEFAULT_SETTINGS)
    s["economy"]["purge_hours"] = 3
    store.save("settings", s)                       # réglages enregistrés par une ancienne version
    assert store.settings()["economy"]["purge_hours"] == 2
    s["economy"]["purge_hours"] = 3
    store.save_settings(s)
    assert store.settings()["economy"]["purge_hours"] == 3


def test_shelly_api(tmp_path, monkeypatch):
    from poele.shelly import ShellyCloud, parse_sensors

    async def fetch(self, server, key):
        return parse_sensors(_shelly_body(updated=time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime())))
    monkeypatch.setattr(ShellyCloud, "_fetch", fetch)
    config = Config()
    config.demo, config.data_dir, config.bluetooth = True, str(tmp_path), False
    with TestClient(create_app(config)) as client:
        r = client.put("/api/shelly", json={"server": "exemple.com", "key": "CLE-SECRETE"})
        assert r.status_code == 400 and "serveur" in r.json()["detail"]
        r = client.put("/api/shelly", json={"server": "shelly-12-eu.shelly.cloud", "key": "CLE-SECRETE"})
        assert r.json()["device"] == "XB1" and r.json()["settings"]["thermometer"]["enabled"]
        state = client.get("/api/state")
        assert state.json()["shelly"]["configured"]
        assert not any("CLE-SECRETE" in client.get(u).text for u in ("/api/state", "/api/settings", "/api/thermometre"))
        assert not client.put("/api/shelly", json={"forget": True}).json()["configured"]


def _fast(service, monkeypatch):
    stove, thermometer, auto, store = service
    settings = store.settings()
    settings["thermometer"].update(enabled=True, mode="offset")
    settings["economy"].update(fast_heat=True)
    auto.update_settings(settings)
    monkeypatch.setattr(auto, "_heat_ends_soon", lambda: False)
    auto.manual_target = 20
    return stove, thermometer, auto


def test_fast_heat_full_power_then_soft_landing(service, monkeypatch):
    stove, thermometer, auto = _fast(service, monkeypatch)
    thermometer.update(17.0)
    _state(stove, 4, room=19.5, power=1)                 # la sonde du poêle, dans l'air chaud, se croit presque arrivée
    run(auto.tick())
    assert auto.fast and stove.backend.power == 5 and stove.backend.target == 25
    assert auto.state()["fast"] and "Chauffe rapide" in auto.power_note
    used = stove.write_budget()["used"]
    thermometer.update(19.5)
    run(auto.tick())
    assert auto.fast and stove.write_budget()["used"] == used  # rien de plus à écrire en route
    thermometer.update(19.95)
    run(auto.tick())
    assert not auto.fast and stove.backend.power < 5   # l'appli dose de nouveau
    thermometer.update(18.8)                             # petit écart ensuite : pas de nouvel à-coup
    run(auto.tick())
    assert not auto.fast


def test_fast_heat_stops_if_thermometer_is_silent(service, monkeypatch):
    stove, thermometer, auto = _fast(service, monkeypatch)
    thermometer.update(17.0)
    _state(stove, 4, room=19.5, power=1)
    run(auto.tick())
    learned = len(auto.efficiency.offsets)
    run(auto.tick())
    assert auto.fast and len(auto.efficiency.offsets) == learned  # écart faussé à pleine puissance : pas appris
    thermometer.at -= 3 * 3600
    run(auto.tick())
    assert not auto.fast and stove.backend.target == 20   # le poêle reprend sa consigne exacte


def test_fast_heat_is_off_until_asked(service, monkeypatch):
    stove, thermometer, auto = _fast(service, monkeypatch)
    auto.eco["fast_heat"] = False
    thermometer.update(18.5)
    _state(stove, 4, room=19.5, power=1)
    run(auto.tick())
    assert not auto.fast and stove.backend.power < 5


def test_headroom_only_while_thermometer_leads(service, monkeypatch):
    """Réserve sur la consigne tant que l'appli dose au thermomètre ; retirée aussitôt sinon."""
    stove, thermometer, auto = _fast(service, monkeypatch)
    auto.eco["fast_heat"] = False
    thermometer.update(18.0)
    _state(stove, 4, room=20.0, power=2)                 # sonde 2 °C au-dessus de la pièce
    run(auto.tick())
    assert stove.backend.target == 25                    # 20 + 2 d'écart + 3 de réserve
    thermometer.update(21.2)                             # trop chaud : le poêle retrouve son propre garde-fou
    run(auto.tick())
    assert stove.backend.target <= 22 and not auto.headroom
    auto.headroom, auto.last_goal = 0.0, None
    thermometer.update(18.0)
    run(auto.tick())
    assert auto.headroom
    auto.efficiency.learn["probe"] = {"heating": {"b": 2.0, "n": 50}}
    thermometer.at -= 3 * 3600                           # thermomètre muet : plus de réserve
    run(auto.tick())
    assert not auto.headroom and stove.backend.target <= 22


def test_draught_alarm_disables_fast_heat(service, monkeypatch):
    stove, thermometer, auto = _fast(service, monkeypatch)
    monkeypatch.setattr(stove, "alarm_info", lambda: {"title": "Défaut de tirage", "label": "A05", "kind": "draught"})
    auto._track_alarm()
    assert auto.eco["fast_heat"] is False and auto.store.settings()["economy"]["fast_heat"] is False
    now = time.time()                                    # poêle éteint : la précision n'en tient pas compte
    auto.history = [{"t": now - (40 - i) * 300, "room": 12, "ext": None, "goal": 20, "on": False} for i in range(40)]
    assert auto.precision() is None


def test_pause_when_too_warm_with_thermometer(service, monkeypatch):
    """0,5 °C de trop : puissance mini tout de suite ; pendant 30 min : arrêt ; retour à l'objectif : rallumage."""
    stove, thermometer, auto = _fast(service, monkeypatch)
    auto.eco["fast_heat"] = False
    thermometer.update(20.6)
    _state(stove, 4, room=25, power=2)
    run(auto.tick())
    assert stove.backend.power == 1 and auto.mild_since     # un seul cran d'écart suffit
    thermometer.update(20.4)
    run(auto.tick())
    assert auto.mild_since                                 # un dixième de moins ne remet pas à zéro
    thermometer.update(20.6)
    auto.mild_since -= 31 * 60
    stove._on_since = time.time() - 3600
    run(stove.refresh())
    assert stove.backend.status == 6 and auto.mild_pause == 20 and not auto.burnout
    stove.backend.status = 0
    run(stove.refresh())
    stove._off_since = time.time() - 3600
    thermometer.update(20.2)
    run(stove.refresh())
    assert stove.backend.status == 0 and "Pause" in auto.regulation
    thermometer.update(20.0)
    run(stove.refresh())
    assert stove.backend.status == 1 and auto.mild_pause is None


def test_old_pause_defaults_are_migrated(tmp_path):
    store = Store(str(tmp_path))
    store.save("settings", {"economy": {"mild_overshoot": 1, "mild_minutes": 20}})
    assert store.settings()["economy"]["mild_overshoot"] == 0.5 and store.settings()["economy"]["mild_minutes"] == 30
    settings = store.settings()
    settings["economy"].update(mild_overshoot=1, mild_minutes=20)   # choisi ensuite à la main : respecté
    store.save_settings(settings)
    assert store.settings()["economy"]["mild_overshoot"] == 1


def test_absence_button(service, monkeypatch):
    """Absence : 2 °C de moins, sans rallumer ; second appui : consigne d'origine, et rallumage si besoin."""
    stove, thermometer, auto = _fast(service, monkeypatch)
    auto.eco["fast_heat"] = False
    thermometer.update(20.0)
    _state(stove, 4, room=22, power=2)
    auto.user_absence(True)
    assert auto.goal()["temp"] == 18 and auto.manual_target == 20
    assert auto.state()["absence"] == {"on": True, "usual": 20.0}
    assert Automation(stove, thermometer, auto.store).absence        # survit à un redémarrage
    auto.mild_since = time.time() - 31 * 60
    stove._on_since = time.time() - 3600
    run(stove.refresh())
    assert stove.backend.status == 6 and auto.mild_pause == 18      # trop chaud pour l'absence : arrêt
    stove.backend.status = 0
    thermometer.update(19.0)
    run(stove.refresh())
    assert stove.backend.status == 0
    auto.user_absence(False)
    run(stove.refresh())
    assert auto.goal()["temp"] == 20 and stove.backend.status == 1  # retour : rallumé tout de suite


def test_absence_follows_program_and_never_lights(service, monkeypatch):
    stove, thermometer, auto = _fast(service, monkeypatch)
    settings = auto.store.settings()
    settings["program"] = {"enabled": True, "slots": [
        {"days": list(range(7)), "start": "00:00", "end": "24:00", "temp": 20, "enabled": True}]}
    auto.update_settings(settings)
    thermometer.update(19.5)
    _state(stove, 4, room=22, power=2)
    run(stove.turn_off())
    _state(stove, 0)
    auto.user_absence(True)
    run(stove.refresh())
    assert auto.goal()["temp"] == 18 and stove.backend.status == 0 and auto.mild_pause == 18
    assert auto.store.settings()["program"]["slots"][0]["temp"] == 20   # le programme n'est pas modifié
    run(auto.user_set_target(21))                          # température choisie à la main : fin de l'absence
    assert not auto.absence and auto.goal()["temp"] == 21


def test_absence_api(tmp_path):
    config = Config()
    config.demo, config.data_dir, config.bluetooth = True, str(tmp_path), False
    with TestClient(create_app(config)) as client:
        client.post("/api/refresh")
        before = client.get("/api/state").json()["automation"]["goal"]["temp"]
        state = client.post("/api/absence", json={"on": True}).json()["automation"]
        assert state["absence"]["on"] and state["goal"]["temp"] == before - 2
        state = client.post("/api/absence", json={"on": False}).json()["automation"]
        assert not state["absence"]["on"] and state["goal"]["temp"] == before
