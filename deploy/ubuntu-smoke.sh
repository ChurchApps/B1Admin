#!/usr/bin/env bash
# Run only on a disposable Ubuntu Actions runner with the three built test images.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && "${RUNNER_ENVIRONMENT:-}" = github-hosted && ! -e /opt/b1church ]] || exit 1
work=$(mktemp -d)
mkdir -p "$work/deploy" "$work/bin"
cp docker-compose.yml "$work/"
cp deploy/{b1,manager.py,Caddyfile,install.sh} "$work/deploy/"
cd "$work"
# Substitute a runner-local distribution registry for the unpublished candidate.
sed -i 's|ghcr.io/churchapps|127.0.0.1:5100|g' docker-compose.yml deploy/b1
docker run -d -p 127.0.0.1:5100:5000 --name candidate-registry registry:2
echo version=1.2.3 > bundle.txt
printf 'b1admin=%040d\n' 1 >> bundle.txt
for pair in api:api admin:b1admin app:b1app; do
  name=${pair%:*}
  ref=127.0.0.1:5100/b1-$name:sqlite-1.2.3
  docker tag "b1church-${pair#*:}:source" "$ref"
  docker push "$ref"
  digest=$(docker inspect --format '{{index .RepoDigests 0}}' "$ref")
  echo "image_$name=${digest##*@}" >> bundle.txt
done
cat >bin/curl <<'SH'
#!/usr/bin/env bash
set -eu
case "$2" in
  */bundle.txt) cp "$FIXTURE/bundle.txt" "$4" ;;
  */deploy/*) cp "$FIXTURE/deploy/${2##*/}" "$4" ;;
  */docker-compose.yml) cp "$FIXTURE/docker-compose.yml" "$4" ;;
  *) exit 1 ;;
esac
SH
chmod +x bin/curl
# Never print the private initial registration link into the Actions log.
umask 077
sudo env FIXTURE="$work" PATH="$work/bin:$PATH" bash deploy/install.sh --ubuntu >install.log
grep -Eq '^http://localhost/admin/#setup=[0-9a-f]{64}$' install.log
sudo /usr/local/bin/b1 doctor
curl -fsS http://localhost/api/health > /dev/null
curl -fsS http://localhost/admin/ > /dev/null
sudo /usr/local/bin/b1 nightly
sudo /usr/local/bin/b1 status
sudo bash -c 'cd /opt/b1church; test -S .control/manager.sock; test -s .backup-time; ./deploy/b1 verify backups/nightly/*'
