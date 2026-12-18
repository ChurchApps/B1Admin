#!/usr/bin/env bash
# Keep the whole bootstrap in a function so a truncated download cannot start installation.
install_b1() {
  set -euo pipefail
  umask 077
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
  mkdir b1church || { echo "Choose an empty directory for a new installation." >&2; exit 1; }
  cd b1church
  mkdir deploy
  local base=https://raw.githubusercontent.com/ChurchApps/B1Admin/main option source=false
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
  echo "For maintenance run cd b1church && ./deploy/b1 status"
}
install_b1 "$@"
