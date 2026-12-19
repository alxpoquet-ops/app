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


def test_offset_regulation(service):
    stove, thermometer, auto, store = service

    async def scenario():
        await stove.refresh()  # sonde poêle 17,5 °C
        settings = store.settings()
        settings["thermometer"].update(enabled=True, mode="offset")
        auto.update_settings(settings)
        thermometer.update(16.0)
        await auto.user_set_target(20)
        await stove.refresh()
        return stove.target_temp()

    # objectif 20 °C, la sonde du poêle lit 1,5 °C de plus que la pièce -> 21,5 arrondi à 22
    assert run(scenario()) == 22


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
