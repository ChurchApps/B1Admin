#!/usr/bin/env bash
# Keep the whole bootstrap in a function so a truncated download cannot start installation.
install_b1() {
  set -euo pipefail
  local ref=main option source=false
  if [ "${1:-}" = --omarchy ]; then
    shift
    (( EUID == 0 )) && command -v pacman >/dev/null || { echo "Use sudo bash on Omarchy." >&2; exit 1; }
    cd /opt
    [ ! -e b1church ] || { echo "/opt/b1church already exists." >&2; exit 1; }
    pacman -S --needed --noconfirm docker docker-compose docker-buildx git python </dev/null
    systemctl enable --now docker.service
  fi
  if [ "${1:-}" = --preview ]; then
    shift
    ref=selfhost/host-management
    export B1_PREVIEW=1
    set -- --build "$@"
  fi
  docker compose version >/dev/null || {
    echo "Install Docker with Compose first." >&2
    exit 1
  }
  docker info >/dev/null || {
    echo "Cannot access Docker. Check that the daemon is running and this account can use it." >&2
    if (( EUID != 0 )); then
      echo "On Omarchy, run the installer from /opt with sudo bash. See the self-hosting guide." >&2
    fi
    exit 1
  }
  command -v flock >/dev/null || { echo "Install flock (util-linux) first." >&2; exit 1; }
  umask 077
  mkdir b1church || { echo "Choose an empty directory for a new installation." >&2; exit 1; }
  cd b1church
  mkdir deploy
  local base=https://raw.githubusercontent.com/ChurchApps/B1Admin/$ref
  for option in "$@"; do
    case "$option" in --build|--checkin|--transfer) source=true ;; esac
  done
  curl -fsSL "$base/deploy/b1" -o deploy/b1
  chmod 700 deploy/b1
  if [ "$source" = true ]; then
    for file in docker-compose.yml docker-compose.build.yml deploy/Caddyfile deploy/manager.py; do
      curl -fsSL "$base/$file" -o "$file"
    done
    for option in "$@"; do
      case "$option" in
        --checkin|--transfer)
          file="docker-compose.${option#--}.yml"
          curl -fsSL "$base/$file" -o "$file" ;;
      esac
    done
    ./deploy/b1 install "$@"
  else
    B1_DETECT_LAN=1 ./deploy/b1 install --managed "$@"
  fi
  ./deploy/b1 manager || echo "WARNING: Browser maintenance unavailable. Run ./deploy/b1 manager with systemd and Python 3." >&2
  ./deploy/b1 schedule || echo "WARNING: Nightly backups are OFF. See README for scheduling." >&2
  echo "For maintenance run cd $PWD && ./deploy/b1 status"
  local key origin
  origin=$(sed -n 's/^PUBLIC_URL=//p' .env)
  [[ "$origin" == https://* ]] || origin=http://localhost
  if key=$(docker compose exec -T api node tools/selfhost/grant-admin.mjs --setup) && [[ "$key" =~ ^[0-9a-f]{64}$ ]]; then
    echo "Register using this private, single-use server admin link within 30 minutes. Do not share it."
    echo "$origin/admin/#setup=$key"
  else
    echo "Automatic server access unavailable. Use the manual grant in the README." >&2
  fi
}
install_b1 "$@"
