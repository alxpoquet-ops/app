#!/bin/sh
# Les deux extensions à installer sur le site. La seconde seulement si les modèles du ménage ont changé.
set -e
cd "$(dirname "$0")/.."
mkdir -p telechargement prive
T=$(mktemp -d prive/zip.XXXX)
mkdir "$T/applis"
cp -r applis.php appli menage "$T/applis/"
cp -r modeles "$T/applis-modeles"
D=$PWD/telechargement
rm -f "$D/applis.zip"
(cd "$T" && zip -qrX "$D/applis.zip" applis)
N=$(cd modeles && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-16)
if [ "$N" != "$(cat "$D/modeles.txt" 2>/dev/null)" ]; then rm -f "$D/applis-modeles.zip"; (cd "$T" && zip -qrX "$D/applis-modeles.zip" applis-modeles); echo "$N" > "$D/modeles.txt"; echo "modèles changés"; fi
rm -r "$T"
ls -l "$D"
