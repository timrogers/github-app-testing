# github-app-testing

A small reusable harness for testing GitHub APIs with a GitHub App installation
access token. The repo intentionally stays minimal — it just gives you a
reliable way to mint tokens; you make API calls with `gh api`, `curl`, or
whatever you like.

## What's in here

- `src/mint-jwt.js` — prints a short-lived (≈9 min) app JWT, used for
  app-level endpoints (`/app`, `/app/installations`, etc).
- `src/mint-token.js` — exchanges that JWT for a 1-hour **installation access
  token** scoped to the configured installation. Use this token as a bearer
  token for repo-level API calls.
- `.env.example` — the three pieces of config you need.

## One-time setup

### 1. Create the GitHub App

GitHub Apps must be created in the UI (or via the manifest flow). The simplest
path:

1. Go to <https://github.com/settings/apps/new>.
2. **GitHub App name**: anything unique, e.g. `timrogers-api-testing`.
3. **Homepage URL**: `https://github.com/timrogers/github-app-testing`.
4. **Webhook**: untick **Active** (we don't need webhooks for API testing).
5. **Permissions**: pick what you want to test. Sensible starter set:
   - Repository → Contents: Read & write
   - Repository → Issues: Read & write
   - Repository → Metadata: Read (mandatory)
   - Repository → Pull requests: Read & write
6. **Where can this GitHub App be installed?** → Only on this account.
7. Click **Create GitHub App**.
8. On the app page, scroll to **Private keys** → **Generate a private key**.
   A `.pem` file will download. You have two options for storing it:
   - **Recommended:** paste the file contents into a 1Password item (e.g.
     `Private` vault → item `GitHub App Testing` → field `private key`),
     then delete the local `.pem`. You'll reference it as
     `op://Private/GitHub App Testing/private key`.
   - Or just move it into this repo as `private-key.pem` (gitignored).
9. Note the numeric **App ID** at the top of the page.

### 2. Install the app on the target repo

1. From the app page, click **Install App** in the sidebar.
2. Install on the **timrogers** account, **Only select repositories** →
   `iata-code-decoder-api`.
3. After installing, the URL will look like
   `https://github.com/settings/installations/<INSTALLATION_ID>` — grab that
   number.

   Or discover it programmatically:
   ```bash
   cp .env.example .env   # fill in GITHUB_APP_ID, leave installation id blank
   JWT=$(npm run --silent jwt)
   curl -s -H "Authorization: Bearer $JWT" \
        -H "Accept: application/vnd.github+json" \
        https://api.github.com/app/installations \
     | jq '.[] | {id, account: .account.login, repository_selection}'
   ```

### 3. Configure `.env`

```bash
cp .env.example .env
# edit .env and set GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID
# and EITHER GITHUB_APP_PRIVATE_KEY_OP_REF (1Password, recommended)
# OR GITHUB_APP_PRIVATE_KEY_PATH (local .pem file).
```

The 1Password option requires the [`op` CLI](https://developer.1password.com/docs/cli/)
to be installed and signed in (`op signin`). The reference format is
`op://<Vault>/<Item>/<field>`, e.g.
`op://Private/GitHub App Testing/private key`. The key is fetched fresh each
time a script runs — nothing is cached on disk.

## Usage

```bash
npm install

# Get an app JWT (for app-level endpoints)
npm run --silent jwt

# Get an installation access token (for repo-level calls)
TOKEN=$(npm run --silent token)

# Use it however you like:
curl -s -H "Authorization: token $TOKEN" \
     -H "Accept: application/vnd.github+json" \
     https://api.github.com/repos/timrogers/iata-code-decoder-api | jq .name

gh api /repos/timrogers/iata-code-decoder-api/issues \
   -H "Authorization: token $TOKEN"

# Inspect the full token response (expires_at, permissions, repos)
npm run --silent token -- --json | jq .
```

Installation tokens expire after one hour — just re-run `npm run token` when
you need a fresh one.

## Notes

- Never commit `.env` or `*.pem` (both are gitignored).
- The JWT is signed locally; only the installation token round-trips to GitHub.
- For GraphQL, use the same installation token: `Authorization: bearer $TOKEN`
  against `https://api.github.com/graphql`.
