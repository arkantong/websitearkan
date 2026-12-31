import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_LINKS,
  DEFAULT_PROFILE,
} from '../src/data/seedData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const SESSIONS_PATH = path.join(DATA_DIR, 'sessions.json');

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDataDir();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, keyBuf.length);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function generateId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

export function normalizeUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^(https?:\/\/|mailto:)/i.test(value)) {
    return value;
  }
  return `https://${value}`;
}

export function isValidUrl(raw) {
  const normalized = normalizeUrl(raw);
  if (!normalized) return false;
  if (normalized.startsWith('mailto:')) {
    return normalized.length > 7 && normalized.includes('@');
  }
  try {
    const parsed = new URL(normalized);
    return ['http:', 'https:'].includes(parsed.protocol) && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

function createInitialStore() {
  const adminUsername = (process.env.ADMIN_USERNAME || '').trim();
  const adminPassword = process.env.ADMIN_PASSWORD || '';

  return {
    version: 1,
    admin: adminUsername && adminPassword
      ? {
          username: adminUsername,
          passwordHash: hashPassword(adminPassword),
          updatedAt: Date.now(),
        }
      : {
          username: '',
          passwordHash: '',
          updatedAt: Date.now(),
        },
    profile: structuredClone(DEFAULT_PROFILE),
    categories: structuredClone(DEFAULT_CATEGORIES),
    links: structuredClone(DEFAULT_LINKS),
  };
}

export function loadStore() {
  ensureDataDir();
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialStore();
    writeJsonAtomic(STORE_PATH, initial);
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || !parsed.admin) {
      throw new Error('Invalid store structure');
    }
    return parsed;
  } catch {
    const initial = createInitialStore();
    writeJsonAtomic(STORE_PATH, initial);
    return initial;
  }
}

export function saveStore(store) {
  writeJsonAtomic(STORE_PATH, store);
}

export function getPublicDirectory(store) {
  return {
    profile: store.profile,
    categories: store.categories,
    links: store.links,
  };
}

function loadSessions() {
  ensureDataDir();
  if (!fs.existsSync(SESSIONS_PATH)) {
    return {};
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(SESSIONS_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSessions(sessions) {
  writeJsonAtomic(SESSIONS_PATH, sessions);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function createSession(username) {
  const sessions = loadSessions();
  const now = Date.now();
  // Prune expired sessions
  for (const [key, sess] of Object.entries(sessions)) {
    if (!sess || sess.expiresAt <= now) {
      delete sessions[key];
    }
  }
  const token = crypto.randomBytes(32).toString('hex');
  const tokenKey = hashToken(token);
  sessions[tokenKey] = {
    username,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  saveSessions(sessions);
  return token;
}

export function getSession(token) {
  if (!token) return null;
  const sessions = loadSessions();
  const tokenKey = hashToken(token);
  const sess = sessions[tokenKey];
  if (!sess) return null;
  if (sess.expiresAt <= Date.now()) {
    delete sessions[tokenKey];
    saveSessions(sessions);
    return null;
  }
  return sess;
}

export function destroySession(token) {
  if (!token) return;
  const sessions = loadSessions();
  const tokenKey = hashToken(token);
  if (tokenKey in sessions) {
    delete sessions[tokenKey];
    saveSessions(sessions);
  }
}

export function destroyAllSessions() {
  saveSessions({});
}

export function resetDirectoryData(store) {
  store.profile = structuredClone(DEFAULT_PROFILE);
  store.categories = structuredClone(DEFAULT_CATEGORIES);
  store.links = structuredClone(DEFAULT_LINKS);
  saveStore(store);
  return store;
}
