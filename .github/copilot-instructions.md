# Copilot agent instructions

This repo is a **reusable harness for testing GitHub APIs with a GitHub App
installation token**, owned by @timrogers. It is deliberately small — it
exists so Tim can quickly mint tokens for ad-hoc API testing and so future
Copilot sessions have a stable place to extend that testing.

## Repo shape

- `src/mint-jwt.js` — prints an app JWT (≈9 min lifetime, RS256-signed with
  the app private key). Used for app-level endpoints (`/app`,
  `/app/installations`, etc).
- `src/mint-token.js` — exchanges the JWT for a 1-hour installation access
  token via `POST /app/installations/{id}/access_tokens`. Pass `--json` to
  get the full response body.
- `src/load-config.js` — shared config loader. Reads `GITHUB_APP_ID`,
  `GITHUB_APP_INSTALLATION_ID`, and the private key from `.env`. The key
  comes from **either** `GITHUB_APP_PRIVATE_KEY_OP_REF` (a 1Password secret
  reference like `op://Private/GitHub App Testing/private key`, fetched via
  `op read` — preferred) **or** `GITHUB_APP_PRIVATE_KEY_PATH` (a local
  `.pem` file, defaults to `./private-key.pem`). 1Password takes precedence
  if both are set.
- `.env.example` — documents required env vars.
- `README.md` — full setup instructions including how to create the GitHub
  App in the UI and discover the installation ID.

The app is installed on **`timrogers/iata-code-decoder-api`** (a public repo
on Tim's personal account). Tim's local `.env` and `private-key.pem` are
gitignored and live only on his machine.

## How Tim uses it

The intended flow is:

```bash
TOKEN=$(npm run --silent token)
curl -H "Authorization: token $TOKEN" https://api.github.com/...
# or
gh api /... -H "Authorization: token $TOKEN"
```

i.e. **this repo only mints tokens** — Tim makes the actual API calls
interactively with `gh api`, `curl`, or HTTPie. Don't add wrapper CLIs for
specific endpoints unless he explicitly asks.

## Working in this repo

- Stack: plain Node.js (ESM, `"type": "module"`), no TypeScript, no build
  step. Dependencies kept minimal: `jsonwebtoken` and `dotenv`. The 1Password
  integration shells out to the `op` CLI — don't pull in an SDK for it.
- Don't introduce Octokit or other heavy abstractions for the token-minting
  path — the value is that it's auditable and dependency-light.
- If Tim asks to test a specific API, prefer suggesting the `gh api` /
  `curl` invocation rather than writing a one-off script, unless he asks for
  a script to be saved.
- If new reusable helpers are warranted (e.g. a GraphQL helper, a script to
  list installations, a webhook receiver), add them under `src/` with the
  same conventions: ESM, top-level await is fine, share config via
  `load-config.js`.
- Never log, commit, or echo the contents of `private-key.pem` or any minted
  token. Don't add tokens to commit messages, PR descriptions, etc.

## Useful first commands when returning to this repo

```bash
# Confirm config loads and a JWT can be minted
npm run --silent jwt | head -c 40 && echo …

# Confirm the installation token endpoint is reachable
npm run --silent token -- --json | jq '{expires_at, permissions, repository_selection}'

# Confirm the token actually works against the target repo
TOKEN=$(npm run --silent token)
curl -s -H "Authorization: token $TOKEN" \
     https://api.github.com/repos/timrogers/iata-code-decoder-api \
   | jq '{name, permissions: .permissions, private}'
```
