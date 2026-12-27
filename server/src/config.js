import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(SERVER_ROOT, '..');

// Load .env from project root or server/
dotenv.config({ path: path.join(WORKSPACE_ROOT, '.env') });
dotenv.config({ path: path.join(SERVER_ROOT, '.env'), override: false });

const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';

// In development only, auto-provision local secrets into server/.env so
// AES-encrypted photos and PII remain decryptable across server restarts.
const DEV_ENV_PATH = path.join(SERVER_ROOT, '.env');
let jwtSecret = process.env.JWT_SECRET?.trim();
let storageKeyHex = process.env.STORAGE_ENCRYPTION_KEY?.trim();

if (!IS_PROD && (!jwtSecret || !storageKeyHex)) {
  const generatedJwt = jwtSecret || crypto.randomBytes(48).toString('hex');
  const generatedStorage =
    storageKeyHex && /^[0-9a-fA-F]{64}$/.test(storageKeyHex)
      ? storageKeyHex
      : crypto.randomBytes(32).toString('hex');

  const lines = [];
  if (fs.existsSync(DEV_ENV_PATH)) {
    const existing = fs.readFileSync(DEV_ENV_PATH, 'utf8').split(/\r?\n/);
    for (const line of existing) {
      if (!line.startsWith('JWT_SECRET=') && !line.startsWith('STORAGE_ENCRYPTION_KEY=')) {
        lines.push(line);
      }
    }
  }
  lines.push(`JWT_SECRET=${generatedJwt}`);
  lines.push(`STORAGE_ENCRYPTION_KEY=${generatedStorage}`);
  fs.writeFileSync(DEV_ENV_PATH, lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n') + '\n', {
    mode: 0o600,
  });

  jwtSecret = generatedJwt;
  storageKeyHex = generatedStorage;
}

if (IS_PROD) {
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('Production startup aborted: JWT_SECRET must be set (>= 32 chars).');
  }
  if (!storageKeyHex || !/^[0-9a-fA-F]{64}$/.test(storageKeyHex)) {
    throw new Error('Production startup aborted: STORAGE_ENCRYPTION_KEY must be a 64-char hex string (32 bytes).');
  }
}

export const config = {
  env: NODE_ENV,
  isProd: IS_PROD,
  port: Number(process.env.PORT || 4000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  trustProxy: process.env.TRUST_PROXY === 'true',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  cookieName: 'fmf_session',
  storageKey: Buffer.from(storageKeyHex, 'hex'),
  databasePath: path.resolve(SERVER_ROOT, process.env.DATABASE_PATH || './data/findmyfamily.sqlite'),
  privateStorageDir: path.resolve(SERVER_ROOT, process.env.PRIVATE_STORAGE_DIR || './private_storage'),
  googleMapsServerKey: process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim() || '',
  googleMapsClientConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()),
  externalAiEndpoint: process.env.EXTERNAL_AI_ENDPOINT?.trim() || '',
  externalAiApiKey: process.env.EXTERNAL_AI_API_KEY?.trim() || '',
  smtp: {
    host: process.env.SMTP_HOST?.trim() || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER?.trim() || '',
    pass: process.env.SMTP_PASS?.trim() || '',
    from: process.env.SMTP_FROM?.trim() || 'FindMyFamily Help Desk <no-reply@example.org>',
  },
  enableDemoSeed: process.env.ENABLE_DEMO_SEED !== 'false',
  serverRoot: SERVER_ROOT,
  workspaceRoot: WORKSPACE_ROOT,
};

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
fs.mkdirSync(path.join(config.privateStorageDir, 'photos'), { recursive: true });
