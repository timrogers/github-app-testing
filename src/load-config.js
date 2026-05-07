import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import 'dotenv/config';

// jsonwebtoken (and OpenSSL) need a PKCS#1 or PKCS#8 PEM. 1Password's SSH Key
// item type only exports OpenSSH-format private keys, so we transparently
// convert those to PKCS#8 in memory.
function normalisePrivateKey(raw, source) {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith('-----BEGIN OPENSSH PRIVATE KEY-----')) {
    try {
      const keyObj = crypto.createPrivateKey(raw);
      return keyObj.export({ format: 'pem', type: 'pkcs8' });
    } catch (err) {
      throw new Error(
        `Failed to convert OpenSSH-format private key from ${source} to PKCS#8: ${err.message}`,
      );
    }
  }
  return raw;
}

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
    let raw;
    try {
      raw = execFileSync('op', ['read', opRef], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      const stderr = err.stderr ? err.stderr.toString().trim() : '';
      throw new Error(
        `Failed to read private key from 1Password (${opRef}). ` +
          `Make sure the 'op' CLI is installed and you're signed in (\`op signin\`).` +
          (stderr ? `\n1Password CLI said: ${stderr}` : ''),
      );
    }
    return normalisePrivateKey(raw, '1Password');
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
  return normalisePrivateKey(fs.readFileSync(resolvedKeyPath, 'utf8'), resolvedKeyPath);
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
