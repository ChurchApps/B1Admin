#!/usr/bin/env bash
# Use an empty GitHub-hosted machine, with no registry login or fixture server.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" = true && "${RUNNER_ENVIRONMENT:-}" = github-hosted && ! -e /opt/b1church ]] || exit 1
version=$1
channel=$2
[[ "$version" =~ ^[0-9]+(\.[0-9]+){2}$ && ( "$channel" = numbered || "$channel" = stable ) ]] || exit 1
work=$(mktemp -d)
trap 'rm -r -- "$work"' EXIT
bash deploy/promote.sh "$version" --check
curl -fsSL "https://github.com/ChurchApps/B1Admin/releases/download/selfhost-$version/bundle.txt" -o "$work/bundle"
if [ "$channel" = stable ]; then
  curl -fsSL "https://github.com/ChurchApps/B1Admin/releases/download/selfhost-channel/bundle.txt" -o "$work/stable"
  cmp "$work/bundle" "$work/stable"
  args=()
else
  args=(--version "$version")
fi
# The terminal output includes a single-use owner credential. Never print it.
curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/main/deploy/install.sh |
  sudo bash -s -- --ubuntu "${args[@]}" >"$work/install.log"
sudo /usr/local/bin/b1 doctor
sudo grep -Fxq "B1_VERSION=$version" /opt/b1church/.env
for name in api admin app; do
  digest=$(sed -n "s/^image_$name=//p" "$work/bundle")
  sudo grep -Fq "image: ghcr.io/churchapps/b1-$name@$digest" /opt/b1church/docker-compose.yml
done
curl -fsS http://localhost/admin/ > /dev/null
curl -fsS http://localhost/api/health > /dev/null
node deploy/public-smoke.mjs "$work/install.log" "$version"
sudo /usr/local/bin/b1 nightly
sudo bash -c 'cd /opt/b1church; ./deploy/b1 verify backups/nightly/*'
sudo /usr/local/bin/b1 update | grep -Fx "Already on $version"
sha256sum "$work/bundle" | cut -d' ' -f1 > "$GITHUB_WORKSPACE/tested-manifest.sha256"
