# Add the check-in kiosk and migration tool

A SQLite **source build** can include either or both web clients. Each runs in a separate static web container. Only Caddy publishes ports. All data stays in the existing API volumes. These options do not install a native application, printer driver or a separate database.

## New installation

For a local test with matching sibling checkouts, run from the B1Admin source directory. Use Docker Compose 2.24.4 or later with BuildKit.

```bash
API_CONTEXT=../Api B1APP_CONTEXT=../B1App \
B1CHECKIN_CONTEXT=../B1Checkin B1TRANSFER_CONTEXT=../B1Transfer \
./deploy/b1 install --build --checkin --transfer
```

Keep these context settings in the generated private `.env` before any future upgrade. The defaults build the upstream repositories. Use source revisions that contain `scripts/selfhost.sh` in B1Checkin and `deploy/nginx.conf` in B1Transfer. Use a matching B1Admin revision with the optional client configuration. The flags cannot be combined with a published bundle version.

| Option | Local URL | With `--domain church.example.org` |
| --- | --- | --- |
| `--checkin` | http://checkin.localhost | https://checkin.church.example.org |
| `--transfer` | http://transfer.localhost | https://transfer.church.example.org |

Omit either flag to leave that site disabled. The default stack remains unchanged. For access from another device, configure DNS for the main hostname and each selected subdomain before installation. Route them to the same Caddy server on ports 80 and 443. Caddy issues TLS certificates for public names. Limit access to trusted devices, especially during setup. The base HTTP site listens on all IPv4 interfaces. Localhost names resolve only on the server itself.

The church settings page links to the enabled clients. Sign in separately on each origin. Self-hosted links do not pass an admin token. The check-in web kiosk uses the configured main site for guest registration and API calls. Set the portal's `DEFAULT_CHURCH_SLUG` to the intended church and confirm the QR destination before handing it to families. Native label printing requires separate device setup. B1Transfer calls the same API through its own `/api` path. Test a small import in a disposable church, review the count report and verify the result before using real records.

## Existing SQLite source installations

1. Back up the deployment with `./deploy/b1 backup` and keep a separate copy of the deployment files. Update the installer, Caddyfile, source build files and chosen overlay files to matching revisions. Do not run the new-install command in an existing deployment.
2. Append the chosen filenames to the existing `COMPOSE_FILE` value in `.env`, preserving your original overlays and paths. Set the matching site addresses. For example, a public installation with both clients could use the following lines.

   ```dotenv
   COMPOSE_FILE=docker-compose.yml:docker-compose.build.yml:docker-compose.checkin.yml:docker-compose.transfer.yml
   CHECKIN_SITE=checkin.church.example.org
   TRANSFER_SITE=transfer.church.example.org
   ```

   For localhost use the full HTTP addresses in the table. Preserve the existing project name, domain, credentials and data volumes. Keep source paths or pinned Git contexts in the same private configuration.
3. Verify the expected services with `docker compose config --services`. Run `./deploy/b1 upgrade` to take another backup and rebuild. Recreate Caddy with `docker compose up -d --no-deps --force-recreate caddy` if its bind-mounted Caddyfile changed. Verify login and API calls for every client. A hostname change requires rebuilding the clients and admin.
4. To disable a client, remove its overlay and site setting, rebuild the remaining stack, then remove the unused client container after confirming the change. Do not delete the database volumes. Preserve the deployment files and client revisions alongside backups because the restore command reinstates the recorded `.env`.

Run `node --test deploy/client-stack.test.mjs` with Node 24 and the Compose CLI to verify the installer and resolved configurations. The tests stub Docker operations other than configuration rendering. They do not build images or contact a Docker daemon.
