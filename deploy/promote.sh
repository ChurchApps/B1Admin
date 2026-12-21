#!/usr/bin/env bash
# Release operator utility. Default is read-only. Never rebuild a tested candidate.
set -euo pipefail
umask 077
version=${1:-}
mode=${2:---check}
[[ "$version" =~ ^[0-9]+(\.[0-9]+){2}$ && ( "$mode" = --check || "$mode" = --promote ) && $# -le 2 ]] ||
  { echo "Usage: deploy/promote.sh X.Y.Z [--check|--promote]" >&2; exit 1; }
export GH_REPO=ChurchApps/B1Admin
work=$(mktemp -d)
trap 'rm -r -- "$work"' EXIT
cd "$work"
base=https://github.com/$GH_REPO/releases/download
curl -fsSL "$base/selfhost-$version/bundle.txt" -o bundle.txt
if [ -n "${B1_TESTED_MANIFEST:-}" ]; then
  [[ "$(sha256sum bundle.txt | cut -d' ' -f1)" = "$B1_TESTED_MANIFEST" ]] || { echo "Manifest changed after verification" >&2; exit 1; }
fi
field() { sed -n "s/^$1=//p" bundle.txt; }
[[ "$(field version)" = "$version" ]] || { echo "Release version mismatch" >&2; exit 1; }
for repo in api b1admin b1app; do
  [[ "$(field "$repo")" =~ ^[0-9a-f]{40}$ ]] || { echo "Invalid $repo revision" >&2; exit 1; }
done
for name in api admin app; do
  [[ "$(field "image_$name")" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Missing or invalid $name digest in release $version" >&2; exit 1; }
done
admin=$(field b1admin)
for file in deploy/b1 deploy/manager.py deploy/Caddyfile docker-compose.yml; do
  curl -fsSL "https://raw.githubusercontent.com/$GH_REPO/$admin/$file" -o "${file##*/}"
  test -s "${file##*/}"
done
curl -fsSL "https://raw.githubusercontent.com/$GH_REPO/main/deploy/install.sh" -o installer
bash -n installer
grep -q -- '--managed' installer || { echo "Main installer lacks managed-release support" >&2; exit 1; }
bash -n b1
grep -q 'B1_MANAGED=true' b1
for name in api admin app; do
  digest=$(field "image_$name")
  docker buildx imagetools inspect "ghcr.io/churchapps/b1-$name:sqlite-$version" > image
  [[ "$(awk '/^Digest:/ {print $2}' image)" = "$digest" ]] || { echo "Digest changed for $name" >&2; exit 1; }
  for arch in amd64 arm64; do grep -Eq "Platform:[[:space:]]+linux/$arch([/[:space:]]|$)" image; done
done
echo "Validated release $version at $admin"
[ "$mode" = --promote ] || exit 0
for name in api admin app; do
  image="ghcr.io/churchapps/b1-$name"
  docker buildx imagetools create -t "$image:sqlite-stable" "$image@$(field "image_$name")"
done
gh release view selfhost-channel >/dev/null 2>&1 ||
  gh release create selfhost-channel --target "$admin" --latest=false --title "Self-host stable channel" --notes "Current promoted SQLite bundle."
gh release upload selfhost-channel bundle.txt --clobber
curl -fsSL "$base/selfhost-channel/bundle.txt" -o live.txt
cmp bundle.txt live.txt
echo "Stable manifest matches release $version"
