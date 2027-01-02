import { findOgImage } from '../server/ogImage.js';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_LINKS,
  DEFAULT_PROFILE,
} from '../src/data/seedData.js';

const COOKIE_NAME = 'arkan_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const PBKDF2_ITERATIONS = 100000; // Cloudflare Workers Free cap
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

const encoder = new TextEncoder();

// ---------- Encoding & Crypto Helpers (Web Crypto API) ----------
function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex) {
  const clean = String(hex || '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(value)));
  return bytesToHex(new Uint8Array(digest));
}

async function derivePasswordInput(password, pepper = '') {
  if (!pepper) return encoder.encode(String(password));
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(pepper)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(String(password)));
  return new Uint8Array(sig);
}

async function hashPassword(password, pepper = '') {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterialBytes = await derivePasswordInput(password, pepper);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    keyMaterialBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password, storedHash, pepper = '') {
  if (typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > PBKDF2_ITERATIONS) {
    return false;
  }
  const salt = hexToBytes(saltHex);
  const expected = hexToBytes(expectedHex);
  const keyMaterialBytes = await derivePasswordInput(password, pepper);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    keyMaterialBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expected.length * 8
  );
  return timingSafeEqual(new Uint8Array(bits), expected);
}

function generateId(prefix = 'id') {
  const rand = bytesToHex(crypto.getRandomValues(new Uint8Array(4)));
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function normalizeUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^(https?:\/\/|mailto:)/i.test(value)) {
    return value;
  }
  return `https://${value}`;
}

function isValidUrl(raw) {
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

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

// ---------- Cookie & Response Helpers ----------
function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function parseCookies(request) {
  const header = request.headers.get('Cookie');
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

function isHttpsRequest(request) {
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

function buildSessionCookie(request, token, maxAgeSeconds) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttpsRequest(request)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// ---------- D1 Schema & Auto-Seed (Idempotent) ----------
let schemaReadyPromise = null;

async function initializeDatabase(env) {
  const db = env.DB;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS admin_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        name TEXT NOT NULL,
        handle TEXT NOT NULL DEFAULT '',
        bio TEXT NOT NULL DEFAULT '',
        initials TEXT NOT NULL DEFAULT 'AR',
        avatar_url TEXT NOT NULL DEFAULT '',
        socials_json TEXT NOT NULL DEFAULT '[]'
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS links (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category_id TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        pinned INTEGER NOT NULL DEFAULT 0,
        clicks INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS login_attempts (
        ip TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL DEFAULT 0,
        reset_at INTEGER NOT NULL
      )
    `),
  ]);

  // Add the column to databases created before it existed
  try {
    await db.prepare("ALTER TABLE links ADD COLUMN short_description TEXT NOT NULL DEFAULT ''").run();
  } catch (err) {
    if (!String(err).includes('duplicate column')) throw err;
  }

  // Seed initial admin user only if table is empty and secret credentials are provided
  const adminCount = await db.prepare('SELECT COUNT(*) AS count FROM admin_users').first();
  if (!adminCount || Number(adminCount.count) === 0) {
    const username = String(env.ADMIN_USERNAME || 'admin').trim();
    const password = String(env.ADMIN_PASSWORD || '');
    if (username && password) {
      const passwordHash = await hashPassword(password, env.PASSWORD_PEPPER || '');
      await db
        .prepare('INSERT OR IGNORE INTO admin_users (username, password_hash, updated_at) VALUES (?, ?, ?)')
        .bind(username, passwordHash, Date.now())
        .run();
    }
  }

  // Seed initial profile/categories/links only if profile row doesn't exist
  const profileRow = await db.prepare('SELECT id FROM profile WHERE id = 1').first();
  if (!profileRow) {
    await seedDefaultContent(db);
  }
}

async function seedDefaultContent(db) {
  const stmts = [
    db.prepare('DELETE FROM links'),
    db.prepare('DELETE FROM categories'),
    db.prepare('DELETE FROM profile'),
    db
      .prepare(
        'INSERT INTO profile (id, name, handle, bio, initials, avatar_url, socials_json) VALUES (1, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        DEFAULT_PROFILE.name,
        DEFAULT_PROFILE.handle || '',
        DEFAULT_PROFILE.bio || '',
        DEFAULT_PROFILE.initials || 'AR',
        DEFAULT_PROFILE.avatarUrl || '',
        JSON.stringify(DEFAULT_PROFILE.socials || [])
      ),
  ];

  DEFAULT_CATEGORIES.forEach((cat, idx) => {
    stmts.push(
      db
        .prepare('INSERT INTO categories (id, name, sort_order) VALUES (?, ?, ?)')
        .bind(cat.id, cat.name, idx)
    );
  });

  DEFAULT_LINKS.forEach((link, idx) => {
    stmts.push(
      db
        .prepare(
          `INSERT INTO links (id, title, url, description, category_id, tags_json, pinned, clicks, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          link.id,
          link.title,
          link.url,
          link.description || '',
          link.categoryId,
          JSON.stringify(link.tags || []),
          link.pinned ? 1 : 0,
          Number(link.clicks) || 0,
          idx,
          Number(link.createdAt) || Date.now()
        )
    );
  });

  await db.batch(stmts);
}

async function ensureSchema(env) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = initializeDatabase(env).catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

// ---------- Data Fetching & Normalization ----------
async function getPublicDirectory(db) {
  const [profileRow, categoriesRes, linksRes] = await Promise.all([
    db.prepare('SELECT name, handle, bio, initials, avatar_url, socials_json FROM profile WHERE id = 1').first(),
    db.prepare('SELECT id, name FROM categories ORDER BY sort_order ASC, rowid ASC').all(),
    db
      .prepare(
        `SELECT id, title, url, description, short_description, category_id, tags_json, pinned, clicks, created_at
         FROM links
         ORDER BY sort_order ASC, created_at DESC`
      )
      .all(),
  ]);

  const profile = profileRow
    ? {
        name: profileRow.name,
        handle: profileRow.handle,
        bio: profileRow.bio,
        initials: profileRow.initials,
        avatarUrl: profileRow.avatar_url,
        socials: safeJsonParse(profileRow.socials_json, []),
      }
    : DEFAULT_PROFILE;

  const categories = (categoriesRes.results || []).map((row) => ({
    id: row.id,
    name: row.name,
  }));

  const links = (linksRes.results || []).map((row) => ({
    id: row.id,
    title: row.title,
    url: row.url,
    description: row.description,
    shortDescription: row.short_description,
    categoryId: row.category_id,
    tags: safeJsonParse(row.tags_json, []),
    pinned: Boolean(row.pinned),
    clicks: Number(row.clicks) || 0,
    createdAt: Number(row.created_at) || 0,
  }));

  return { profile, categories, links };
}

// ---------- Sessions & Rate Limit ----------
async function getAuthenticatedSession(request, db) {
  const cookies = parseCookies(request);
  const token = cookies[COOKIE_NAME];
  if (!token) return { token: null, session: null };

  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare('SELECT username, expires_at FROM sessions WHERE token_hash = ?')
    .bind(tokenHash)
    .first();

  if (!row) return { token, session: null };
  if (Number(row.expires_at) <= Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return { token, session: null };
  }
  return { token, session: { username: row.username, expiresAt: Number(row.expires_at) } };
}

async function createSession(db, username) {
  const now = Date.now();
  const token = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256Hex(token);
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db
      .prepare('INSERT INTO sessions (token_hash, username, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind(tokenHash, username, now, now + SESSION_TTL_MS),
  ]);
  return token;
}

async function destroySession(db, token) {
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

async function checkLoginRateLimit(db, ip) {
  const now = Date.now();
  const row = await db
    .prepare('SELECT attempts, reset_at FROM login_attempts WHERE ip = ?')
    .bind(ip)
    .first();
  if (!row || Number(row.reset_at) <= now) {
    await db
      .prepare(
        'INSERT OR REPLACE INTO login_attempts (ip, attempts, reset_at) VALUES (?, 1, ?)'
      )
      .bind(ip, now + LOGIN_WINDOW_MS)
      .run();
    return true;
  }
  if (Number(row.attempts) >= LOGIN_MAX_ATTEMPTS) {
    return false;
  }
  await db
    .prepare('UPDATE login_attempts SET attempts = attempts + 1 WHERE ip = ?')
    .bind(ip)
    .run();
  return true;
}

async function clearLoginRateLimit(db, ip) {
  await db.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run();
}

// ---------- Main Fetch Router ----------
async function handleApi(request, env) {
  await ensureSchema(env);
  const db = env.DB;
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  // Health & Public Directory
  if (method === 'GET' && pathname === '/api/health') {
    return jsonResponse({ ok: true, runtime: 'cloudflare-workers-d1' });
  }

  if (method === 'GET' && pathname === '/api/directory') {
    const directory = await getPublicDirectory(db);
    return jsonResponse(directory);
  }

  const imageMatch = pathname.match(/^\/api\/links\/([^/]+)\/image$/);
  if (method === 'GET' && imageMatch) {
    const row = await db.prepare('SELECT url FROM links WHERE id = ?').bind(decodeURIComponent(imageMatch[1])).first();
    const image = row && (await findOgImage(row.url));
    if (!image) return new Response(null, { status: 404 });
    return new Response(null, {
      status: 302,
      headers: { Location: image, 'Cache-Control': 'public, max-age=3600' },
    });
  }

  const clickMatch = pathname.match(/^\/api\/links\/([^/]+)\/click$/);
  if (method === 'POST' && clickMatch) {
    const id = decodeURIComponent(clickMatch[1]);
    const existing = await db.prepare('SELECT id, clicks FROM links WHERE id = ?').bind(id).first();
    if (!existing) {
      return jsonResponse({ error: 'Link tidak ditemukan.' }, 404);
    }
    const nextClicks = (Number(existing.clicks) || 0) + 1;
    await db.prepare('UPDATE links SET clicks = ? WHERE id = ?').bind(nextClicks, id).run();
    return jsonResponse({ id, clicks: nextClicks });
  }

  // Auth Routes
  if (method === 'GET' && pathname === '/api/auth/me') {
    const { session } = await getAuthenticatedSession(request, db);
    if (!session) return jsonResponse({ authenticated: false, user: null });
    return jsonResponse({ authenticated: true, user: { username: session.username } });
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const allowed = await checkLoginRateLimit(db, ip);
    if (!allowed) {
      return jsonResponse(
        { error: 'Terlalu banyak percobaan login. Coba lagi beberapa menit lagi.' },
        429
      );
    }

    const body = await readJsonBody(request);
    const username = String(body?.username || '').trim();
    const password = String(body?.password || '');

    if (!username || !password) {
      return jsonResponse({ error: 'Username dan password wajib diisi.' }, 400);
    }

    const adminCount = await db.prepare('SELECT COUNT(*) AS count FROM admin_users').first();
    if (!adminCount || Number(adminCount.count) === 0) {
      const secretUser = String(env.ADMIN_USERNAME || 'admin').trim();
      const secretPass = String(env.ADMIN_PASSWORD || '');
      if (secretUser && secretPass) {
        const passwordHash = await hashPassword(secretPass, env.PASSWORD_PEPPER || '');
        await db
          .prepare('INSERT OR IGNORE INTO admin_users (username, password_hash, updated_at) VALUES (?, ?, ?)')
          .bind(secretUser, passwordHash, Date.now())
          .run();
      } else {
        return jsonResponse(
          { error: 'Kredensial admin belum diatur. Tambahkan secret ADMIN_USERNAME dan ADMIN_PASSWORD di Cloudflare.' },
          503
        );
      }
    }

    const adminRow = await db
      .prepare('SELECT username, password_hash FROM admin_users WHERE LOWER(username) = LOWER(?) LIMIT 1')
      .bind(username)
      .first();

    const valid = adminRow
      ? await verifyPassword(password, adminRow.password_hash, env.PASSWORD_PEPPER || '')
      : false;

    if (!adminRow || !valid) {
      return jsonResponse({ error: 'Username atau password salah.' }, 401);
    }

    await clearLoginRateLimit(db, ip);
    const token = await createSession(db, adminRow.username);
    return jsonResponse(
      { authenticated: true, user: { username: adminRow.username } },
      200,
      { 'Set-Cookie': buildSessionCookie(request, token, Math.floor(SESSION_TTL_MS / 1000)) }
    );
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const { token } = await getAuthenticatedSession(request, db);
    await destroySession(db, token);
    return jsonResponse(
      { ok: true },
      200,
      { 'Set-Cookie': buildSessionCookie(request, '', 0) }
    );
  }

  // Protected routes check
  const { session } = await getAuthenticatedSession(request, db);
  const requireAuth = () => {
    if (!session) {
      return jsonResponse({ error: 'Silakan login sebagai admin terlebih dahulu.' }, 401);
    }
    return null;
  };

  if (method === 'POST' && pathname === '/api/auth/change-password') {
    const denied = requireAuth();
    if (denied) return denied;

    const body = await readJsonBody(request);
    const currentPassword = String(body?.currentPassword || '');
    const newPassword = String(body?.newPassword || '');
    const newUsername = String(body?.newUsername || '').trim();

    if (!currentPassword) {
      return jsonResponse({ error: 'Password saat ini wajib diisi.' }, 400);
    }
    if (newPassword.length < 6) {
      return jsonResponse({ error: 'Password baru minimal 6 karakter.' }, 400);
    }

    const adminRow = await db
      .prepare('SELECT id, username, password_hash FROM admin_users WHERE username = ? LIMIT 1')
      .bind(session.username)
      .first();

    if (!adminRow) {
      return jsonResponse({ error: 'Akun admin tidak ditemukan.' }, 404);
    }

    const matches = await verifyPassword(
      currentPassword,
      adminRow.password_hash,
      env.PASSWORD_PEPPER || ''
    );
    if (!matches) {
      return jsonResponse({ error: 'Password saat ini tidak sesuai.' }, 401);
    }

    const targetUsername = newUsername.length >= 3 ? newUsername : adminRow.username;
    const nextHash = await hashPassword(newPassword, env.PASSWORD_PEPPER || '');

    await db.batch([
      db
        .prepare('UPDATE admin_users SET username = ?, password_hash = ?, updated_at = ? WHERE id = ?')
        .bind(targetUsername, nextHash, Date.now(), adminRow.id),
      db.prepare('DELETE FROM sessions'),
    ]);

    const newToken = await createSession(db, targetUsername);
    return jsonResponse(
      { ok: true, user: { username: targetUsername } },
      200,
      { 'Set-Cookie': buildSessionCookie(request, newToken, Math.floor(SESSION_TTL_MS / 1000)) }
    );
  }

  // ---------- Admin Links CRUD ----------
  if (method === 'POST' && pathname === '/api/admin/links') {
    const denied = requireAuth();
    if (denied) return denied;

    const body = await readJsonBody(request);
    const title = String(body?.title || '').trim();
    const rawUrl = String(body?.url || '').trim();
    const description = String(body?.description || '').trim();
    const shortDescription = String(body?.shortDescription || '').trim();
    const pinned = body?.pinned ? 1 : 0;
    const tags = Array.isArray(body?.tags)
      ? body.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];

    if (!isValidUrl(rawUrl)) {
      return jsonResponse({ error: 'Masukkan URL yang valid (contoh: https://example.com).' }, 400);
    }
    if (!title) {
      return jsonResponse({ error: 'Judul link wajib diisi.' }, 400);
    }

    const requestedCat = String(body?.categoryId || '');
    const catRow = requestedCat
      ? await db.prepare('SELECT id FROM categories WHERE id = ?').bind(requestedCat).first()
      : null;
    const fallbackCat = catRow
      ? catRow
      : await db.prepare('SELECT id FROM categories ORDER BY sort_order ASC, rowid ASC LIMIT 1').first();

    const categoryId = fallbackCat?.id || 'cat-umum';
    const minSortRow = await db.prepare('SELECT MIN(sort_order) AS minSort FROM links').first();
    const nextSort = minSortRow && minSortRow.minSort !== null ? Number(minSortRow.minSort) - 1 : 0;

    const newLink = {
      id: generateId('lnk'),
      title,
      url: normalizeUrl(rawUrl),
      description,
      shortDescription,
      categoryId,
      tags,
      pinned: Boolean(pinned),
      clicks: 0,
      createdAt: Date.now(),
    };

    await db
      .prepare(
        `INSERT INTO links (id, title, url, description, category_id, tags_json, pinned, clicks, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .bind(
        newLink.id,
        newLink.title,
        newLink.url,
        newLink.description,
        newLink.categoryId,
        JSON.stringify(newLink.tags),
        pinned,
        nextSort,
        newLink.createdAt
      )
      .run();
    await db.prepare('UPDATE links SET short_description = ? WHERE id = ?').bind(shortDescription, newLink.id).run();

    const directory = await getPublicDirectory(db);
    return jsonResponse({ link: newLink, directory }, 201);
  }

  const linkIdMatch = pathname.match(/^\/api\/admin\/links\/([^/]+)$/);
  if (linkIdMatch) {
    const denied = requireAuth();
    if (denied) return denied;
    const id = decodeURIComponent(linkIdMatch[1]);

    if (method === 'PUT') {
      const existing = await db.prepare('SELECT * FROM links WHERE id = ?').bind(id).first();
      if (!existing) return jsonResponse({ error: 'Link tidak ditemukan.' }, 404);

      const body = await readJsonBody(request);
      const title = String(body?.title || '').trim();
      const rawUrl = String(body?.url || '').trim();
      const description = String(body?.description || '').trim();
    const shortDescription = String(body?.shortDescription || '').trim();
      const pinned = body?.pinned ? 1 : 0;
      const tags = Array.isArray(body?.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : [];

      if (!isValidUrl(rawUrl)) return jsonResponse({ error: 'Masukkan URL yang valid.' }, 400);
      if (!title) return jsonResponse({ error: 'Judul link wajib diisi.' }, 400);

      const requestedCat = String(body?.categoryId || '');
      const catRow = requestedCat
        ? await db.prepare('SELECT id FROM categories WHERE id = ?').bind(requestedCat).first()
        : null;
      const categoryId = catRow ? catRow.id : existing.category_id;

      await db
        .prepare(
          `UPDATE links
           SET title = ?, url = ?, description = ?, category_id = ?, tags_json = ?, pinned = ?
           WHERE id = ?`
        )
        .bind(title, normalizeUrl(rawUrl), description, categoryId, JSON.stringify(tags), pinned, id)
        .run();
      await db.prepare('UPDATE links SET short_description = ? WHERE id = ?').bind(shortDescription, id).run();

      const directory = await getPublicDirectory(db);
      const updated = directory.links.find((l) => l.id === id);
      return jsonResponse({ link: updated, directory });
    }

    if (method === 'DELETE') {
      const existing = await db.prepare('SELECT id FROM links WHERE id = ?').bind(id).first();
      if (!existing) return jsonResponse({ error: 'Link tidak ditemukan.' }, 404);

      await db.prepare('DELETE FROM links WHERE id = ?').bind(id).run();
      const directory = await getPublicDirectory(db);
      return jsonResponse({ removed: { id }, directory });
    }
  }

  const pinMatch = pathname.match(/^\/api\/admin\/links\/([^/]+)\/pin$/);
  if (method === 'POST' && pinMatch) {
    const denied = requireAuth();
    if (denied) return denied;
    const id = decodeURIComponent(pinMatch[1]);
    const existing = await db.prepare('SELECT id, pinned FROM links WHERE id = ?').bind(id).first();
    if (!existing) return jsonResponse({ error: 'Link tidak ditemukan.' }, 404);

    const nextPinned = existing.pinned ? 0 : 1;
    await db.prepare('UPDATE links SET pinned = ? WHERE id = ?').bind(nextPinned, id).run();
    const directory = await getPublicDirectory(db);
    const updated = directory.links.find((l) => l.id === id);
    return jsonResponse({ link: updated, directory });
  }

  const moveMatch = pathname.match(/^\/api\/admin\/links\/([^/]+)\/move$/);
  if (method === 'POST' && moveMatch) {
    const denied = requireAuth();
    if (denied) return denied;
    const id = decodeURIComponent(moveMatch[1]);
    const body = await readJsonBody(request);
    const direction = body?.direction;
    if (direction !== 'up' && direction !== 'down') {
      return jsonResponse({ error: 'Arah pemindahan harus "up" atau "down".' }, 400);
    }

    const ordered = await db
      .prepare('SELECT id FROM links ORDER BY sort_order ASC, created_at DESC')
      .all();
    const ids = (ordered.results || []).map((r) => r.id);
    const idx = ids.indexOf(id);
    if (idx === -1) return jsonResponse({ error: 'Link tidak ditemukan.' }, 404);

    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx >= 0 && targetIdx < ids.length) {
      const [movedId] = ids.splice(idx, 1);
      ids.splice(targetIdx, 0, movedId);
      const stmts = ids.map((itemId, order) =>
        db.prepare('UPDATE links SET sort_order = ? WHERE id = ?').bind(order, itemId)
      );
      await db.batch(stmts);
    }

    const directory = await getPublicDirectory(db);
    return jsonResponse({ directory });
  }

  // ---------- Admin Categories CRUD ----------
  if (method === 'POST' && pathname === '/api/admin/categories') {
    const denied = requireAuth();
    if (denied) return denied;

    const body = await readJsonBody(request);
    const name = String(body?.name || '').trim();
    if (!name) return jsonResponse({ error: 'Nama kategori wajib diisi.' }, 400);

    const maxSortRow = await db.prepare('SELECT MAX(sort_order) AS maxSort FROM categories').first();
    const nextSort = maxSortRow && maxSortRow.maxSort !== null ? Number(maxSortRow.maxSort) + 1 : 0;

    const category = { id: generateId('cat'), name };
    await db
      .prepare('INSERT INTO categories (id, name, sort_order) VALUES (?, ?, ?)')
      .bind(category.id, category.name, nextSort)
      .run();

    const directory = await getPublicDirectory(db);
    return jsonResponse({ category, directory }, 201);
  }

  const catIdMatch = pathname.match(/^\/api\/admin\/categories\/([^/]+)$/);
  if (catIdMatch) {
    const denied = requireAuth();
    if (denied) return denied;
    const id = decodeURIComponent(catIdMatch[1]);

    if (method === 'PUT') {
      const body = await readJsonBody(request);
      const name = String(body?.name || '').trim();
      if (!name) return jsonResponse({ error: 'Nama kategori wajib diisi.' }, 400);

      const existing = await db.prepare('SELECT id FROM categories WHERE id = ?').bind(id).first();
      if (!existing) return jsonResponse({ error: 'Kategori tidak ditemukan.' }, 404);

      await db.prepare('UPDATE categories SET name = ? WHERE id = ?').bind(name, id).run();
      const directory = await getPublicDirectory(db);
      return jsonResponse({ category: { id, name }, directory });
    }

    if (method === 'DELETE') {
      const allCats = await db
        .prepare('SELECT id FROM categories ORDER BY sort_order ASC, rowid ASC')
        .all();
      const catList = allCats.results || [];
      if (catList.length <= 1) {
        return jsonResponse({ error: 'Minimal harus ada 1 kategori tersisa.' }, 400);
      }
      if (!catList.some((c) => c.id === id)) {
        return jsonResponse({ error: 'Kategori tidak ditemukan.' }, 404);
      }
      const fallbackId = catList.find((c) => c.id !== id).id;
      await db.batch([
        db.prepare('UPDATE links SET category_id = ? WHERE category_id = ?').bind(fallbackId, id),
        db.prepare('DELETE FROM categories WHERE id = ?').bind(id),
      ]);

      const directory = await getPublicDirectory(db);
      return jsonResponse({ directory });
    }
  }

  // ---------- Admin Profile, Export, Import, Reset ----------
  if (method === 'PUT' && pathname === '/api/admin/profile') {
    const denied = requireAuth();
    if (denied) return denied;

    const body = await readJsonBody(request);
    const current = await getPublicDirectory(db);
    const name = String(body?.name || '').trim() || current.profile.name;
    const handle = String(body?.handle ?? '').trim();
    const bio = String(body?.bio ?? '').trim();
    const initials =
      String(body?.initials || '').trim().slice(0, 2).toUpperCase() ||
      name.slice(0, 2).toUpperCase();
    const avatarUrl = String(body?.avatarUrl || '').trim();
    const socials = Array.isArray(body?.socials)
      ? body.socials
          .filter((s) => s && String(s.label || '').trim() && isValidUrl(s.url))
          .map((s) => ({
            id: s.id || generateId('soc'),
            label: String(s.label).trim(),
            url: normalizeUrl(s.url),
          }))
      : current.profile.socials;

    await db
      .prepare(
        `UPDATE profile
         SET name = ?, handle = ?, bio = ?, initials = ?, avatar_url = ?, socials_json = ?
         WHERE id = 1`
      )
      .bind(name, handle, bio, initials, avatarUrl, JSON.stringify(socials))
      .run();

    const directory = await getPublicDirectory(db);
    return jsonResponse({ profile: directory.profile, directory });
  }

  if (method === 'GET' && pathname === '/api/admin/export') {
    const denied = requireAuth();
    if (denied) return denied;

    const directory = await getPublicDirectory(db);
    const dateStr = new Date().toISOString().slice(0, 10);
    return new Response(JSON.stringify(directory, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="arkan-directory-${dateStr}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (method === 'POST' && pathname === '/api/admin/import') {
    const denied = requireAuth();
    if (denied) return denied;

    const payload = await readJsonBody(request);
    if (!payload || typeof payload !== 'object') {
      return jsonResponse({ error: 'Format JSON tidak valid.' }, 400);
    }

    const current = await getPublicDirectory(db);
    const nextCategories =
      Array.isArray(payload.categories) && payload.categories.length > 0
        ? payload.categories
            .filter((c) => c && c.id && String(c.name || '').trim())
            .map((c) => ({ id: String(c.id), name: String(c.name).trim() }))
        : current.categories;

    if (nextCategories.length === 0) {
      return jsonResponse({ error: 'Data impor harus memiliki minimal 1 kategori.' }, 400);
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
            tags: Array.isArray(l.tags)
              ? l.tags.map((t) => String(t).trim()).filter(Boolean)
              : [],
            pinned: Boolean(l.pinned),
            clicks: Number.isFinite(Number(l.clicks)) ? Number(l.clicks) : 0,
            createdAt: Number.isFinite(Number(l.createdAt)) ? Number(l.createdAt) : Date.now(),
          }))
      : current.links;

    const nextProfile =
      payload.profile && typeof payload.profile === 'object'
        ? {
            name: String(payload.profile.name || current.profile.name).trim(),
            handle: String(payload.profile.handle ?? current.profile.handle).trim(),
            bio: String(payload.profile.bio ?? current.profile.bio).trim(),
            initials: String(payload.profile.initials || current.profile.initials)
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
              : current.profile.socials,
          }
        : current.profile;

    const stmts = [
      db.prepare('DELETE FROM links'),
      db.prepare('DELETE FROM categories'),
      db.prepare('DELETE FROM profile'),
      db
        .prepare(
          'INSERT INTO profile (id, name, handle, bio, initials, avatar_url, socials_json) VALUES (1, ?, ?, ?, ?, ?, ?)'
        )
        .bind(
          nextProfile.name,
          nextProfile.handle,
          nextProfile.bio,
          nextProfile.initials,
          nextProfile.avatarUrl,
          JSON.stringify(nextProfile.socials)
        ),
    ];

    nextCategories.forEach((cat, idx) => {
      stmts.push(
        db
          .prepare('INSERT INTO categories (id, name, sort_order) VALUES (?, ?, ?)')
          .bind(cat.id, cat.name, idx)
      );
    });

    nextLinks.forEach((link, idx) => {
      stmts.push(
        db
          .prepare(
            `INSERT INTO links (id, title, url, description, category_id, tags_json, pinned, clicks, sort_order, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            link.id,
            link.title,
            link.url,
            link.description,
            link.categoryId,
            JSON.stringify(link.tags),
            link.pinned ? 1 : 0,
            link.clicks,
            idx,
            link.createdAt
          )
      );
    });

    for (const link of nextLinks) {
      stmts.push(
        db.prepare('UPDATE links SET short_description = ? WHERE id = ?').bind(link.shortDescription, link.id)
      );
    }
    await db.batch(stmts);
    const directory = await getPublicDirectory(db);
    return jsonResponse({ directory });
  }

  if (method === 'POST' && pathname === '/api/admin/reset') {
    const denied = requireAuth();
    if (denied) return denied;

    await seedDefaultContent(db);
    const directory = await getPublicDirectory(db);
    return jsonResponse({ directory });
  }

  return jsonResponse({ error: 'Endpoint API tidak ditemukan.' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env);
      } catch (err) {
        console.error('[worker api error]', err);
        return jsonResponse({ error: 'Terjadi kesalahan pada server.' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
