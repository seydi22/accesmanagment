#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"

if [ ! -f .env ]; then
  echo "Le fichier .env est absent. Copiez-le sur la VM avant l'installation."
  exit 1
fi

npm ci
npm run build

echo "Build terminé. Démarrez avec : npm start"
echo "Ou installez le service : sudo cp deploy/moov-access.service /etc/systemd/system/ && sudo systemctl enable --now moov-access"
