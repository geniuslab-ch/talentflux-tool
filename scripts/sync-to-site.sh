#!/usr/bin/env bash
# Copie l'interface dans le site TalentFlux (servie sur https://talentflux.ch/admin/radar).
# Usage : scripts/sync-to-site.sh ../TalentFlux
set -euo pipefail
SITE="${1:?chemin du dépôt TalentFlux}"
DEST="$SITE/public/admin/radar"
mkdir -p "$DEST"
cp app.js "$DEST/"
sed "s#^export const LOGIN_URL = null;#export const LOGIN_URL = '/admin?next=/admin/radar';#" config.js > "$DEST/config.js"
python3 - "$DEST/index.html" <<'PY'
import sys
h=open('index.html').read()
h=h.replace('<script type="module" src="app.js"></script>','<script type="module" src="/admin/radar/app.js"></script>')
h=h.replace('<meta name="viewport" content="width=device-width, initial-scale=1">','<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="robots" content="noindex, nofollow">',1)
h=h.replace('<div class="tools"><button id="expB">','<div class="tools"><a href="/admin" style="color:#fff;align-self:center;margin-right:auto">← Admin TalentFlux</a><button id="expB">',1)
open(sys.argv[1],'w').write(h)
PY
echo "Copié dans $DEST"
