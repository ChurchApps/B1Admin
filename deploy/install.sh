#!/usr/bin/env bash
# One-line installer:  curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/main/deploy/install.sh | bash -s -- --domain example.org
# Downloads the compose stack into ./b1church and runs ./deploy/b1 install. No git, no Node needed.
set -euo pipefail
base="https://raw.githubusercontent.com/ChurchApps/B1Admin/main"
if [ -e b1church ]; then
  echo "b1church already exists. Run the installer from an empty directory to preserve existing deployments." >&2
  exit 1
fi
mkdir -p b1church/deploy && cd b1church
curl -fsSL "$base/docker-compose.yml" -o docker-compose.yml
curl -fsSL "$base/docker-compose.build.yml" -o docker-compose.build.yml
curl -fsSL "$base/deploy/Caddyfile" -o deploy/Caddyfile
curl -fsSL "$base/deploy/b1" -o deploy/b1
for option in "$@"; do
  case "$option" in
    --checkin|--transfer)
      file="docker-compose.${option#--}.yml"
      curl -fsSL "$base/$file" -o "$file"
      ;;
  esac
done
chmod +x deploy/b1
exec ./deploy/b1 install "$@"
