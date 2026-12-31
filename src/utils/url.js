export function generateId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Ensures a URL has a valid http/https/mailto scheme.
 * Returns empty string if input is empty.
 */
export function normalizeUrl(raw) {
  const value = (raw || '').trim();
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

export function getDisplayDomain(raw) {
  const normalized = normalizeUrl(raw);
  if (!normalized) return '';
  if (normalized.startsWith('mailto:')) {
    return normalized.replace(/^mailto:/i, '');
  }
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const trimmedPath = path.length > 22 ? `${path.slice(0, 22)}…` : path;
    return `${host}${trimmedPath}`;
  } catch {
    return raw;
  }
}

export function getHostname(raw) {
  try {
    const parsed = new URL(normalizeUrl(raw));
    if (parsed.protocol === 'mailto:') return '';
    return parsed.hostname;
  } catch {
    return '';
  }
}

export function getFaviconUrl(raw) {
  const host = getHostname(raw);
  if (!host) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
}

export function suggestTitleFromUrl(raw) {
  const host = getHostname(raw).replace(/^www\./, '');
  if (!host) return '';
  const name = host.split('.')[0];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function downloadJson(data, filename = 'arkan-directory-backup.json') {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
