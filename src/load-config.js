import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import 'dotenv/config';

function loadPrivateKey() {
  const opRef = process.env.GITHUB_APP_PRIVATE_KEY_OP_REF;
  const explicitPath = process.env.GITHUB_APP_PRIVATE_KEY_PATH;

  // Prefer 1Password if a secret reference is configured.
  if (opRef) {
    if (!opRef.startsWith('op://')) {
      throw new Error(
        `GITHUB_APP_PRIVATE_KEY_OP_REF must be a 1Password secret reference (op://Vault/Item/field), got: ${opRef}`,
      );
    }
    try {
      const key = execFileSync('op', ['read', opRef], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      // op read may add a trailing newline; jsonwebtoken doesn't mind, but trim
      // for cleanliness and to keep error messages tidy.
      return key.trimEnd() + '\n';
    } catch (err) {
      const stderr = err.stderr ? err.stderr.toString().trim() : '';
      throw new Error(
        `Failed to read private key from 1Password (${opRef}). ` +
          `Make sure the 'op' CLI is installed and you're signed in (\`op signin\`).` +
          (stderr ? `\n1Password CLI said: ${stderr}` : ''),
      );
    }
  }

  const keyPath = explicitPath || './private-key.pem';
  const resolvedKeyPath = path.resolve(keyPath);
  if (!fs.existsSync(resolvedKeyPath)) {
    throw new Error(
      `Private key not found at ${resolvedKeyPath}. Either set GITHUB_APP_PRIVATE_KEY_OP_REF ` +
        `to a 1Password secret reference (op://Vault/Item/field), or download the .pem ` +
        `from your app settings page and set GITHUB_APP_PRIVATE_KEY_PATH.`,
    );
  }
  return fs.readFileSync(resolvedKeyPath, 'utf8');
}

export function loadConfig({ requireInstallationId = false } = {}) {
  const appId = process.env.GITHUB_APP_ID;
  const installationId = process.env.GITHUB_APP_INSTALLATION_ID;

  if (!appId) {
    throw new Error('GITHUB_APP_ID is not set. Copy .env.example to .env and fill it in.');
  }

  const privateKey = loadPrivateKey();

  if (requireInstallationId && !installationId) {
    throw new Error(
      'GITHUB_APP_INSTALLATION_ID is not set. Run `npm run jwt` and then call GET /app/installations to find it.',
    );
  }

  return { appId, privateKey, installationId };
}
