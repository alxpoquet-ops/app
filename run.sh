#!/usr/bin/env sh
# Lancement sans Docker : ./run.sh   (puis ouvrir http://ADRESSE-DE-LA-MACHINE:8000)
set -e
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
. .venv/bin/activate
pip install -q -r requirements.txt
[ -f .env ] && set -a && . ./.env && set +a
exec uvicorn poele.main:create_app --factory --host 0.0.0.0 --port "${PORT:-8000}"
