"""Décodage / encodage des registres Micronova.

Chaque poêle publie une « carte de registres » : pour chaque clé
(ex. ``temp_air_get``) on connaît son adresse (offset), un masque, une
formule de conversion (ex. ``#/2``) et éventuellement une liste de valeurs
décrites (``enc_val``) dans plusieurs langues.
"""

from __future__ import annotations

from simpleeval import simple_eval

# Valeur brute renvoyée par le module wifi quand une lecture échoue.
READING_ERROR_VALUE = 0x8000
# Les registres situés au-delà de cette adresse sont stockés en EEPROM.
EEPROM_OFFSET_THRESHOLD = 32768

_FUNCTIONS = {"IF": lambda a, b, c: b if a else c, "int": int}


def _evaluate(formula: str, value) -> float | int:
    expression = str(formula or "#").replace("#", str(value)).replace("Mod", "%")
    return simple_eval(expression, functions=_FUNCTIONS)


def decode(register: dict, raw) -> float | int | None:
    """Convertit une valeur brute lue sur le poêle en valeur lisible."""
    if raw is None:
        return None
    raw = int(raw)
    if raw == READING_ERROR_VALUE:
        return None
    masked = raw & int(register.get("mask", 0xFFFF))
    try:
        value = _evaluate(register.get("formula", "#"), masked)
    except Exception:  # formule inconnue : on renvoie la valeur brute
        return masked
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return value


def encode(register: dict, value) -> int:
    """Convertit une valeur lisible en valeur brute à écrire sur le poêle."""
    raw = int(_evaluate(register.get("formula_inverse", "#"), value))
    if register.get("is_hex"):
        raw = int(f"0x{raw}", 16)
    return raw


def options(register: dict, language: str = "FRE") -> dict:
    """Valeurs décrites d'un registre : {valeur: libellé}."""
    enc = register.get("enc_val") or []
    langs = {item.get("lang") for item in enc}
    lang = language if language in langs else "ENG"
    return {item["value"]: item["description"] for item in enc if item.get("lang") == lang}


def describe(register: dict, value, language: str = "FRE"):
    """Libellé de la valeur si le registre en décrit un, sinon la valeur."""
    if value is None:
        return None
    return options(register, language).get(value, value)


def enable_ok(register: dict, value) -> bool | None:
    """Registre de type ENABLE : la commande associée est-elle autorisée pour cette valeur ?"""
    if value is None:
        return None
    allowed = [item.get("value") for item in register.get("enable_val") or []]
    return value in allowed if allowed else value == 1


def is_eeprom(register: dict) -> bool:
    """Vrai si l'écriture de ce registre use la mémoire EEPROM du poêle."""
    return bool(register.get("eeprom")) or int(register.get("offset", 0)) >= EEPROM_OFFSET_THRESHOLD


def step(register: dict) -> float:
    """Pas de réglage d'un registre (0,5 °C pour les formules « #/2 »)."""
    if "/2" in str(register.get("formula", "")):
        return 0.5
    try:
        return float(register.get("step") or 1)
    except (TypeError, ValueError):
        return 1.0
