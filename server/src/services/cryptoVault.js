import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const ALGO = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/**
 * Encrypts a UTF-8 string using AES-256-GCM.
 * Returns a versioned compact string: v1:<ivHex>:<tagHex>:<cipherHex>
 */
export function encryptText(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') return null;
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGO, config.storageKey, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a versioned AES-256-GCM string produced by encryptText.
 */
export function decryptText(payload) {
  if (!payload) return null;
  if (!String(payload).startsWith('v1:')) {
    return null;
  }
  const parts = String(payload).split(':');
  if (parts.length !== 4) return null;
  const [, ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const data = Buffer.from(dataHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGO, config.storageKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/**
 * Encrypts a binary buffer (such as sanitized JPEG/WebP photos) with AES-256-GCM.
 * Wire layout: [12-byte IV][16-byte AuthTag][Ciphertext]
 */
export function encryptBuffer(buffer) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGO, config.storageKey, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]);
}

export function decryptBuffer(encryptedBuffer) {
  const iv = encryptedBuffer.subarray(0, IV_LENGTH);
  const tag = encryptedBuffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = encryptedBuffer.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = crypto.createDecipheriv(ALGO, config.storageKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function safeResolveStoragePath(storageKey) {
  // Strictly prevent path traversal attacks
  if (!/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
    throw new Error('Invalid storage key format');
  }
  const photosDir = path.join(config.privateStorageDir, 'photos');
  const resolved = path.resolve(photosDir, storageKey);
  if (!resolved.startsWith(photosDir + path.sep)) {
    throw new Error('Path traversal rejected');
  }
  return resolved;
}

export function saveEncryptedFile(storageKey, buffer) {
  const target = safeResolveStoragePath(storageKey);
  const encrypted = encryptBuffer(buffer);
  fs.writeFileSync(target, encrypted, { mode: 0o600 });
}

export function readEncryptedFile(storageKey) {
  const target = safeResolveStoragePath(storageKey);
  if (!fs.existsSync(target)) return null;
  const raw = fs.readFileSync(target);
  return decryptBuffer(raw);
}

export function deleteEncryptedFile(storageKey) {
  if (!storageKey) return;
  try {
    const target = safeResolveStoragePath(storageKey);
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // ignore missing or already-removed files
  }
}

export function maskPhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `${'•'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskName(name) {
  if (!name) return 'Protected Record';
  const parts = String(name).trim().split(/\s+/);
  return parts
    .map((p) => (p.length <= 1 ? p : `${p[0]}${'•'.repeat(Math.min(4, p.length - 1))}`))
    .join(' ');
}
