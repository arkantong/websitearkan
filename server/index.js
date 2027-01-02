import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { findOgImage } from './ogImage.js';
import {
  SESSION_TTL_MS,
  createSession,
  destroyAllSessions,
  destroySession,
  generateId,
  getPublicDirectory,
  getSession,
  hashPassword,
  isValidUrl,
  loadStore,
  normalizeUrl,
  resetDirectoryData,
  saveStore,
  verifyPassword,
} from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT) || 3001;
const COOKIE_NAME = 'arkan_session';
const IS_PROD = process.env.NODE_ENV === 'production';

// Initialize store on boot so default admin & seed data exist immediately
loadStore();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Basic cookie parser (zero external dependency)
function parseCookies(req) {
  const header = req.headers.cookie;
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function setSessionCookie(res, token) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (IS_PROD) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (IS_PROD) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getAuthenticatedSession(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  return { token, session: getSession(token) };
}

function requireAuth(req, res, next) {
  const { session } = getAuthenticatedSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Silakan login sebagai admin terlebih dahulu.' });
  }
  req.adminUser = session.username;
  next();
}

// Simple in-memory rate limit for login attempts
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now > record.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return true;
  }
  if (record.count >= LOGIN_MAX_ATTEMPTS) return false;
  record.count += 1;
  return true;
}

function clearLoginRateLimit(ip) {
  loginAttempts.delete(ip);
}

// =========================================================
// Public Endpoints (Read-Only Directory + Click Counter)
// =========================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/directory', (_req, res) => {
  const store = loadStore();
  res.json(getPublicDirectory(store));
});

app.get('/api/links/:id/image', async (req, res) => {
  const link = loadStore().links.find((l) => l.id === req.params.id);
  const image = link && (await findOgImage(link.url));
  if (!image) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=3600').redirect(image);
});

app.post('/api/links/:id/click', (req, res) => {
  const store = loadStore();
  const link = store.links.find((l) => l.id === req.params.id);
  if (!link) {
    return res.status(404).json({ error: 'Link tidak ditemukan.' });
  }
  link.clicks = (Number(link.clicks) || 0) + 1;
  saveStore(store);
  res.json({ id: link.id, clicks: link.clicks });
});

// =========================================================
// Authentication Endpoints
// =========================================================
app.get('/api/auth/me', (req, res) => {
  const { session } = getAuthenticatedSession(req);
  if (!session) {
    return res.json({ authenticated: false, user: null });
  }
  res.json({ authenticated: true, user: { username: session.username } });
});

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkLoginRateLimit(ip)) {
    return res
      .status(429)
      .json({ error: 'Terlalu banyak percobaan login. Coba lagi beberapa menit lagi.' });
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!username || !password) {
    return res.status(400).json({ error: 'Username dan password wajib diisi.' });
  }

  const store = loadStore();
  if (!store.admin?.username || !store.admin?.passwordHash) {
    return res
      .status(503)
      .json({ error: 'Kredensial admin belum diatur. Set ADMIN_USERNAME dan ADMIN_PASSWORD di environment atau .env.' });
  }
  const userMatches = username.toLowerCase() === String(store.admin.username).toLowerCase();
  const passMatches = verifyPassword(password, store.admin.passwordHash);

  if (!userMatches || !passMatches) {
    return res.status(401).json({ error: 'Username atau password salah.' });
  }

  clearLoginRateLimit(ip);
  const token = createSession(store.admin.username);
  setSessionCookie(res, token);
  res.json({ authenticated: true, user: { username: store.admin.username } });
});

app.post('/api/auth/logout', (req, res) => {
  const { token } = getAuthenticatedSession(req);
  if (token) destroySession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const newUsername = String(req.body?.newUsername || '').trim();

  if (!currentPassword) {
    return res.status(400).json({ error: 'Password saat ini wajib diisi.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
  }

  const store = loadStore();
  if (!verifyPassword(currentPassword, store.admin.passwordHash)) {
    return res.status(401).json({ error: 'Password saat ini tidak sesuai.' });
  }

  store.admin.passwordHash = hashPassword(newPassword);
  if (newUsername && newUsername.length >= 3) {
    store.admin.username = newUsername;
  }
  store.admin.updatedAt = Date.now();
  saveStore(store);

  // Rotate sessions after password change
  destroyAllSessions();
  const token = createSession(store.admin.username);
  setSessionCookie(res, token);
  res.json({ ok: true, user: { username: store.admin.username } });
});

// =========================================================
// Protected Admin Endpoints — Links CRUD
// =========================================================
app.post('/api/admin/links', requireAuth, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const rawUrl = String(req.body?.url || '').trim();
  const description = String(req.body?.description || '').trim();
  const shortDescription = String(req.body?.shortDescription || '').trim();
  const pinned = Boolean(req.body?.pinned);
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];

  if (!isValidUrl(rawUrl)) {
    return res.status(400).json({ error: 'Masukkan URL yang valid (contoh: https://example.com).' });
  }
  if (!title) {
    return res.status(400).json({ error: 'Judul link wajib diisi.' });
  }

  const store = loadStore();
  const requestedCategory = String(req.body?.categoryId || '');
  const categoryId = store.categories.some((c) => c.id === requestedCategory)
    ? requestedCategory
    : store.categories[0]?.id;

  const newLink = {
    id: generateId('lnk'),
    title,
    url: normalizeUrl(rawUrl),
    description,
    shortDescription,
    categoryId,
    tags,
    pinned,
    clicks: 0,
    createdAt: Date.now(),
  };

  store.links.unshift(newLink);
  saveStore(store);
  res.status(201).json({ link: newLink, directory: getPublicDirectory(store) });
});

app.put('/api/admin/links/:id', requireAuth, (req, res) => {
  const store = loadStore();
  const idx = store.links.findIndex((l) => l.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Link tidak ditemukan.' });
  }

  const title = String(req.body?.title || '').trim();
  const rawUrl = String(req.body?.url || '').trim();
  const description = String(req.body?.description || '').trim();
  const shortDescription = String(req.body?.shortDescription || '').trim();
  const pinned = Boolean(req.body?.pinned);
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];

  if (!isValidUrl(rawUrl)) {
    return res.status(400).json({ error: 'Masukkan URL yang valid.' });
  }
  if (!title) {
    return res.status(400).json({ error: 'Judul link wajib diisi.' });
  }

  const requestedCategory = String(req.body?.categoryId || '');
  const categoryId = store.categories.some((c) => c.id === requestedCategory)
    ? requestedCategory
    : store.links[idx].categoryId;

  store.links[idx] = {
    ...store.links[idx],
    title,
    url: normalizeUrl(rawUrl),
    description,
    shortDescription,
    categoryId,
    tags,
    pinned,
  };

  saveStore(store);
  res.json({ link: store.links[idx], directory: getPublicDirectory(store) });
});

app.delete('/api/admin/links/:id', requireAuth, (req, res) => {
  const store = loadStore();
  const idx = store.links.findIndex((l) => l.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Link tidak ditemukan.' });
  }
  const [removed] = store.links.splice(idx, 1);
  saveStore(store);
  res.json({ removed, directory: getPublicDirectory(store) });
});

app.post('/api/admin/links/:id/pin', requireAuth, (req, res) => {
  const store = loadStore();
  const link = store.links.find((l) => l.id === req.params.id);
  if (!link) {
    return res.status(404).json({ error: 'Link tidak ditemukan.' });
  }
  link.pinned = !link.pinned;
  saveStore(store);
  res.json({ link, directory: getPublicDirectory(store) });
});

app.post('/api/admin/links/:id/move', requireAuth, (req, res) => {
  const direction = req.body?.direction;
  if (direction !== 'up' && direction !== 'down') {
    return res.status(400).json({ error: 'Arah pemindahan harus "up" atau "down".' });
  }
  const store = loadStore();
  const idx = store.links.findIndex((l) => l.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Link tidak ditemukan.' });
  }
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx >= 0 && targetIdx < store.links.length) {
    const [moved] = store.links.splice(idx, 1);
    store.links.splice(targetIdx, 0, moved);
    saveStore(store);
  }
  res.json({ directory: getPublicDirectory(store) });
});

// =========================================================
// Protected Admin Endpoints — Categories CRUD
// =========================================================
app.post('/api/admin/categories', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Nama kategori wajib diisi.' });
  }
  const store = loadStore();
  const newCategory = {
    id: generateId('cat'),
    name,
  };
  store.categories.push(newCategory);
  saveStore(store);
  res.status(201).json({ category: newCategory, directory: getPublicDirectory(store) });
});

app.put('/api/admin/categories/:id', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Nama kategori wajib diisi.' });
  }
  const store = loadStore();
  const cat = store.categories.find((c) => c.id === req.params.id);
  if (!cat) {
    return res.status(404).json({ error: 'Kategori tidak ditemukan.' });
  }
  cat.name = name;
  saveStore(store);
  res.json({ category: cat, directory: getPublicDirectory(store) });
});

app.delete('/api/admin/categories/:id', requireAuth, (req, res) => {
  const store = loadStore();
  if (store.categories.length <= 1) {
    return res.status(400).json({ error: 'Minimal harus ada 1 kategori tersisa.' });
  }
  const exists = store.categories.some((c) => c.id === req.params.id);
  if (!exists) {
    return res.status(404).json({ error: 'Kategori tidak ditemukan.' });
  }
  store.categories = store.categories.filter((c) => c.id !== req.params.id);
  const fallbackId = store.categories[0].id;
  store.links = store.links.map((l) =>
    l.categoryId === req.params.id ? { ...l, categoryId: fallbackId } : l
  );
  saveStore(store);
  res.json({ directory: getPublicDirectory(store) });
});

// =========================================================
// Protected Admin Endpoints — Profile, Backup & Reset
// =========================================================
app.put('/api/admin/profile', requireAuth, (req, res) => {
  const store = loadStore();
  const name = String(req.body?.name || '').trim() || store.profile.name;
  const handle = String(req.body?.handle || '').trim();
  const bio = String(req.body?.bio || '').trim();
  const initials =
    String(req.body?.initials || '').trim().slice(0, 2).toUpperCase() ||
    name.slice(0, 2).toUpperCase();
  const avatarUrl = String(req.body?.avatarUrl || '').trim();
  const socials = Array.isArray(req.body?.socials)
    ? req.body.socials
        .filter((s) => s && String(s.label || '').trim() && isValidUrl(s.url))
        .map((s) => ({
          id: s.id || generateId('soc'),
          label: String(s.label).trim(),
          url: normalizeUrl(s.url),
        }))
    : store.profile.socials;

  store.profile = {
    name,
    handle,
    bio,
    initials,
    avatarUrl,
    socials,
  };
  saveStore(store);
  res.json({ profile: store.profile, directory: getPublicDirectory(store) });
});

app.get('/api/admin/export', requireAuth, (_req, res) => {
  const store = loadStore();
  const dateStr = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="arkan-directory-${dateStr}.json"`
  );
  res.send(JSON.stringify(getPublicDirectory(store), null, 2));
});

app.post('/api/admin/import', requireAuth, (req, res) => {
  const payload = req.body;
  if (!payload || typeof payload !== 'object') {
    return res.status(400).json({ error: 'Format JSON tidak valid.' });
  }
  const store = loadStore();

  const nextCategories =
    Array.isArray(payload.categories) && payload.categories.length > 0
      ? payload.categories
          .filter((c) => c && c.id && String(c.name || '').trim())
          .map((c) => ({ id: String(c.id), name: String(c.name).trim() }))
      : store.categories;

  if (nextCategories.length === 0) {
    return res.status(400).json({ error: 'Data impor harus memiliki minimal 1 kategori.' });
  }

  const nextLinks = Array.isArray(payload.links)
    ? payload.links
        .filter((l) => l && String(l.title || '').trim() && isValidUrl(l.url))
        .map((l) => ({
          id: l.id ? String(l.id) : generateId('lnk'),
          title: String(l.title).trim(),
          url: normalizeUrl(l.url),
          description: l.description ? String(l.description).trim() : '',
          shortDescription: String(l.shortDescription || '').trim(),
          categoryId: nextCategories.some((c) => c.id === l.categoryId)
            ? l.categoryId
            : nextCategories[0].id,
          tags: Array.isArray(l.tags) ? l.tags.map((t) => String(t).trim()).filter(Boolean) : [],
          pinned: Boolean(l.pinned),
          clicks: Number.isFinite(Number(l.clicks)) ? Number(l.clicks) : 0,
          createdAt: Number.isFinite(Number(l.createdAt)) ? Number(l.createdAt) : Date.now(),
        }))
    : store.links;

  if (payload.profile && typeof payload.profile === 'object') {
    store.profile = {
      ...store.profile,
      name: String(payload.profile.name || store.profile.name).trim(),
      handle: String(payload.profile.handle ?? store.profile.handle).trim(),
      bio: String(payload.profile.bio ?? store.profile.bio).trim(),
      initials: String(payload.profile.initials || store.profile.initials)
        .trim()
        .slice(0, 2)
        .toUpperCase(),
      avatarUrl: String(payload.profile.avatarUrl || '').trim(),
      socials: Array.isArray(payload.profile.socials)
        ? payload.profile.socials
            .filter((s) => s && s.label && isValidUrl(s.url))
            .map((s) => ({
              id: s.id || generateId('soc'),
              label: String(s.label).trim(),
              url: normalizeUrl(s.url),
            }))
        : store.profile.socials,
    };
  }

  store.categories = nextCategories;
  store.links = nextLinks;
  saveStore(store);
  res.json({ directory: getPublicDirectory(store) });
});

app.post('/api/admin/reset', requireAuth, (_req, res) => {
  const store = loadStore();
  resetDirectoryData(store);
  res.json({ directory: getPublicDirectory(store) });
});

// Unknown API route handler
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

// Serve built frontend in production (SPA fallback for /admin etc.)
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(DIST_DIR, 'index.html'));
    }
    next();
  });
}

// Generic error handler
app.use((err, _req, res, _next) => {
  console.error('[server error]', err);
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

app.listen(PORT, () => {
  console.log(`Arkan Directory API running on http://localhost:${PORT}`);
});
