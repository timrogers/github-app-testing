import jwt from 'jsonwebtoken';
import { loadConfig } from './load-config.js';

// Mints an installation access token (valid for 1 hour) for the configured installation.
// The token can be used as a bearer token against the GitHub REST/GraphQL API.
//
// Usage:
//   npm run --silent token
//   TOKEN=$(npm run --silent token)
//   curl -H "Authorization: token $TOKEN" -H "Accept: application/vnd.github+json" \
//        https://api.github.com/repos/timrogers/iata-code-decoder-api
//
// Pass --json to get the full response (token, expires_at, permissions, repository_selection).

const { appId, privateKey, installationId } = loadConfig({ requireInstallationId: true });

const now = Math.floor(Date.now() / 1000);
const appJwt = jwt.sign(
  { iat: now - 60, exp: now + 9 * 60, iss: appId },
  privateKey,
  { algorithm: 'RS256' },
);

const res = await fetch(
  `https://api.github.com/app/installations/${installationId}/access_tokens`,
  {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${appJwt}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'github-app-testing',
    },
  },
);

if (!res.ok) {
  const body = await res.text();
  console.error(`Failed to mint installation token: ${res.status} ${res.statusText}`);
  console.error(body);
  process.exit(1);
}

const data = await res.json();

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify(data, null, 2));
} else {
  process.stdout.write(data.token);
}
if (process.stdout.isTTY) process.stdout.write('\n');
