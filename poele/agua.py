"""Client du cloud Micronova « Agua IOT », utilisé par l'app Easy Connect Plus.

Le protocole est le même que celui de l'application officielle :
inscription de l'app, connexion e-mail / mot de passe, liste des poêles,
lecture de la carte des registres, puis lectures / écritures asynchrones
(on envoie une demande, puis on interroge l'état du « job »).
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
from dataclasses import dataclass, field

import httpx

_LOGGER = logging.getLogger(__name__)

# Paramètres des applications « Easy Connect » (poêles Free Point, etc.).
BRANDS = {
    "easyconnectplus": {
        "name": "Easy Connect Plus",
        "api_url": "https://remote.mcz.it",
        "customer_code": "746318",
    },
    "easyconnect": {
        "name": "Easy Connect",
        "api_url": "https://remote.mcz.it",
        "customer_code": "354924",
    },
    "easyconnectpoele": {
        "name": "Easy Connect Poêle",
        "api_url": "https://remote.mcz.it",
        "customer_code": "354925",
    },
}


class AguaError(Exception):
    """Erreur de communication avec le cloud."""


class AguaAuthError(AguaError):
    """Identifiants refusés."""


@dataclass
class DeviceInfo:
    id_device: str
    id_product: str
    name: str
    serial: str
    online: bool
    product: str
    registers_map_id: str
    mac: str | None = None
    registers: dict = field(default_factory=dict)


def _jwt_expiry(token: str) -> float:
    """Lit la date d'expiration d'un jeton JWT (sans vérifier la signature)."""
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        return float(json.loads(base64.urlsafe_b64decode(payload)).get("exp", 0))
    except Exception:
        return time.time() + 300


def login_error(body: str) -> str:
    """Message clair selon la réponse du cloud à la connexion."""
    if "LOGIN_INVALID_PASSWORD" in body:
        return ("Mot de passe incorrect pour ce compte Easy Connect Plus. Utilisez « Mot de passe oublié » "
                "dans l'appli Easy Connect Plus si besoin.")
    if "LOGIN_USER_NOT_FOUND" in body:
        return ("Aucun compte avec cet e-mail sur cette appli. Vérifiez l'e-mail, ou choisissez "
                "« Easy Connect » / « Easy Connect Poêle » si c'est l'appli que vous utilisez.")
    return "Connexion refusée : vérifiez l'e-mail et le mot de passe Easy Connect Plus"


class AguaCloud:
    """Accès au poêle via le cloud Micronova."""

    def __init__(
        self,
        email: str,
        password: str,
        app_id: str,
        brand: str = "easyconnectplus",
        timeout: float = 30,
        job_timeout: float = 40,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        settings = BRANDS.get(brand)
        if settings is None:
            raise AguaError(f"Marque inconnue : {brand} (choix : {', '.join(BRANDS)})")
        self.api_url = settings["api_url"].rstrip("/")
        self.customer_code = settings["customer_code"]
        self.email = email
        self.password = password
        self.app_id = app_id
        self.job_timeout = job_timeout
        self.token: str | None = None
        self.refresh_token: str | None = None
        self.token_expires = 0.0
        self._client = httpx.AsyncClient(timeout=timeout, transport=transport)

    async def close(self):
        await self._client.aclose()

    # ------------------------------------------------------------------ HTTP
    def _headers(self, **extra) -> dict:
        headers = {
            "Accept": "application/json, text/javascript, */*; q=0.01",
            "Content-Type": "application/json",
            "Origin": "file://",
            "id_brand": "1",
            "customer_code": self.customer_code,
        }
        headers.update(extra)
        return headers

    async def _post(self, path: str, payload: dict, headers: dict) -> httpx.Response:
        try:
            return await self._client.post(self.api_url + path, json=payload, headers=headers)
        except httpx.TransportError as err:
            raise AguaError(f"Cloud injoignable : {err}") from err

    async def _call(self, method: str, path: str, payload: dict | None = None, retry: bool = True):
        if not self.token:
            await self.login()
        elif time.time() > self.token_expires - 30:
            await self._refresh()

        headers = self._headers(local="false", Authorization=self.token)
        try:
            if method == "GET":
                response = await self._client.get(self.api_url + path, headers=headers)
            else:
                response = await self._client.post(
                    self.api_url + path, json=payload or {}, headers=headers
                )
        except httpx.TransportError as err:
            raise AguaError(f"Cloud injoignable : {err}") from err

        if response.status_code == 401 and retry:
            await self.login()
            return await self._call(method, path, payload, retry=False)
        if response.status_code != 200:
            raise AguaError(f"Erreur cloud {response.status_code} sur {path} : {response.text[:200]}")
        return response.json()

    # ---------------------------------------------------------- Connexion
    async def _signup(self):
        payload = {
            "phone_type": "Android",
            "phone_id": self.app_id,
            "phone_version": "1.0",
            "language": "fr",
            "id_app": self.app_id,
            "push_notification_token": self.app_id,
            "push_notification_active": False,
        }
        response = await self._post("/appSignup", payload, self._headers())
        if response.status_code not in (200, 201):
            raise AguaAuthError(f"Inscription de l'application refusée ({response.status_code})")

    async def login(self):
        await self._signup()
        response = await self._post(
            "/userLogin",
            {"email": self.email, "password": self.password},
            self._headers(local="true", Authorization=self.app_id),
        )
        if response.status_code != 200:
            raise AguaAuthError(login_error(response.text))
        data = response.json()
        self.token = data["token"]
        self.refresh_token = data.get("refresh_token")
        self.token_expires = _jwt_expiry(self.token)

    async def _refresh(self):
        if not self.refresh_token:
            await self.login()
            return
        response = await self._post(
            "/refreshToken", {"refresh_token": self.refresh_token}, self._headers()
        )
        if response.status_code not in (200, 201):
            await self.login()
            return
        self.token = response.json()["token"]
        self.token_expires = _jwt_expiry(self.token)

    # ------------------------------------------------------------ Poêles
    async def devices(self) -> list[DeviceInfo]:
        """Liste les poêles du compte avec leur carte de registres."""
        data = await self._call("POST", "/deviceList", {})
        result = []
        for dev in data.get("device", []):
            ids = {"id_device": dev["id_device"], "id_product": dev["id_product"]}
            info = (await self._call("POST", "/deviceGetInfo", ids))["device_info"][0]
            device = DeviceInfo(
                id_device=dev["id_device"],
                id_product=dev["id_product"],
                name=dev.get("name") or "Poêle",
                serial=dev.get("product_serial", ""),
                online=bool(dev.get("is_online")),
                product=dev.get("name_product", ""),
                registers_map_id=info["id_registers_map"],
                mac=dev.get("mac") or info.get("mac"),
            )
            device.registers = await self._registers_map(device)
            result.append(device)
        return result

    async def online_status(self) -> dict:
        """État de connexion de chaque poêle vu par le cloud : {id_device: True/False} (requête légère)."""
        data = await self._call("POST", "/deviceList", {})
        return {dev["id_device"]: bool(dev.get("is_online")) for dev in data.get("device", [])}

    async def _registers_map(self, device: DeviceInfo) -> dict:
        data = await self._call(
            "POST",
            "/deviceGetRegistersMap",
            {
                "id_device": device.id_device,
                "id_product": device.id_product,
                "last_update": "2018-06-03T08:59:54.043",
            },
        )
        for registers_map in data["device_registers_map"]["registers_map"]:
            if registers_map["id"] == device.registers_map_id:
                return {reg["reg_key"].lower(): reg for reg in registers_map["registers"]}
        return {}

    async def _wait_job(self, id_request: str) -> dict:
        deadline = time.monotonic() + self.job_timeout
        delay = 1.0
        while time.monotonic() < deadline:
            await asyncio.sleep(delay)
            res = await self._call("GET", f"/deviceJobStatus/{id_request}")
            status = res.get("jobAnswerStatus")
            if status == "completed":
                return res
            if status != "waiting":
                raise AguaError(f"Le poêle n'a pas répondu correctement ({status})")
            delay = min(delay + 1, 5)
        raise AguaError("Le poêle ne répond pas (délai dépassé). Est-il connecté au wifi ?")

    async def read(self, device: DeviceInfo) -> dict:
        """Lit toutes les valeurs brutes du poêle : {offset: valeur}."""
        res = await self._call(
            "POST",
            "/deviceGetBufferReading",
            {"id_device": device.id_device, "id_product": device.id_product, "BufferId": 1},
        )
        answer = await self._wait_job(res["idRequest"])
        data = answer.get("jobAnswerData") or {}
        items, values = data.get("Items", []), data.get("Values", [])
        return {int(item): value for item, value in zip(items, values)}

    async def write(self, device: DeviceInfo, raw_values: dict):
        """Écrit des valeurs brutes : {clé_registre: valeur_brute}."""
        regs = [device.registers[key] for key in raw_values]
        payload = {
            "id_device": device.id_device,
            "id_product": device.id_product,
            "Protocol": "RWMSmaster",
            "BitData": [8] * len(regs),
            "Endianess": ["L"] * len(regs),
            "Items": [int(reg["offset"]) for reg in regs],
            "Masks": [int(reg["mask"]) for reg in regs],
            "Values": list(raw_values.values()),
        }
        res = await self._call("POST", "/deviceRequestWriting", payload)
        answer = await self._wait_job(res["idRequest"])
        if "Cmd" not in (answer.get("jobAnswerData") or {}):
            raise AguaError("Le poêle n'a pas confirmé la commande")
