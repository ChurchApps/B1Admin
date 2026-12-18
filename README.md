<img align="right" width="150" src="https://raw.githubusercontent.com/ChurchApps/B1Admin/main/public/images/logo.png">

# B1Admin

[![License](https://img.shields.io/github/license/ChurchApps/B1Admin?style=flat-square)](https://github.com/ChurchApps/B1Admin/blob/main/LICENSE)
[![Stars](https://img.shields.io/github/stars/ChurchApps/B1Admin?style=flat-square&color=yellow)](https://github.com/ChurchApps/B1Admin/stargazers)
[![Last Commit](https://img.shields.io/github/last-commit/ChurchApps/B1Admin?style=flat-square)](https://github.com/ChurchApps/B1Admin/commits)
[![Sponsor](https://img.shields.io/badge/Sponsor-ea4aaa?style=flat-square&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/ChurchApps)
[![Slack](https://img.shields.io/badge/Slack-4A154B?style=flat-square&logo=slack&logoColor=white)](https://join.slack.com/t/livechurchsolutions/shared_invite/zt-i88etpo5-ZZhYsQwQLVclW12DKtVflg)

> **B1Admin** is completely free, open-source church management software that allows you to manage key data on church members and visitors. It offers comprehensive features including member and guest information tracking, attendance management with a self check-in app, group coordination, donation tracking with detailed reports, and custom form creation. Visit <a href="https://b1.church/">https://b1.church/</a> to learn more.

<p align="center">
    <img width="100%" alt="B1Admin demo — people, groups, attendance, and donations" src="https://raw.githubusercontent.com/ChurchApps/B1Admin/main/public/images/b1admin-demo.gif">
</p>

## 🚀 Self-Hosting (Beta)

Run B1Admin, the member portal and the API on one host with Docker Compose. The API creates a shared SQLite database, one file per church, upload storage and private keys. Bible reading and search require outbound HTTPS to the ChurchApps API. Verse text stays out of the images and databases.

### Docker

**Release status.** The managed installer commands below require the matching installer on main and a promoted SQLite bundle. Until then use the explicitly marked development preview for testing.

For a **new installation** on Linux, use Bash, curl, flock, GNU coreutils, tar and a running Docker Engine with Compose v2.24.4 or newer. Browser maintenance requires systemd and Python 3.9 or newer. Nightly scheduling uses systemd. Run as the account that will manage Docker, from a private directory. The default installer requires a promoted SQLite release and public GHCR images.

```bash
curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/main/deploy/install.sh | bash
```

**Before installing**, restrict ports 80 and 443 to trusted devices with the host or network firewall. The installer publishes HTTP and HTTPS ports on all IPv4 interfaces by default. Check reachability from another network. HTTP traffic is unencrypted. Use HTTPS for public access.

**Omarchy development preview**. On a clean machine with curl, review the branch installer and run this command. It installs missing Docker, Compose, Buildx, Git and Python packages with pacman, enables Docker, builds all three preview branches in `/opt/b1church` and enables browser maintenance and nightly backups with systemd. Allow time and memory for a full source build. This preview follows branch code on upgrades.

```bash
curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/selfhost/host-management/deploy/install.sh | sudo bash -s -- --omarchy --preview
```

Open the **private setup link** printed at the end on the same computer and register within 30 minutes. Keep the entire link, including the fragment after `#`, private. The new account receives server admin automatically. Set a password and create your church. See **Server Admin → Host management**. If the link expires before anyone registers, run `sudo b1 setup-link`. If you registered through the ordinary URL, use the manual grant below.

For a managed install after release, use this command on Omarchy. On Ubuntu 24.04 substitute `--ubuntu` for `--omarchy`. Both modes use systemd and install packages through the operating system package manager.

```bash
curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/main/deploy/install.sh | sudo bash -s -- --omarchy
```

On a system install, use `sudo b1` anywhere in place of `./deploy/b1`. If another program already owns that command, use `sudo /opt/b1church/deploy/b1`. No Docker group membership is required. An interrupted install can be retried with the same command and arguments. Resolve the reported disk, port or network issue first. A completed installation refuses a second bootstrap.

| Task | Command |
| --- | --- |
| Check service health, disk, memory and backup status | `sudo b1 doctor` |
| Check version and containers | `sudo b1 status` |
| Restart the stack | `sudo b1 restart` |
| Upgrade | `sudo b1 update` |
| Reset a password locally, retaining MFA | `sudo b1 reset-password` |
| Create an initial setup link on an empty installation | `sudo b1 setup-link` |
| Choose a local snapshot to restore | `sudo b1 restore` |
| Remove containers and systemd units, keeping volumes, settings and backups | `sudo b1 uninstall` |

A local password reset prompts privately. Use 12 or more characters within 72 UTF-8 bytes. Changing the password revokes that account’s local web sessions and OAuth grants. Other accounts retain their sessions. Protect host shell access and the private setup link. The local `maintenance.jsonl` records CLI starts and browser jobs, including the browser operator and result. Remote maintenance requires HTTPS. Localhost also works.

The installer creates `b1church/`, downloads the stable release manifest from GitHub, and installs the API, Admin and member portal at the same numeric version. It gets the Compose file, Caddyfile and management script from the matching Admin commit. Run all maintenance commands inside `b1church/`. Keep local settings in the private `.env`. Upgrades replace the deployment files. No account, SMTP credentials, domain or API keys are needed to start locally.

Append `-s -- --version X.Y.Z` after `bash` to pin a release, or `-s -- --build` to build from GitHub source. From an existing B1Admin source checkout, run `./deploy/b1 install --build` instead. To build three sibling checkouts, set `API_CONTEXT=../Api` and `B1APP_CONTEXT=../B1App` before the command and save these settings in the generated `.env` before future upgrades. Use the same Docker project name for all commands.

Open the printed Admin address or http://localhost/admin on the server. The default release installer uses the private IPv4 address from the default route when available. Otherwise links default to localhost. If the server has multiple interfaces or its address changes, correct `PUBLIC_URL` in `.env` and run `docker compose up -d --no-build`. The website runs at `/`, Admin at `/admin/` and the API at `/api/`. The first church uses the slug `church` by default. Set `DEFAULT_CHURCH_SLUG` to select another church.

### DNS and HTTPS

1. Reserve a stable address for the server. At your DNS provider create an **A** record with name `church` and the server's public IPv4 address to use `church.example.org`. Only publish an AAAA record if IPv6 is configured and tested end to end.
2. Route incoming TCP ports 80 and 443 to the server. Forward them on your router if necessary. UDP 443 is optional for HTTP/3. Check the hostname with `getent ahostsv4 church.example.org` from outside the local network.
3. For a fresh installation use the command below. For an existing installation set `DOMAIN=church.example.org`, `SITE_ADDRESS=church.example.org`, `PUBLIC_URL=https://church.example.org` and `B1_BIND_ADDRESS=0.0.0.0` in the private `.env`. Run `docker compose up -d --no-build` in the same installation folder. Rebuild optional clients after a hostname change.
4. Caddy obtains and renews certificates. Visit https://church.example.org/admin/ and check the certificate and sign-in from another device. For issuance failures check `./deploy/b1 logs caddy` and verify DNS and port forwarding.

```bash
curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/main/deploy/install.sh | bash -s -- --domain church.example.org
```

### Accounts and browser maintenance

Without SMTP, registration goes directly to password creation. Use an email address as your login identifier or a unique local alias such as `alex@local.invalid`. A mailbox is unnecessary. This cannot verify an address, deliver invitations or send password resets. Existing in-app alerts remain available. Without mail, self-registration does not automatically claim an existing person's record by email. Prefer SMTP before inviting the congregation.

Church ownership alone does not grant server access. Only registration through the private installer link grants it automatically. For manual access or recovery, verify the account ID and sign-in address shown on the user’s Profile page directly with the owner, run the following command on the host and have the user sign in again.

```bash
docker compose exec api node tools/selfhost/grant-admin.mjs USER_ID EMAIL
```

Open **Server Admin → Host management** after signing in again. You can check running services, schedule or take a backup, restore a selected snapshot, roll back or upgrade. Restore and rollback discard subsequent changes. During maintenance Admin may disconnect temporarily. Refresh status after reconnection before retrying. The API verifies the signed session and current server-wide grant on each request. Church ownership alone cannot authorize these actions.

The installer enables a separate host service using a private Unix socket shared only with Caddy. No web container needs Docker access. To enable it on an existing installation, update the API, Admin, Caddyfile, Compose file and deploy scripts together, create `.control` as the Docker user before starting Compose, then run `./deploy/b1 manager`. Keep the installation directory private and use the same Docker account for all operations. Check `systemctl --user status 'b1-manager-*'` or omit `--user` for a root install. Use the configured public origin or localhost for browser management. The CLI works independently.

Configure optional integrations over HTTPS or from localhost. Existing secret values are never returned to the form. Replacing an integration writes its complete set of fields to the private host `.env` and restarts the API. Use the host file for values containing apostrophes, backslashes or non-ASCII characters. Keep credentials out of screenshots, logs, source control and support requests. “Configured” indicates saved settings, not a successful provider connection.

- **SMTP** uses the sender address, host, username, password and either port 587 with STARTTLS or 465 with TLS. Test registration with a mailbox you control before relying on delivery.
- **Pexels, YouTube and Vimeo** enable photo search, video metadata and channel imports. Local templates, manual uploads and manual sermon entry remain available without credentials.
- **OpenAI or OpenRouter** enables API features that use that provider. The most recently saved provider is selected. The hosted Ask service, site generation and chat widgets are excluded from the self-hosted UI. Bible lookup and Lessons retain their existing hosted services.
- **Web Push and reCAPTCHA** settings are optional. Configure matching client keys where required. A private key alone does not enable client support.

The image release workflow publishes SQLite bundles under `sqlite-<version>` and `sqlite-stable`. Use `./deploy/b1 install --version X.Y.Z` only after a matching SQLite release is available. Older `stable` images and existing MySQL volumes belong to the previous installation. Keep those deployments, scripts and backups intact until a separate migration is tested. The installer does not convert databases.

### Release operator checks

Run **Release SQLite self-host images** on the reviewed branch. Leave verification enabled for a dry run. To publish a numbered candidate, turn off both verification-only mode and promotion. Tests still run before publication. Use exact commit IDs for all three repositories. The build uses the commits checked out by the verification job.

Before changing the stable channel, check the main installer and run `./deploy/promote.sh X.Y.Z`. This read-only check compares the numbered release manifest to its image digests and checks amd64 and arm64 availability. Try the pinned version from a fresh machine and verify migration and recovery with a test backup. After approval, an operator authenticated to GitHub and GHCR can run `./deploy/promote.sh X.Y.Z --promote` to point stable at that same numbered release without rebuilding. This updates the three compatibility tags and finally the shared channel manifest. Check the public default installer once the new manifest is visible.

### Optional web clients

Add `--checkin`, `--transfer` or both to a source installation for separate B1Checkin and B1Transfer sites. See [client installation, DNS and upgrade instructions](deploy/optional-clients.md).

### Existing SQLite installations

After the first managed release is promoted, an owner of an older standard SQLite installation in `/opt/b1church` can run the following from Omarchy. Use `--ubuntu` on Ubuntu 24.04. Keep the original deployment and an independent backup until sign-in, uploads and services have been checked. This replaces deployment files and keeps the existing network binding. MySQL and custom Compose overlays require separate migration.

```bash
curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/main/deploy/install.sh | sudo bash -s -- --omarchy --migrate
```

A rollback to the pre-migration snapshot reinstates the old CLI and web proxy. Re-run migration to restore the new management features. Verify backup scheduling after any rollback.

Run `./deploy/b1 upgrade` in the original deployment folder. New release installations follow the stable channel by default. The command downloads the next bundle before downtime, closes public access, takes a snapshot, updates deployment files and waits for the API and both web apps to pass their container checks. On failure it attempts to restore the previous snapshot and release. If power or Docker fails during the upgrade, check `./deploy/b1 status` and use `./deploy/b1 rollback` if necessary. Keep previous images available. Use `./deploy/b1 upgrade stable` to resume tracking stable after pinning.

Older installations and source checkouts keep their existing workflow with manual rollback. Source builds rebuild the configured contexts. Older image installs keep the configured image version. Choose a new published bundle with `./deploy/b1 upgrade X.Y.Z`. Keep the same Compose project and volumes. The API upgrades the shared directory during startup, checks idle churches in the background and applies required changes before serving an older church. This includes release-defined index changes and explicit column conversions. Health checks can pass while background upgrades continue. A separate database command is unnecessary.

### Backups and recovery

For a second copy, mount an encrypted drive or private network share and create a dedicated directory owned by the Docker operator with mode 700. Run `sudo b1 backup-target /mnt/backup/churchapps`, then `sudo b1 backup`. The destination marker must be present on subsequent runs. If the destination disappears, the local copy stays available and the job reports failure. Run `sudo b1 backup-target off` to stop external copies. Manage retention on the destination separately. Host management warns about failed nightly jobs and schedules overdue by 36 hours.

Check a snapshot with `sudo b1 verify /absolute/path/to/snapshot`. Checksums detect damage. Only restore from trusted storage because snapshots contain executable deployment files, secrets and private records. A restore also reinstates passwords and session state from the snapshot. Reset any compromised credentials again before reopening public access.

For disaster recovery after release, on a new Omarchy server with empty Docker storage, mount the trusted managed snapshot and use its actual path. Keep the domain and firewall configuration consistent. This pulls the recorded images, restores the volumes and enables the host service and default nightly timer. Reapply any custom schedule or external destination. Verify login and inspect uploaded files before directing public traffic to the replacement server.

```bash
curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/main/deploy/install.sh | sudo bash -s -- --omarchy --recover /mnt/backup/churchapps/SNAPSHOT
```

The one-command installer enables a persistent systemd timer at **03:00 local time**. For existing installs, run `./deploy/b1 schedule` once. Change the time in Host management or run `./deploy/b1 schedule 02:30`. Check `systemctl --user list-timers 'b1-backup-*'` and enable `loginctl enable-linger "$USER"` to run while signed out. Root installs use the system timer without `--user`. The timer account needs Docker access without interactive elevation. If scheduling is unavailable the installer warns you. Schedule `/absolute/path/to/b1church/deploy/b1 nightly` with your host scheduler instead.

Nightly backups briefly stop the API while archiving. They keep the latest seven successful runs plus one per earlier week for four weeks under `backups/nightly/`. Manual and pre-upgrade snapshots are separate and retained until you remove them. Monitor available space. **Backups contain secrets in plaintext.** Use encrypted storage and keep encrypted copies off the server for disaster recovery.

- `./deploy/b1 backup` briefly stops the API. Each private `backups/<timestamp>-<id>/` directory contains shared and church databases, SQLite journals, uploads, JWT and encryption keys, configuration and checksums. Encrypt the entire directory before copying it off-host. Retain only the copies you need. Never publish it.
- `./deploy/b1 upgrade` takes a backup before switching releases. Pin a published bundle using `./deploy/b1 upgrade X.Y.Z`. For source builds, record your three source revisions and keep matching images or rebuild them before recovery.
- `./deploy/b1 restore backups/<timestamp>-<id>` **replaces all current API data, uploads, keys and configuration**. Use only trusted snapshots. On a fresh host, bring the deployment files, the backup and matching images. Use the same project name. Caddy obtains its own certificates. Verify login, church selection and uploads after recovery.
- `./deploy/b1 rollback` restores the newest completed manual or pre-upgrade snapshot and its recorded release. With source builds the local image tags must already point to the matching source versions. Never run `docker compose down -v` on a live installation.

For a disposable recovery drill after a source build, run `node deploy/sqlite-smoke.mjs` with Node 24 and Docker access. The test uses a temporary project and loopback port. Pass the source build's Compose project name as the first argument if it differs from `b1church`.

### Railway

Prefer managed hosting? Deploy the same stack with one click ([guide](https://support.churchapps.org/docs/developer/deployment/railway-template)):

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/b1-template)

## Get Involved

### 🤝 Help Support Us

The only reason this program is free is because of the generous support from users. If you want to support us to keep this free, please head over to [ChurchApps](https://churchapps.org/partner) or [sponsor us on GitHub](https://github.com/sponsors/ChurchApps/). Thank you so much!

### 🏘️ Join the Community

We have a great community for end-users on [Facebook](https://www.facebook.com/churchapps.org). It's a good way to ask questions, get tips and follow new updates. Come join us!

### ⚠️ Report an Issue

If you discover an issue or have a feature request, simply submit it to our [issues log](https://github.com/ChurchApps/ChurchAppsSupport/issues). Don't be shy, that's how the program gets better.

### 💬 Join us on Slack

If you would like to contribute in any way, head over to our [Slack Channel](https://join.slack.com/t/livechurchsolutions/shared_invite/zt-i88etpo5-ZZhYsQwQLVclW12DKtVflg) and introduce yourself. We'd love to hear from you.

### 🏗️ Start Coding

If you'd like to set up the project locally, see our [development guide](https://churchapps.org/dev). The short version is:

1. Copy `dotenv.sample.txt` to `.env` and updated it to point to the appropriate API urls.
2. Install the dependencies with: `npm install`
3. Run `npm run postinstall` to get language files
4. run `npm start` to launch the project.

### ⚙️ Payment Gateway Setup

To accept online donations you must first register for developer credentials with one of the supported payment providers:

- **Stripe**: Visit https://dashboard.stripe.com/register (or sign in at https://dashboard.stripe.com/login), then navigate to **Developers → API keys** to copy your Publishable Key and Secret Key for both test and live modes.
- **PayPal**: Go to https://developer.paypal.com/, log in or create an account, then under **My Apps & Credentials** create a new application to obtain your Sandbox and Live Client ID and Secret.
- **KingdomFunding**: Kingdom Funding is a payment processing option built with Christian values in mind! To get started:
  1. Visit the Kingdom Funding signup page (https://kingdomfundinginternational.com/churches/apply?sponsor=b1) and fill out the application form.
  2. Kingdom Funding will walk you through the account onboarding process, including identity verification and bank account setup.
  3. Once your account is approved, you will receive your API Source Key (private key) and Tokenization Key (public key) from the merchant portal.
  4. In B1Admin, go to **Settings → Giving Settings**, select **Kingdom Funding** as the provider, paste in your Public Key (Tokenization Key) and Private Key (API Source Key), and save.
  5. **Configure the webhook URL in your Kingdom Funding (NMI) merchant portal** so the system gets notified about transaction state changes (recurring charges, ACH settlements, returns):
     - URL: `https://api.churchapps.org/giving/donate/webhook/kingdomfunding?churchId={YOUR_CHURCH_ID}` (replace `{YOUR_CHURCH_ID}` with the church ID from B1Admin — the exact URL is also shown with a copy button in Giving Settings when Kingdom Funding is selected)
     - Kingdom Funding does not generate a signing key for you: choose your own secret, enter it on the webhook endpoint in the merchant portal, and paste the same value into the **Webhook Key** field in B1Admin's Giving Settings. Both sides must match — webhooks are rejected if the key is missing or wrong.
     - Subscribe at minimum to: `transaction.sale.success`, `transaction.auth.success`, the refund events, and the ACH `check.*` status events (e.g. `check.status.settled`, `check.status.returned`).

After obtaining your tokens, open **Settings → Giving Settings** in B1Admin, select the provider, paste in your Public and Private keys, and toggle "Pay Fees" as desired. Finally, configure your fee parameters in **Fee Options**.

[![B1Admin Dev Setup](https://img.youtube.com/vi/5zsEJEp6yMw/0.jpg)](https://www.youtube.com/watch?v=5zsEJEp6yMw)
