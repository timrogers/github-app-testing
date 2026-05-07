import fs from 'node:fs';
import path from 'node:path';
import 'dotenv/config';

export function loadConfig({ requireInstallationId = false } = {}) {
  const appId = process.env.GITHUB_APP_ID;
  const keyPath = process.env.GITHUB_APP_PRIVATE_KEY_PATH || './private-key.pem';
  const installationId = process.env.GITHUB_APP_INSTALLATION_ID;

  if (!appId) {
    throw new Error('GITHUB_APP_ID is not set. Copy .env.example to .env and fill it in.');
  }

  const resolvedKeyPath = path.resolve(keyPath);
  if (!fs.existsSync(resolvedKeyPath)) {
    throw new Error(
      `Private key not found at ${resolvedKeyPath}. Download the .pem from your app settings page and set GITHUB_APP_PRIVATE_KEY_PATH.`,
    );
  }

  const privateKey = fs.readFileSync(resolvedKeyPath, 'utf8');

  if (requireInstallationId && !installationId) {
    throw new Error(
      'GITHUB_APP_INSTALLATION_ID is not set. Run `npm run jwt` and then call GET /app/installations to find it.',
    );
  }

  return { appId, privateKey, installationId };
}
