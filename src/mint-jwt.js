import jwt from 'jsonwebtoken';
import { loadConfig } from './load-config.js';

// Mints a short-lived JWT (max 10 minutes) signed with the app's private key.
// Use this to call app-level endpoints like GET /app or GET /app/installations.
//
// Usage:
//   npm run --silent jwt
//   JWT=$(npm run --silent jwt)
//   curl -H "Authorization: Bearer $JWT" -H "Accept: application/vnd.github+json" https://api.github.com/app

const { appId, privateKey } = loadConfig();

const now = Math.floor(Date.now() / 1000);
const token = jwt.sign(
  {
    // Issued 60s in the past to allow for clock drift, expires in 9 minutes.
    iat: now - 60,
    exp: now + 9 * 60,
    iss: appId,
  },
  privateKey,
  { algorithm: 'RS256' },
);

process.stdout.write(token);
if (process.stdout.isTTY) process.stdout.write('\n');
