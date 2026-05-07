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

## Known platform restrictions discovered while testing

Save Tim re-discovering these:

- **GitHub Apps cannot assign Copilot** (`copilot-swe-agent[bot]`) to issues
  or PRs. The REST `POST /repos/{o}/{r}/issues/{n}/assignees` endpoint
  returns `403 Forbidden` for installation tokens, and the GraphQL
  `replaceActorsForAssignable` mutation returns
  `FORBIDDEN: "Could not assign agent: target repository is not writable"`.
  Newer review-lab builds give the explicit message
  *"Assigning agents is not supported with GitHub App installation tokens.
  Use a user token (personal access token or OAuth token) instead."* This
  is a deliberate platform restriction; don't waste time hunting for a
  permission to grant.
- **REST `POST /assignees` is liar-friendly.** It returns `201 Created`
  even when it silently drops unknown/unassignable users. Always read back
  the issue and check the `assignees` array to confirm.
- **Bot logins on REST need the `[bot]` suffix.** `copilot-swe-agent` (no
  suffix) silently no-ops; `copilot-swe-agent[bot]` works (when the caller
  is allowed to assign at all). Note that the same bot's `login` in API
  responses is just `Copilot` — three different strings for one identity.
- **`GET /repos/{o}/{r}/assignees/copilot-swe-agent` returns 404**, so the
  "is this user assignable?" precheck endpoint isn't reliable for Copilot.
- For GraphQL, the bot's node ID is discovered via
  `repository.suggestedActors(capabilities: [CAN_BE_ASSIGNED])` (returns
  `BOT_kgDOC9w8XQ` for `copilot-swe-agent` on dotcom).

## Working with the GitHub review-lab

Review-lab hostnames look like `https://<branch>.review-lab.github.com` and
share dotcom's database. They're useful for testing unreleased GitHub
behaviour (e.g. friendlier API error messages, new endpoints).

Quirks Tim has hit:

- **API base URL is `<host>/api/v3`**, GHES-style. There is no `api.<host>`
  subdomain — the TLS cert is `*.review-lab.github.com` (single-level
  wildcard) and won't cover an extra label.
- **Every non-employee-style request needs a `staffonly` cookie.** App JWTs
  and installation tokens don't carry employee identity, so they 401 on
  review-lab unless accompanied by the cookie. User tokens work without
  it because review-lab also recognises Tim as an employee directly.

  Capture-then-reuse pattern:
  ```bash
  JAR=/tmp/reviewlab-jar.txt
  HOST=https://<branch>.review-lab.github.com

  # 1. Capture the staffonly cookie via any user-token request
  curl -sS -c $JAR -H "Authorization: token $GITHUB_TOKEN" $HOST/api/v3/user > /dev/null

  # 2a. For REST: -b $JAR works fine
  JWT=$(npm run --silent jwt)              # mint with the review-lab App ID
  curl -sS -b $JAR -H "Authorization: Bearer $JWT" $HOST/api/v3/app

  # 2b. For GraphQL ($HOST/api/graphql): -b $JAR is silently dropped (curl's
  #     cookie matching has trouble with the leading-dot domain on this
  #     endpoint). Pass the cookie via an explicit header instead:
  COOKIE=$(awk '$6=="staffonly"{print $6"="$7}' $JAR)
  curl -sS -H "Authorization: Bearer $TOKEN" -H "Cookie: $COOKIE" \
       -H "Content-Type: application/json" \
       $HOST/api/graphql -d '{"query":"{ viewer { login } }"}'
  ```

  Symptom if you get this wrong: a 401 "Must authenticate to access this
  API" on `/api/graphql` even though the same token works on REST in the
  same shell. It's a curl quirk, not a platform restriction.
- **Private keys aren't shared between dotcom and review-lab even though
  the DB is.** A PK generated on the dotcom App settings page won't
  authenticate against review-lab. Tim has a separate review-lab PK on disk
  (saved to `~/Downloads/timrogers-github-app-testing.<date>.private-key.pem`
  variants); for a stable workflow, store the review-lab PK in 1Password
  too and switch between configs by overriding env vars at the call site
  rather than maintaining two `.env` files.
- **The App ID is the same on both** (`3631320` for
  `timrogers-github-app-testing`) but the **installation ID differs**:
  dotcom uses one, review-lab uses `130250361`. Discover with
  `GET /app/installations` (with cookie + JWT).

