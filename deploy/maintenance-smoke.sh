#!/usr/bin/env bash
# Exercise the release lifecycle using disposable, offline stand-ins for all four services.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
docker image inspect nginx:alpine >/dev/null
export COMPOSE_PROJECT_NAME="b1trial$RANDOM$RANDOM"
work=$(mktemp -d)
export work root
cd "$work"
cleanup() {
  if [ -f "$work/b1church/.env" ]; then
    (cd "$work/b1church" && docker compose down --volumes)
  fi
  rm -rf "$work"
}
trap cleanup EXIT
mkdir bin
export PATH="$work/bin:$PATH"
cat > bin/systemctl <<'SH'
#!/bin/sh
exit 1
SH
cat > bin/curl <<'SH'
#!/bin/bash
set -eu
case "$2" in
  */bundle.txt) printf 'version=%s\nb1admin=%040d\n' "$(cat "$work/version")" 1 > "$4" ;;
  */deploy/manager.py) cp "$root/deploy/manager.py" "$4" ;;
  */deploy/b1) cp "$root/deploy/b1" "$4" ;;
  */deploy/Caddyfile) cp "$work/version" "$4" ;;
  */docker-compose.yml) cp "$work/fixture.yml" "$4" ;;
  *) exit 1 ;;
esac
SH
chmod +x bin/*
cat > fixture.yml <<'YAML'
x-service: &service
  image: nginx:alpine
  stop_grace_period: 1s
  pull_policy: never
  command: ["sleep", "3600"]
  environment:
    RELEASE: ${B1_VERSION}
services:
  caddy: *service
  b1app: *service
  b1admin: *service
  api:
    <<: *service
    volumes: [data:/data, keys:/keys, content:/app/content]
    healthcheck:
      test: ["CMD-SHELL", "test $$RELEASE != 3.0.0 || { echo broken > /data/shared.sqlite && exit 1; }"]
      interval: 1s
      retries: 2
volumes:
  data:
  keys:
  content:
YAML
echo 1.0.0 > version
bash "$root/deploy/install.sh"
cd b1church
docker compose exec -T api sh -c 'for f in /data/shared.sqlite /keys/jwt /keys/encryption /app/content/foo; do echo original > "$f"; done'
./deploy/b1 nightly
for d in 20250101 20250108 20250115 20250122 20250129 20250205 20250206 20250207 20250208 20250209 20250210 20250211 20250212; do
  mkdir "backups/nightly/$d-000000-test"
  touch "backups/nightly/$d-000000-test/SHA256SUMS"
done
./deploy/b1 nightly
test "$(find backups/nightly -name SHA256SUMS | wc -l)" -eq 11
./deploy/b1 upgrade
echo 2.0.0 > ../version
./deploy/b1 upgrade
grep -qx B1_VERSION=2.0.0 .env
echo 3.0.0 > ../version
if ./deploy/b1 upgrade; then exit 1; fi
grep -qx B1_VERSION=2.0.0 .env
grep -qx 2.0.0 deploy/Caddyfile
docker compose exec -T api grep -qx original /data/shared.sqlite
docker compose exec -T api grep -qx original /app/content/foo
test "$(docker compose ps --status running -q | wc -l)" -eq 4
echo "Release upgrade, nightly retention and automatic rollback passed."
