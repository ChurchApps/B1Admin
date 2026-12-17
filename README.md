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

For a **new installation**, run this command in an empty directory with Docker Compose v2.24.4 or newer.

```bash
curl -fsSL https://raw.githubusercontent.com/ChurchApps/B1Admin/main/deploy/install.sh | bash
cd b1church
```

By default this builds all three images from GitHub source. From an existing B1Admin source checkout, run `./deploy/b1 install --build` instead. To build three sibling checkouts, set `API_CONTEXT=../Api` and `B1APP_CONTEXT=../B1App` before the command and save these settings in the generated `.env` before future upgrades. Use the same Docker project name for all commands.

Open http://localhost/admin and register a church. The website runs at `/`, the dashboard at `/admin/` and the API at `/api/`. The first church uses `church` by default. To display another church, set `DEFAULT_CHURCH_SLUG` in `.env` to its subdomain and run `docker compose up -d --no-build`. For a public domain, add `--domain church.example.org` at installation. Caddy binds to loopback for localhost installs. Public domain installs open ports 80 and 443 on all IPv4 interfaces for HTTPS. Keep new installations behind a firewall while setting up access and mail. With email disabled, signup returns a one-time login credential without proving mailbox ownership.

The first user owns their church. For server-level access, verify the user's ID and email directly with them, run the following command on the host and have the user sign in again.

```bash
docker compose exec api node tools/selfhost/grant-admin.mjs USER_ID EMAIL
```

The image release workflow publishes SQLite bundles under `sqlite-<version>` and `sqlite-stable`. Use `./deploy/b1 install --version X.Y.Z` only after a matching SQLite release is available. Older `stable` images and existing MySQL volumes belong to the previous installation. Keep those deployments, scripts and backups intact until a separate migration is tested. The installer does not convert databases.

### Optional web clients

Add `--checkin`, `--transfer` or both to a source installation for separate B1Checkin and B1Transfer sites. See [client installation, DNS and upgrade instructions](deploy/optional-clients.md).

### Existing SQLite installations

Use `./deploy/b1 upgrade` in the original deployment folder. This installs the latest source for source builds and the configured image version for published bundles. Choose a new published bundle with `./deploy/b1 upgrade X.Y.Z`. Keep the same Compose project and volumes. The API upgrades the shared directory during startup, checks idle churches in the background and applies required changes before serving an older church. This includes release-defined index changes and explicit column conversions. Health checks can pass while background upgrades continue. A separate database command is unnecessary.

### Backups and recovery

- `./deploy/b1 backup` briefly stops the API. Each private `backups/<timestamp>-<id>/` directory contains shared and church databases, SQLite journals, uploads, JWT and encryption keys, configuration and checksums. Encrypt the entire directory before copying it off-host. Retain only the copies you need. Never publish it.
- `./deploy/b1 upgrade` backs up before pulling or building the next release. Pin a published bundle using `./deploy/b1 upgrade X.Y.Z`. For source builds, record your three source revisions and keep matching images or rebuild them before recovery.
- `./deploy/b1 restore backups/<timestamp>-<id>` **replaces all current API data, uploads, keys and configuration**. Use only trusted snapshots. On a fresh host, bring the deployment files, the backup and matching images. Use the same project name. Caddy obtains its own certificates. Verify login, church selection and uploads after recovery.
- `./deploy/b1 rollback` restores the newest completed snapshot and its recorded release. With source builds the local image tags must already point to the matching source versions. Never run `docker compose down -v` on a live installation.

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
