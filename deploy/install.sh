#!/usr/bin/env bash
# Keep the whole bootstrap in a function so a truncated download cannot start installation.
install_b1() {
  set -euo pipefail
  local ref=main option file source=false platform="" mode=install backup="" fingerprint storage_root free
  # Keep plain bash installs in the caller's directory on Docker-ready hosts.
  if (( EUID == 0 )) && [[ -n "${SUDO_USER:-}" && -r /etc/os-release && ${1:-} != --omarchy && ${1:-} != --ubuntu ]]; then
    local os_id
    os_id=$(unset ID; . /etc/os-release; printf '%s' "${ID:-}")
    case "$os_id" in
      omarchy|ubuntu) set -- "--$os_id" "$@" ;;
      *) echo "Automatic setup supports Omarchy and Ubuntu. For other systems see the Docker instructions in the B1Admin README." >&2; exit 1 ;;
    esac
  fi
  case "${1:-}" in
    --omarchy|--ubuntu)
      platform=$1; shift
      (( EUID == 0 )) || { echo "Run the installer with sudo bash on this system." >&2; exit 1; }
      cd /opt
      if [ "$platform" = --omarchy ]; then
        pacman -S --needed --noconfirm docker docker-compose docker-buildx git python </dev/null
      else
        if ! docker compose version >/dev/null 2>&1; then
          apt-get update </dev/null
          DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 docker-buildx python3 git </dev/null
        fi
      fi
      systemctl enable --now docker.service
      ;;
  esac
  if [ "${1:-}" = --preview ]; then
    shift
    ref=selfhost/host-management
    export B1_PREVIEW=1
    set -- --build "$@"
  fi
  case "${1:-}" in
    --migrate) mode=migrate; shift ;;
    --recover) mode=recover; backup=$(realpath "${2:?Supply a trusted backup directory}"); shift 2 ;;
  esac
  docker compose version >/dev/null || { echo "Install Docker with Compose v2 first." >&2; exit 1; }
  docker info >/dev/null || {
    echo "Cannot access Docker. Check the daemon and Docker permissions. On Omarchy and Ubuntu use sudo bash." >&2
    exit 1
  }
  command -v flock >/dev/null || { echo "Install flock (util-linux) first." >&2; exit 1; }
  umask 077
  local base=https://raw.githubusercontent.com/ChurchApps/B1Admin/$ref
  for option in "$@"; do
    case "$option" in --build|--checkin|--transfer) source=true ;; esac
  done
  fingerprint=$(printf '%s\0' "$ref" "$mode" "$backup" "$@" | sha256sum)
  if [ "$mode" = migrate ]; then
    [ -f b1church/.env ] || { echo "No existing installation." >&2; exit 1; }
  elif [ ! -e b1church ]; then
    if command -v ss >/dev/null && [ -n "$(ss -H -ltn '( sport = :80 or sport = :443 )')" ]; then
      echo "Ports 80 and 443 must be available. Check with sudo ss -ltnp." >&2
      exit 1
    fi
    storage_root=$(docker info --format '{{.DockerRootDir}}' 2>/dev/null || true)
    if [ -d "$storage_root" ]; then
      free=$(df -Pk "$storage_root" | awk 'END {print $4}')
      if (( free < 1048576 )); then echo "Less than 1 GiB free in Docker storage. Free disk space first." >&2; exit 1; fi
      if (( free < 5242880 )); then echo "Warning: less than 5 GiB free for Docker." >&2; fi
    fi
    if [ "$source" = true ] && [ -r /proc/meminfo ] && awk '/^MemTotal:/ {exit ($2 >= 6000000)}' /proc/meminfo; then
      echo "Low memory for a source build. Prefer the published images." >&2
    fi
    mkdir -m 700 b1church
    printf '%s\n' "$fingerprint" > b1church/.installing
  fi
  if [ -L b1church ] || [ ! -O b1church ] || [ -n "$(find b1church -maxdepth 0 -perm /022 -print)" ]; then
    stat -c "Directory owner UID %u, permissions %a, current UID $EUID" b1church >&2
    echo "Use a private installation owned by this Docker operator." >&2; exit 1
  fi
  cd b1church
  exec 8>.bootstrap.lock
  flock -n 8 || { echo "An installation is already running." >&2; exit 1; }
  if [ "$mode" != migrate ] && ! grep -Fxq -- "$fingerprint" .installing 2>/dev/null; then
    echo "Existing installation or different options. Use b1 status, b1 update, or retry the exact interrupted command." >&2
    exit 1
  fi
  mkdir -p deploy
  if [ "$mode" = migrate ]; then
    curl -fsSL "$base/deploy/b1" -o deploy/b1.migrate
    bash deploy/b1.migrate migrate "$@"
    unlink deploy/b1.migrate
  elif [ "$mode" = recover ]; then
    curl -fsSL "$base/deploy/b1" -o deploy/b1.recover
    bash deploy/b1.recover recover "$backup"
    unlink deploy/b1.recover
  elif [ -f .env ]; then
    echo "Resuming interrupted installation with the existing configuration."
    ./deploy/b1 resume
  else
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
  fi
  if [ "$PWD" = /opt/b1church ] && (( EUID == 0 )); then
    mkdir -p /usr/local/bin
    if [ ! -e /usr/local/bin/b1 ] && [ ! -L /usr/local/bin/b1 ]; then ln -s "$PWD/deploy/b1" /usr/local/bin/b1; fi
    if [ "$(readlink /usr/local/bin/b1 || true)" = "$PWD/deploy/b1" ]; then echo "Check your installation with sudo b1 doctor"; fi
  fi
  ./deploy/b1 manager || echo "WARNING: Browser maintenance unavailable. Run ./deploy/b1 manager with systemd and Python 3." >&2
  ./deploy/b1 schedule || echo "WARNING: Nightly backups are OFF. See README for scheduling." >&2
  echo "For maintenance run cd $PWD && ./deploy/b1 status"
  if [ "$mode" = install ]; then
    ./deploy/b1 setup-link || echo "Automatic server access unavailable. Use the manual grant in the README." >&2
  fi
  if [ "$mode" != migrate ]; then unlink .installing; fi
}
install_b1 "$@"
